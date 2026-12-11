import React from 'react';
import { Check, Copy, Loader2, Share2, Users } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { routeChain } from '../../lib/routePoint';
import { altitudesText, type PlannedRoute, type RouteAltitudes, routeAirports } from '../../lib/route';
import { routeLink } from '../../lib/routeLink';
import { canShareLink, shareLink } from '../../lib/share';
import { track } from '../../lib/analytics';
import { createGroupFlight } from '../../api/backend';
import { lastCallSign, rememberCallSign, setActiveGroup, toActive, useActiveGroup } from '../../lib/groupFlight';
import { ActiveGroupBar, GROUP_FLIGHT_NOTE } from './GroupFlightBanner';

interface Props {
  route: PlannedRoute;
  /** Shared with the route, when it has a cruise altitude. */
  altitudes?: RouteAltitudes;
  /** Flying together needs an account. */
  signedIn?: boolean;
  /** The aircraft's registration, offered as the call sign. */
  registration?: string | null;
}

/**
 * The route as a link and a QR code, for flying it together: anyone opening it gets the route (and
 * its altitudes) in the planner or the app. Nothing is saved, and no account is needed.
 */
export const ShareRouteDialog: React.FC<Props & { open: boolean; onOpenChange: (open: boolean) => void }> = ({
  route, altitudes, open, onOpenChange, signedIn = false, registration = null,
}) => {
  const group = useActiveGroup();
  const [name, setName] = React.useState('');
  const [qr, setQr] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const chain = routeChain(routeAirports(route));
  // In a group flight: the link joins it too.
  const link = routeLink(route, altitudes, name, group?.code);

  React.useEffect(() => { if (open) { setCopied(false); setError(null); } }, [open]);
  React.useEffect(() => {
    if (!open || !link) { setQr(null); return; }
    let cancelled = false;
    import('qrcode')
      .then(QRCode => QRCode.toDataURL(link, { margin: 1, width: 480, errorCorrectionLevel: 'M' }))
      .then(url => { if (!cancelled) setQr(url); })
      .catch(() => { if (!cancelled) setQr(null); });
    return () => { cancelled = true; };
  }, [open, link]);

  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      track('route-link');
    } catch {
      // Clipboard blocked: the link is shown and can be copied by hand.
    }
  };
  const share = async () => {
    if (!link) return;
    setError(null);
    try {
      const title = name.trim() || chain;
      if (await shareLink(title, `Route: ${chain}`, link)) track('route-link');
      else await copy();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not share the link.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Share the route</DialogTitle>
          <DialogDescription>
            Anyone with the link or the QR code gets this route in the planner or the app, to fly it together. No account needed.
          </DialogDescription>
        </DialogHeader>
        {!link
          ? <p className="text-sm text-muted-foreground">Choose a departure and an arrival first.</p>
          : (
            <div className="space-y-3">
              <p className="text-sm font-semibold" data-testid="share-route-chain">
                {chain}{altitudes && altitudesText(altitudes) && <span className="font-normal text-muted-foreground"> · {altitudesText(altitudes)}</span>}
              </p>
              {qr && (
                <div className="flex justify-center">
                  {/* Dark on white whatever the theme: phones scan it best so. */}
                  <img src={qr} alt={`QR code for the route ${chain}`} className="h-56 w-56 rounded-lg bg-white p-2" data-testid="share-route-qr"/>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {canShareLink() && (
                  <Button type="button" onClick={share}><Share2 className="mr-1 h-4 w-4"/> Share…</Button>
                )}
                <Button type="button" variant={canShareLink() ? 'outline' : 'default'} onClick={copy}>
                  {copied ? <Check className="mr-1 h-4 w-4"/> : <Copy className="mr-1 h-4 w-4"/>}
                  {copied ? 'Copied' : 'Copy link'}
                </Button>
              </div>
              {/* Last: focus lands on Share (or Copy), so a phone's keyboard doesn't cover the code. */}
              <div>
                <label htmlFor="share-route-name" className="text-xs text-muted-foreground">Name (optional), shown to whoever opens it</label>
                <Input id="share-route-name" value={name} maxLength={100} onChange={e => setName(e.target.value)}
                  placeholder="e.g. Saturday trip to Kalmar" className="bg-background"/>
              </div>
              <input readOnly value={link} aria-label="Route link" onFocus={e => e.target.select()}
                className="w-full rounded border border-border bg-muted/50 px-2 py-1 font-mono text-xs"/>
              {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
              <FlyTogether signedIn={signedIn} registration={registration} name={name}/>
            </div>
          )}
      </DialogContent>
    </Dialog>
  );
};

/** Starting a group flight: whoever opens the link (signed in) can join it. */
const FlyTogether: React.FC<{ signedIn: boolean; registration: string | null; name: string }> = ({ signedIn, registration, name }) => {
  const group = useActiveGroup();
  const [callSign, setCallSign] = React.useState(() => lastCallSign() || registration || '');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const start = async () => {
    const c = callSign.trim();
    if (!c) return;
    setBusy(true);
    setError(null);
    try {
      const g = await createGroupFlight(name.trim() || null, c);
      rememberCallSign(c);
      setActiveGroup(toActive(g, c));
      track('group-flight-start');
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not start the group flight.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 rounded-lg border border-violet-400/60 p-3" data-testid="fly-together">
      <p className="flex items-center gap-2 text-sm font-semibold"><Users className="h-4 w-4 text-violet-600 dark:text-violet-300"/> Fly together</p>
      <p className="text-xs text-muted-foreground">{GROUP_FLIGHT_NOTE}</p>
      {group
        ? (
          <>
            <p className="text-xs">The link and QR code above join your group flight too.</p>
            <ActiveGroupBar/>
          </>
        )
        : !signedIn
          ? <p className="text-sm">Sign in to start a group flight.</p>
          : (
            <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void start(); }}>
              <div className="min-w-[10rem] flex-1">
                <label htmlFor="start-call-sign" className="text-xs text-muted-foreground">Your call sign, as the others see you</label>
                <Input id="start-call-sign" value={callSign} maxLength={20} onChange={e => setCallSign(e.target.value)}
                  placeholder="e.g. SE-ABC" className="bg-background"/>
              </div>
              <Button type="submit" variant="outline" disabled={busy || !callSign.trim()}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin"/> : 'Start a group flight'}
              </Button>
            </form>
          )}
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
    </div>
  );
};

const ShareRouteButton: React.FC<Props> = ({ route, altitudes, signedIn, registration }) => {
  const [open, setOpen] = React.useState(false);
  const ready = routeAirports(route).length >= 2;
  return (
    <>
      <Button type="button" variant="outline" size="sm" disabled={!ready} onClick={() => setOpen(true)}>
        <Share2 className="mr-1 h-4 w-4"/> Share
      </Button>
      <ShareRouteDialog route={route} altitudes={altitudes} open={open} onOpenChange={setOpen} signedIn={signedIn} registration={registration}/>
    </>
  );
};

export default ShareRouteButton;

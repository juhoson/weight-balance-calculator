import React from 'react';
import { Check, Copy, Share2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { routeChain } from '../../lib/routePoint';
import { altitudesText, type PlannedRoute, type RouteAltitudes, routeAirports } from '../../lib/route';
import { routeLink } from '../../lib/routeLink';
import { canShareLink, shareLink } from '../../lib/share';
import { track } from '../../lib/analytics';

interface Props {
  route: PlannedRoute;
  /** Shared with the route, when it has a cruise altitude. */
  altitudes?: RouteAltitudes;
}

/**
 * The route as a link and a QR code, for flying it together: anyone opening it gets the route (and
 * its altitudes) in the planner or the app. Nothing is saved, and no account is needed.
 */
export const ShareRouteDialog: React.FC<Props & { open: boolean; onOpenChange: (open: boolean) => void }> = ({
  route, altitudes, open, onOpenChange,
}) => {
  const [name, setName] = React.useState('');
  const [qr, setQr] = React.useState<string | null>(null);
  const [copied, setCopied] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const chain = routeChain(routeAirports(route));
  const link = routeLink(route, altitudes, name);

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
            </div>
          )}
      </DialogContent>
    </Dialog>
  );
};

const ShareRouteButton: React.FC<Props> = ({ route, altitudes }) => {
  const [open, setOpen] = React.useState(false);
  const ready = routeAirports(route).length >= 2;
  return (
    <>
      <Button type="button" variant="outline" size="sm" disabled={!ready} onClick={() => setOpen(true)}>
        <Share2 className="mr-1 h-4 w-4"/> Share
      </Button>
      <ShareRouteDialog route={route} altitudes={altitudes} open={open} onOpenChange={setOpen}/>
    </>
  );
};

export default ShareRouteButton;

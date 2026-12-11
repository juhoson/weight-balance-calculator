import React from 'react';
import { Check, Loader2, Share2, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { createRoute, fetchSharedRoute } from '../../api/backend';
import { routeChain } from '../../lib/routePoint';
import { altitudesOf, altitudesText, fromAirports, type PlannedRoute, type RouteAltitudes } from '../../lib/route';
import type { SharedRoute } from '../../types/route';
import { track } from '../../lib/analytics';
import { clearIncomingLink, incomingLink, onIncomingLink } from '../../lib/incomingLink';
import { parseRouteLink, ROUTE_PARAM } from '../../lib/routeLink';

/** A saved route shared by its owner: ?route=token, looked up on the server. */
const PARAM = 'route';
/** Everything a route link may carry (see routeLink). */
const LINK_PARAMS = [PARAM, ROUTE_PARAM, 'ft', 'ch', 'n'];

interface Props {
  signedIn: boolean;
  /** With the shared cruise altitude and altitude changes, when it has them. */
  onUse: (route: PlannedRoute, altitudes?: RouteAltitudes) => void;
}

/** The link the page or the app was opened with; a new one (tapped while the app is open) starts afresh. */
const SharedRouteBanner: React.FC<Props> = props => {
  const [search, setSearch] = React.useState(incomingLink);
  React.useEffect(() => onIncomingLink(setSearch), []);
  return <SharedRouteFrom key={search} search={search} {...props}/>;
};

/**
 * Shown when opened from a route link (?r=ESOW-ESSB, the route in it) or a saved route's share link
 * (?route=token): use the route, or save a copy.
 */
const SharedRouteFrom: React.FC<Props & { search: string }> = ({ search, signedIn, onUse }) => {
  const [token] = React.useState(() => new URLSearchParams(search).get(PARAM));
  const [linked] = React.useState(() => (token ? null : parseRouteLink(search)));
  const [shared, setShared] = React.useState<SharedRoute | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);

  React.useEffect(() => {
    if (linked) {
      setShared({ name: linked.name ?? '', airports: [linked.route.from, ...linked.route.via, linked.route.to], ...linked.altitudes, sharedBy: '' });
      return;
    }
    if (!token) return;
    fetchSharedRoute(token).then(setShared).catch((e: unknown) =>
      setError(e instanceof Error ? e.message : 'Could not open the shared route.'));
  }, [token]);

  if ((!token && !linked) || dismissed) return null;
  const close = () => { setDismissed(true); clearIncomingLink(LINK_PARAMS); };
  const title = shared?.name || 'Shared route';

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4" role="status">
      <Share2 className="h-5 w-5 shrink-0 text-primary"/>
      <div className="min-w-0 flex-1">
        {error && <p className="text-sm text-red-600">{error}</p>}
        {!error && !shared && <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin"/> Opening shared route…</p>}
        {shared && (
          <>
            <p className="text-sm font-semibold">{title}</p>
            <p className="text-xs text-muted-foreground">
              {routeChain(shared.airports)}{altitudesText(altitudesOf(shared)) && ` · ${altitudesText(altitudesOf(shared))}`}{shared.sharedBy && ` · shared by ${shared.sharedBy}`}
            </p>
          </>
        )}
      </div>
      {shared && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => { onUse(fromAirports(shared.airports), altitudesOf(shared)); track('shared-route'); close(); }}>Use this route</Button>
          {signedIn && (
            <Button type="button" variant="outline" size="sm" disabled={saving || saved}
              onClick={async () => {
                setSaving(true);
                try {
                  await createRoute(shared.name || routeChain(shared.airports), shared.airports, altitudesOf(shared));
                  setSaved(true);
                } catch (e: unknown) {
                  setError(e instanceof Error ? e.message : 'Could not save the route.');
                } finally {
                  setSaving(false);
                }
              }}>
              {saved ? <><Check className="mr-1 h-4 w-4"/> Saved</> : saving ? <Loader2 className="h-4 w-4 animate-spin"/> : 'Save a copy'}
            </Button>
          )}
        </div>
      )}
      <Button type="button" variant="ghost" size="icon" aria-label="Dismiss" onClick={close}><X className="h-4 w-4"/></Button>
    </div>
  );
};

export default SharedRouteBanner;

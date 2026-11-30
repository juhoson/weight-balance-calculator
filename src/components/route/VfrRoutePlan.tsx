import React from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '../ui/Button';
import { fetchAirspacesAlong } from '../../api/backend';
import { adviceFor } from '../../lib/airspace';
import type { PlannedRoute } from '../../lib/route';
import { routeChain } from '../../lib/routePoint';
import { DEFAULT_ALTITUDE_FT } from '../../lib/useEnrouteForecast';
import { airportReportingPoints } from '../../lib/useRouteWeather';
import { planVfrRoute, type VfrRoutePlan } from '../../lib/vfrRoute';
import { obstaclesBy } from '../../lib/worldObstacles';
import type { RouteWeather } from '../../types/route';

const keyOf = (r: Pick<PlannedRoute, 'from' | 'to' | 'via'>) => [r.from, ...r.via, r.to].join('|');
/** How long the planning waits for obstacles, and how far from the line they're asked for. */
const OBSTACLES_WAIT_MS = 20_000;
const OBSTACLES_NEAR_NM = 10;
/** Airspace names shown before "and 4 more". */
const MAX_NAMES = 6;
const listed = (names: string[]) => (names.length <= MAX_NAMES ? names.join(', ')
  : `${names.slice(0, MAX_NAMES).join(', ')} and ${names.length - MAX_NAMES} more`);

export interface VfrPlanner {
  /** Flies to this airport instead, by a VFR route planned once its position is known. */
  flyTo: (code: string) => void;
  planning: boolean;
  result: { plan: VfrRoutePlan; route: PlannedRoute; cruiseFt: number } | null;
  undo: () => void;
  direct: () => void;
  dismiss: () => void;
}

/** Plans a VFR route to a destination picked on the map, and keeps the route there was to go back to. */
export function useVfrPlanner(route: PlannedRoute, onChange: (route: PlannedRoute) => void, data: RouteWeather | null,
  cruiseAltitudeFt: number | null | undefined, maxWaypoints: number): VfrPlanner {
  const [wanted, setWanted] = React.useState<{ key: string; before: PlannedRoute } | null>(null);
  const [done, setDone] = React.useState<{ plan: VfrRoutePlan; route: PlannedRoute; cruiseFt: number; before: PlannedRoute } | null>(null);
  const latest = React.useRef({ route, onChange, data, cruiseAltitudeFt, maxWaypoints });
  latest.current = { route, onChange, data, cruiseAltitudeFt, maxWaypoints };
  const key = keyOf(route);
  const ready = !!wanted && wanted.key === key && !!data && !(data.waypoints ?? []).length
    && data.departure.code === route.from && data.arrival.code === route.to;

  // Changed by the pilot since: not planned over.
  React.useEffect(() => { if (wanted && wanted.key !== key) setWanted(null); }, [wanted, key]);

  React.useEffect(() => {
    const now = latest.current;
    if (!ready || !wanted || !now.data) return;
    let live = true;
    const { departure, arrival } = now.data;
    const cruiseFt = now.cruiseAltitudeFt ?? DEFAULT_ALTITUDE_FT;
    // A country not yet on the server can take minutes: planned without those obstacles, and said so.
    const deadline = Date.now() + OBSTACLES_WAIT_MS;
    Promise.all([departure.code, arrival.code].map(airportReportingPoints))
      .then(points => planVfrRoute(departure, arrival, {
        reportingPoints: points.flat(), cruiseFt, maxWaypoints: now.maxWaypoints,
        fetchObstacles: r => obstaclesBy(r, OBSTACLES_NEAR_NM, deadline), fetchAirspaces: fetchAirspacesAlong,
      }))
      .then(plan => {
        if (!live) return;
        const planned = { ...latest.current.route, via: plan.via, auto: false };
        if (plan.via.length) latest.current.onChange(planned);
        setDone({ plan, route: planned, cruiseFt, before: wanted.before });
        setWanted(null);
      }, () => { if (live) setWanted(null); });
    return () => { live = false; };
  }, [ready, wanted]);

  const change = (r: PlannedRoute) => { setDone(null); onChange(r); };
  return {
    flyTo: code => {
      const next = { ...route, to: code, via: [], auto: false };
      change(next);
      setWanted({ key: keyOf(next), before: route });
    },
    planning: !!wanted,
    result: done && keyOf(done.route) === key ? done : null,
    undo: () => { if (done) change({ ...done.before, auto: false }); },
    direct: () => change({ ...route, via: [], auto: false }),
    dismiss: () => setDone(null),
  };
}

/** What the planned route is, what it keeps clear of and what it still goes through. */
export const VfrRouteBanner: React.FC<{ planner: VfrPlanner; failed?: boolean }> = ({ planner, failed = false }) => {
  const { result } = planner;
  if (planner.planning && !failed) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-xs">
        <Loader2 className="h-4 w-4 animate-spin"/> Planning a VFR route…
      </p>
    );
  }
  if (!result) return null;
  const { plan, route, cruiseFt } = result;
  const closeBy = plan.remaining.filter(c => c.status === 'close');
  const entered = plan.remaining.filter(c => c.status === 'inside');
  const named = (list: typeof entered) => listed(list
    .map(c => `${c.airspace.name} (${adviceFor(c.airspace).hint.replace(/\.$/, '').toLowerCase()})`)
    .filter((n, i, all) => all.indexOf(n) === i));
  return (
    <div role="status" data-testid="vfr-route" className="max-h-48 space-y-1 overflow-y-auto rounded-md border border-border bg-background px-3 py-2 text-xs">
      <p>
        Suggested VFR route at {cruiseFt.toLocaleString('en')} ft: <strong>{routeChain([route.from, ...route.via, route.to])}</strong>
        {' '}({route.via.length ? `${Math.round(plan.extraNm)} NM longer than direct` : 'direct'})
      </p>
      {!plan.airspaceChecked && (
        <p role="alert" className="font-medium text-red-600">
          The airspace could not be loaded, so this route does not avoid any airspace or obstacles. Check it before you use the route.
        </p>
      )}
      {plan.obstaclesAvoided > 0 && (
        <p>Goes around {plan.obstaclesAvoided} {plan.obstaclesAvoided === 1 ? 'obstacle' : 'obstacles'} it would pass too close to.</p>
      )}
      {plan.airspaceChecked && !plan.obstaclesChecked && (
        <p role="alert" className="font-medium text-red-600">Not all the obstacles have loaded, so this route may not avoid them: plan it again in a few minutes.</p>
      )}
      {plan.avoided.length > 0 && <p>Goes around: {listed(plan.avoided)}.</p>}
      {entered.length > 0 && <p className="text-amber-700 dark:text-amber-300">Still goes through: {named(entered)}.</p>}
      {closeBy.length > 0 && <p className="text-amber-700 dark:text-amber-300">Passes just above or below: {named(closeBy)}.</p>}
      <p className="text-muted-foreground">
        Goes around airspace and known obstacles (the lists are not complete, and unofficial outside Sweden), not terrain, weather or NOTAMs: check the height above
        ground and the official charts. If you change the altitude, check the route again.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={planner.dismiss}>Keep</Button>
        {route.via.length > 0 && <Button type="button" variant="outline" size="sm" onClick={planner.direct}>Fly direct</Button>}
        <Button type="button" variant="ghost" size="sm" onClick={planner.undo}>Undo</Button>
      </div>
    </div>
  );
};

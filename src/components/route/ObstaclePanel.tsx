import React from 'react';
import Curtain from '../ui/Curtain';
import { TriangleAlert } from 'lucide-react';
import { altitudeAlongPoints } from '../../lib/airspace';
import type { PathPoint } from '../../lib/enroute';
import {
  heightText, heightUnknown, OBSTACLE_CORRIDOR_NM, OBSTACLE_MARGIN_FT, obstacleKind, obstaclesAiracText, obstaclesAlong, obstaclesOutOfDate, type RouteObstacle,
} from '../../lib/obstacles';
import { useObstacles } from '../../lib/worldObstacles';
import About from '../ui/About';

type At = { lat: number; lon: number };
const ft = (n: number) => Math.round(n).toLocaleString('en');
/** Listed besides the warnings: the highest few. */
const SHOWN = 5;

/**
 * The obstacles of 100 m or more within 5 NM of the route (AIP ENR 5.4), against the planned
 * altitude abeam each: less than 500 ft clearance is a warning.
 */
/** The obstacles along a route against a planned path, as they load (data null before any has). */
export function useRouteObstacles(route: At[], path: PathPoint[]) {
  const { data, loading, failed } = useObstacles(route, OBSTACLE_CORRIDOR_NM);
  const list = React.useMemo(
    () => (data && route.length > 1 ? obstaclesAlong(data.obstacles, route, altitudeAlongPoints(path)) : []),
    [data, route, path]);
  return { data, loading, failed, list };
}

const ObstaclePanel: React.FC<{ route: At[]; path: PathPoint[]; basis: string }> = ({ route, path, basis }) => {
  const { data, loading, failed, list } = useRouteObstacles(route, path);

  if (!data) {
    return failed ? <p role="alert" className="text-sm text-red-600">The obstacles could not be loaded.</p>
      : <p className="text-xs text-muted-foreground">Loading obstacles…</p>;
  }
  const low = list.filter(o => o.clearanceFt < OBSTACLE_MARGIN_FT);
  const warnings = low.filter(o => !heightUnknown(o));
  const unknown = low.filter(heightUnknown);
  const others = list.filter(o => o.clearanceFt >= OBSTACLE_MARGIN_FT).sort((a, b) => b.topFt - a.topFt).slice(0, SHOWN);
  const stale = obstaclesOutOfDate(data.dates);

  return (
    <section aria-label="Obstacles along the route" className="space-y-2 rounded-md border border-border p-3 text-sm">
      <h3 className="font-semibold">
        Obstacles within {OBSTACLE_CORRIDOR_NM} NM <span className="font-normal text-muted-foreground">· {list.length} listed</span>
      </h3>
      {warnings.length > 0 && (
        <div role="alert" className="space-y-1 rounded-md border border-red-400 bg-red-50 p-2 text-red-900 dark:bg-red-950/40 dark:text-red-200">
          <p className="flex items-center gap-1 font-semibold">
            <TriangleAlert className="h-4 w-4"/>
            {warnings.length === 1 ? '1 obstacle' : `${warnings.length} obstacles`} less than {OBSTACLE_MARGIN_FT} ft below the planned altitude
          </p>
          <ul className="space-y-0.5">{warnings.slice(0, 8).map((o, i) => <Row key={i} o={o} warn/>)}</ul>
          {warnings.length > 8 && <p className="text-xs">and {warnings.length - 8} more: climb, or route around them.</p>}
        </div>
      )}
      {unknown.length > 0 && (
        <Curtain id="route.obstaclesUnknown" title={`${unknown.length} of unknown height`}
          summary={`too close if as tall as their kind gets (${obstacleKind(unknown[0].type).toLowerCase()}: ${ft(unknown[0].heightFt)} ft)`}>
          <ul className="space-y-0.5 text-amber-700 dark:text-amber-300">{unknown.slice(0, 20).map((o, i) => <Row key={i} o={o}/>)}</ul>
          {unknown.length > 20 && <p className="text-xs">and {unknown.length - 20} more.</p>}
        </Curtain>
      )}
      {loading && <p role="status" className="text-xs text-muted-foreground">Still loading obstacles outside Sweden: the first time in a country can take a few minutes…</p>}
      {failed && <p role="alert" className="text-red-600">Some obstacles outside Sweden could not be loaded, so the list is missing them. Trying again every minute.</p>}
      {list.length === 0 ? (!loading && !failed &&
        <p className="text-muted-foreground">None listed near the route (the lists are not complete).</p>
      ) : others.length > 0 && (
        <Curtain id="route.obstacles" title={warnings.length ? 'Others' : 'Highest'}
          summary={`${others.length}, all at least ${OBSTACLE_MARGIN_FT} ft below ${basis}`}>
          <ul className="space-y-0.5">{others.map((o, i) => <Row key={i} o={o}/>)}</ul>
        </Curtain>
      )}
      {stale && (
        <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">
          Sweden&apos;s obstacle list ({obstaclesAiracText(data.dates)}) is out of date: check the AIP.
        </p>
      )}
      <About id="route.obstacles"><p>
        Sweden: AIP ENR 5.4, {obstaclesAiracText(data.dates)}{stale ? ', out of date: check the AIP' : ''}. Only obstacles of 100 m or more,
        and LFV notes the list is not complete: lower masts, wind turbines and power lines are not in it.
        Elsewhere: openAIP, from OpenStreetMap contributors. Unofficial, and many obstacles are missing from it. Many wind turbines have no
        height there, or only their hub&apos;s: their tops are taken high, but a wrong height can still be too low. Check the AIP.
      </p></About>
    </section>
  );
};

const Row: React.FC<{ o: RouteObstacle; warn?: boolean }> = ({ o, warn }) => (
  <li className="tabular-nums">
    <strong>{obstacleKind(o.type)}</strong> {o.name}: <strong>{ft(o.topFt)} ft MSL</strong> ({o.basis ? heightText(o) : `${ft(o.heightFt)} AGL`}{o.lit ? ', lit' : ''}),
    {' '}{o.offNm < 0.5 ? 'on the route' : `${o.offNm.toFixed(1)} NM off`} at {Math.round(o.alongNm)} NM
    {warn && <> · planned {ft(o.plannedFt)} ft, {o.clearanceFt >= 0 ? `${ft(o.clearanceFt)} ft above it` : `${ft(-o.clearanceFt)} ft below its top`}</>}
  </li>
);

export default ObstaclePanel;

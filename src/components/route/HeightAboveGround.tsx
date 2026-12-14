import React from 'react';
import { TriangleAlert } from 'lucide-react';
import { enroute, type HeightPoint, lowestHeight, lowStretches, type LowStretch } from '../../lib/heightAboveGround';
import { heightUnknown, OBSTACLE_MARGIN_FT, obstacleKind, type RouteObstacle } from '../../lib/obstacles';
import About from '../ui/About';

/** The route's planned path against the ground and the obstacles, as it is now. */
export interface RouteClearance {
  heights: HeightPoint[];
  totalNm: number;
  terrain: 'loading' | 'ok' | 'failed';
  obstacles: RouteObstacle[];
  obstaclesFailed: boolean;
  obstaclesLoading?: boolean;
}

const ft = (n: number) => Math.round(n).toLocaleString('en');
/** To the nearest 50 ft down: the ground isn't known better. */
const about = (n: number) => ft(Math.floor(n / 50) * 50);
const range = (s: LowStretch) => {
  const from = Math.round(s.fromNm), to = Math.round(s.toNm);
  return from === to ? `at ${from} NM` : `at ${from}–${to} NM`;
};
const aglText = (p: HeightPoint) => (p.aglFt < 0 ? `the ground is ${about(-p.aglFt + 49)} ft above the path` : `about ${about(p.aglFt)} ft above ground`);
/** Obstacles this close to the route are warned of on the map; the obstacle list has those further off. */
const MAP_OBSTACLE_NM = 1;

/** On the map and in the map planner: too low over the ground or an obstacle. Nothing when there's nothing to say. */
export const LowRouteWarning: React.FC<{ clearance: RouteClearance }> = ({ clearance: c }) => {
  const low = lowStretches(c.heights, c.totalNm);
  const worst = low.reduce<LowStretch | null>((w, s) => (!w || s.lowest.aglFt < w.lowest.aglFt ? s : w), null);
  // Least clearance first.
  const tooClose = c.obstacles.filter(o => o.offNm <= MAP_OBSTACLE_NM && o.clearanceFt < OBSTACLE_MARGIN_FT);
  const close = tooClose.filter(o => !heightUnknown(o));
  const unknown = tooClose.filter(heightUnknown);
  const waiting = [c.terrain === 'loading' && 'the height above ground', c.obstaclesLoading && 'the obstacles'].filter(Boolean).join(' and ');
  if (!worst && tooClose.length === 0 && c.terrain !== 'failed' && !c.obstaclesFailed) {
    // Not yet checked isn't all clear.
    return waiting
      ? <p role="status" className="rounded-md border border-border bg-background px-3 py-2 text-xs text-muted-foreground">Checking {waiting}…</p>
      : null;
  }
  const red = worst?.warn || close.length > 0;
  return (
    <div role="alert" aria-label="Low route" className={`space-y-0.5 rounded-md border px-3 py-2 text-xs ${red
      ? 'border-red-400 bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-200'
      : 'border-amber-500/40 bg-amber-50 text-amber-950 dark:bg-amber-950 dark:text-amber-100'}`}>
      {worst && (
        <p className="flex gap-1.5"><TriangleAlert className="h-4 w-4 shrink-0"/>
          <span><strong>Low over the ground:</strong> {aglText(worst.lowest)} {range(worst)}
            {low.length > 1 && `, and low on ${low.length - 1} more ${low.length === 2 ? 'stretch' : 'stretches'}`}.</span></p>
      )}
      {close.length > 0 && (
        <p className="flex gap-1.5"><TriangleAlert className="h-4 w-4 shrink-0"/>
          <span><strong>{close.length === 1 ? '1 obstacle' : `${close.length} obstacles`}</strong> within {MAP_OBSTACLE_NM} NM without {OBSTACLE_MARGIN_FT} ft
            clearance. Least: {obstacleKind(close[0].type).toLowerCase()} {close[0].name}, {ft(close[0].topFt)} ft MSL, at {Math.round(close[0].alongNm)} NM.</span></p>
      )}
      {unknown.length > 0 && (
        <p className="flex gap-1.5"><TriangleAlert className="h-4 w-4 shrink-0"/>
          <span><strong>{unknown.length === 1 ? '1 obstacle' : `${unknown.length} obstacles`} of unknown height</strong> within {MAP_OBSTACLE_NM} NM:
            {' '}without {OBSTACLE_MARGIN_FT} ft clearance if as tall as they can be. First at {Math.round(Math.min(...unknown.map(o => o.alongNm)))} NM.</span></p>
      )}
      {waiting && <p>Still checking {waiting}…</p>}
      {c.terrain === 'failed' && <p>The ground heights could not be loaded: low heights over the ground are not warned of.</p>}
      {c.obstaclesFailed && <p>Some obstacles could not be loaded: they are not warned of.</p>}
    </div>
  );
};

/** The height above ground along the route: the lowest, each leg's lowest, and where it's too low. */
const HeightPanel: React.FC<{ clearance: RouteClearance; legs: Array<{ from: string; to: string; distanceNm: number }> }> = ({ clearance: c, legs }) => {
  const lowest = lowestHeight(c.heights, c.totalNm);
  const low = lowStretches(c.heights, c.totalNm);
  let start = 0;
  const perLeg = legs.map(l => {
    const from = start;
    start += l.distanceNm;
    const end = start;
    const at = c.heights.filter(p => enroute(p, c.totalNm) && p.nm >= from && p.nm <= end);
    return { name: `${l.from} → ${l.to}`, lowest: at.reduce<HeightPoint | null>((m, p) => (!m || p.aglFt < m.aglFt ? p : m), null) };
  });
  return (
    <section aria-label="Height above ground" className="space-y-2 rounded-md border border-border p-3 text-sm">
      <h3 className="font-semibold">Height above ground</h3>
      {c.terrain === 'loading' && <p className="text-xs text-muted-foreground">Loading the ground heights…</p>}
      {c.terrain === 'failed' && (
        <p role="alert" className="text-amber-700 dark:text-amber-300">The ground heights could not be loaded, so nothing here is checked.</p>
      )}
      {c.terrain === 'ok' && lowest && (
        <p>Lowest en route: <strong>{aglText(lowest)}</strong> at {Math.round(lowest.nm)} NM (path {ft(lowest.pathFt)} ft, ground {ft(lowest.groundFt)} ft).</p>
      )}
      {c.terrain === 'ok' && low.length > 0 && (
        <ul role="alert" className="space-y-0.5">
          {low.map(s => (
            <li key={s.fromNm} className={s.warn ? 'font-semibold text-red-700 dark:text-red-300' : 'text-amber-700 dark:text-amber-300'}>
              {range(s)}: {aglText(s.lowest)} (ground {ft(s.lowest.groundFt)} ft)
            </li>
          ))}
        </ul>
      )}
      {c.terrain === 'ok' && perLeg.length > 1 && (
        <ul className="grid gap-x-4 text-xs text-muted-foreground sm:grid-cols-2">
          {perLeg.map((l, i) => l.lowest && <li key={i} className="tabular-nums">{l.name}: lowest {aglText(l.lowest)}</li>)}
        </ul>
      )}
      <About id="route.height"><p>
        Red under 500 ft, amber under 1,000 ft. Near the departure and arrival (3 NM, less on a short route), only ground above the path is warned
        of. Straight below the route only, from samples of a 90 m elevation model{spacingText(c.heights)}: higher ground between them or beside the
        route is missed, so check the chart. Trees and buildings are not counted.
      </p></About>
    </section>
  );
};

function spacingText(heights: HeightPoint[]): string {
  if (heights.length < 2) return '';
  return ` about every ${((heights[heights.length - 1].nm - heights[0].nm) / (heights.length - 1)).toFixed(1)} NM`;
}

export default HeightPanel;

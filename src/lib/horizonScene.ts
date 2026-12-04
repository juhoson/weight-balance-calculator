/**
 * What else the artificial horizon shows, in its degrees (right of the track, above the
 * horizontal; see lib/horizonRunway's seenFrom): the ground ahead coloured by what it is (fields,
 * forest, water, built-up, from lib/landcover), obstacles, other traffic and the next waypoint.
 * A rough picture for orientation, not synthetic vision to fly by.
 */
import { Cover, type CoverAt } from './landcover';
import { type Deg, seenFrom } from './horizonRunway';
import { bearingDistance, pointAhead } from './navigation';
import type { Obstacle } from './obstacles';
import { relativeAltText, type TrafficNear } from './traffic';

type At = { lat: number; lon: number };
export type Eye = At & { altFt: number; trackDeg: number };

const FT_PER_NM = 6076.12;
/** The ground is drawn from this far, NM, ... */
const GROUND_FAR_NM = 11;
/** ... to where it is this far below the horizontal, degrees (below the bottom of the picture), ... */
const GROUND_NEAR_DEG = 60;
/** ... and these degrees either side of the track, in steps of this. */
const GROUND_HALF_DEG = 69, GROUND_STEP_DEG = 1.5;

/**
 * The distances between which the ground is drawn in bands, NM, nearest first: as seen from this
 * high, about a degree apart (closer near the horizon, where the ground is foreshortened), so a band
 * near the aircraft is no bigger on the screen than one far off.
 */
export function groundRings(heightFt: number): number[] {
  const h = Math.max(50, heightFt) / FT_PER_NM;
  const rad = Math.PI / 180;
  const out = [GROUND_FAR_NM];
  let deg = Math.atan(h / GROUND_FAR_NM) / rad;
  while (deg < GROUND_NEAR_DEG) {
    deg += Math.max(0.3, Math.min(1, deg * 0.2));
    out.push(h / Math.tan(Math.min(deg, GROUND_NEAR_DEG) * rad));
  }
  return out.reverse();
}

export interface GroundPatch {
  cover: Cover;
  /** The patch's outline. */
  points: Deg[];
  /** Further away fainter, as haze does. */
  opacity: number;
}

/** What the picture colours a cover with; null: left as the plain ground. */
export const COVER_COLOUR: Partial<Record<Cover, string>> = {
  [Cover.FIELD]: '#8fae4b',
  [Cover.ROAD]: '#8fae4b',
  [Cover.FOREST]: '#2f5a2c',
  [Cover.LAKE]: '#3a7cc2',
  [Cover.SEA]: '#3a7cc2',
  [Cover.BUILT]: '#9b958a',
  [Cover.WETLAND]: '#6d7f58',
  [Cover.RUNWAY]: '#55555b',
};

/**
 * The ground ahead in patches of one cover: a band between two distances at a time, the steps
 * along it of the same cover joined. `groundFt` the ground's elevation at a point.
 */
export function groundPicture(eye: Eye, cover: CoverAt, groundFt: (p: At) => number): GroundPatch[] {
  const cols = Math.round((2 * GROUND_HALF_DEG) / GROUND_STEP_DEG) + 1;
  const offs = Array.from({ length: cols }, (_, j) => -GROUND_HALF_DEG + j * GROUND_STEP_DEG);
  const rings = groundRings(eye.altFt - groundFt(eye));
  const seen: Array<Array<Deg | null>> = rings.map(nm => offs.map(o => {
    const p = pointAhead(eye, eye.trackDeg + o, nm);
    return seenFrom(eye, p, Math.min(groundFt(p), eye.altFt - 3));
  }));
  const out: GroundPatch[] = [];
  for (let i = 0; i + 1 < rings.length; i++) {
    const midNm = (rings[i] + rings[i + 1]) / 2;
    const opacity = 1 - 0.45 * Math.max(0, Math.min(1, Math.log(midNm / 0.1) / Math.log(GROUND_FAR_NM / 0.1)));
    let from = -1, kind: Cover | null = null;
    const flush = (to: number) => {
      if (kind == null || from < 0 || !COVER_COLOUR[kind]) return;
      const near = seen[i].slice(from, to + 1), far = seen[i + 1].slice(from, to + 1);
      if ([...near, ...far].some(p => !p)) return;
      out.push({ cover: kind, points: [...(near as Deg[]), ...(far as Deg[]).reverse()], opacity });
    };
    for (let j = 0; j + 1 < cols; j++) {
      const c = cover(pointAhead(eye, eye.trackDeg + offs[j] + GROUND_STEP_DEG / 2, midNm));
      if (c !== kind) { flush(j); kind = c; from = j; }
    }
    flush(cols - 1);
  }
  return out;
}

/** Obstacles drawn within this, NM. */
export const OBSTACLE_SEEN_NM = 6;

export interface ObstacleSeen {
  base: Deg;
  top: Deg;
  /** Its top within the margin below the aircraft, or above it. */
  warn: boolean;
  /** Its top, ft MSL, shown when close. */
  label: string | null;
}

export function obstaclesSeen(eye: Eye, list: Obstacle[], marginFt: number): ObstacleSeen[] {
  return list.flatMap(o => {
    const { nm } = bearingDistance(eye, o);
    if (nm > OBSTACLE_SEEN_NM) return [];
    const top = seenFrom(eye, o, o.topFt), base = seenFrom(eye, o, o.topFt - o.heightFt);
    if (!top || !base) return [];
    return [{ base, top, warn: o.topFt >= eye.altFt - marginFt, label: nm <= 3 ? String(Math.round(o.topFt)) : null }];
  });
}

export interface TrafficSeen {
  at: Deg;
  /** A warning (closing in), near (within 6 NM and 1,200 ft), or further. */
  level: 'conflict' | 'near' | 'other';
  /** "+04↑" */
  label: string;
  above: boolean;
}

export function trafficSeen(eye: Eye, list: TrafficNear[]): TrafficSeen[] {
  return list.flatMap(t => {
    const at = seenFrom(eye, t, t.altFt ?? eye.altFt);
    if (!at) return [];
    const near = t.nm <= 6 && (t.dAltFt == null || Math.abs(t.dAltFt) <= 1200);
    return [{ at, level: t.conflict ? 'conflict' : near ? 'near' : 'other', label: relativeAltText(t), above: (t.dAltFt ?? 0) >= 0 }];
  });
}

export interface WaypointSeen {
  name: string;
  nm: number;
  /** Its bearing from the track, degrees (right positive). */
  relDeg: number;
  /** Where it is in the picture (on the ground), when within the picture. */
  at: Deg | null;
}

export function waypointSeen(eye: Eye, p: At, groundFt: number, name: string): WaypointSeen {
  const { nm, deg } = bearingDistance(eye, p);
  const relDeg = ((((deg - eye.trackDeg) % 360) + 540) % 360) - 180;
  return { name, nm, relDeg, at: seenFrom(eye, p, Math.min(groundFt, eye.altFt)) };
}

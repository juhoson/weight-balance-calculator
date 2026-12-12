/**
 * What else the artificial horizon shows, in its degrees (right of the track, above the
 * horizontal; see lib/horizonRunway's seenFrom): the ground ahead coloured by what it is (fields,
 * forest, water, built-up, from lib/landcover), obstacles, other traffic and the next waypoint.
 * A rough picture for orientation, not synthetic vision to fly by.
 */
import { Cover, type CoverAt, type GroundLine, type GroundLineKind } from './landcover';
import { type Deg, seenFrom } from './horizonRunway';
import { bearingDistance } from './navigation';
import type { Obstacle } from './obstacles';
import { relativeAltText, type TrafficNear } from './traffic';

type At = { lat: number; lon: number };
export type Eye = At & { altFt: number; trackDeg: number };

const FT_PER_NM = 6076.12;
/** The ground is drawn out to this far, NM, low down; higher up further (groundFarNm), ... */
const GROUND_FAR_NM = 11;
/** ... at most this far: a third of the way to the horizon, from about 1,500 ft up. */
export const GROUND_FAR_MAX_NM = 20;
/** ... from where it is this far below the horizontal, degrees (below the bottom of the picture), ... */
const GROUND_NEAR_DEG = 60;
/** ... up to this far either side of the track, degrees. */
const GROUND_HALF_DEG = 75;
/** The smallest squares, NM (about two of the map's cells), and the largest: this many times bigger. */
const CELL_NM = 0.025, CELL_LEVELS = 8;
/**
 * How big a square looks at most, roughly (between its width and its foreshortened depth), radians:
 * further off and the bigger squares look no bigger than the near small ones.
 */
const CELL_SEEN = 0.045;

/** How far the ground is drawn, NM, at a height above it: further the higher (the horizon is further), so height shows. */
export function groundFarNm(aglFt: number): number {
  const horizonNm = 1.17 * Math.sqrt(Math.max(0, aglFt));
  return Math.max(GROUND_FAR_NM, Math.min(GROUND_FAR_MAX_NM, horizonNm / 3));
}

/** The earth's radius with the usual refraction (k = 0.13), m: the ground drops away below a level line by d² / 2R. */
const EARTH_R_M = 6371000 / (1 - 0.13);
const M_PER_FT = 0.3048;

/** Seen from the eye like seenFrom, the ground's curve taken into account: far off it lies a little lower. */
function seenOnEarth(eye: Eye, p: At, ft: number): Deg | null {
  const dy = (p.lat - eye.lat) * 111_320, dx = (p.lon - eye.lon) * 111_320 * Math.cos((eye.lat * Math.PI) / 180);
  const drop = (dx * dx + dy * dy) / (2 * EARTH_R_M) / M_PER_FT;
  return seenFrom(eye, p, ft - drop);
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
 * With snow on the ground (see snowNow): white fields, the forest dark under its snow, grey towns.
 * Lakes keep their blue (frozen or not, water stays water for a forced landing); runways their grey.
 */
export const WINTER_COVER_COLOUR: Partial<Record<Cover, string>> = {
  [Cover.FIELD]: '#e9eef3',
  [Cover.ROAD]: '#e9eef3',
  [Cover.FOREST]: '#3d4a42',
  [Cover.LAKE]: '#6f96bd',
  [Cover.SEA]: '#4f84b8',
  [Cover.BUILT]: '#b9b8b4',
  [Cover.WETLAND]: '#d3dad6',
  [Cover.RUNWAY]: '#55555b',
};

/** Winter from this much snow on the ground, m. */
export const WINTER_SNOW_M = 0.02;

/** Each square's cover, once looked up: kept for as long as the same tiles are (a new lookup, a new cache). */
const coverCache = new WeakMap<CoverAt, Map<string, Cover | null>>();
const CACHE_MAX = 200_000;

/** The cover most of a square is: the middle of a small one, 4 × 4 points of a bigger one. */
function squareCover(cover: CoverAt, key: string, x0: number, y0: number, s: number, level: number, cosRef: number): Cover | null {
  let cache = coverCache.get(cover);
  if (!cache) { cache = new Map(); coverCache.set(cover, cache); }
  if (cache.has(key)) return cache.get(key) as Cover | null;
  if (cache.size > CACHE_MAX) cache.clear();
  const n = level < 2 ? 1 : 4;
  const votes = new Map<Cover | null, number>();
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      const c = cover({ lat: (y0 + ((b + 0.5) * s) / n) / 60, lon: (x0 + ((a + 0.5) * s) / n) / (60 * cosRef) });
      votes.set(c, (votes.get(c) ?? 0) + 1);
    }
  }
  let best: Cover | null = null, most = 0;
  votes.forEach((v, c) => { if (v > most) { most = v; best = c; } });
  cache.set(key, best);
  return best;
}

/**
 * The ground ahead in patches of one cover. The squares are fixed to the ground (smaller near the
 * aircraft, bigger further off), each looked up once: as the aircraft moves they only move in the
 * picture, so the ground flows by instead of flickering as it is looked at anew each frame. A row's
 * squares of the same cover are joined. `groundFt` the ground's elevation at a point.
 */
export function groundPicture(eye: Eye, cover: CoverAt, groundFt: (p: At) => number,
  farNm = groundFarNm(eye.altFt - groundFt(eye))): GroundPatch[] {
  // NM east and north on a grid that stays put (its scale changes only at whole degrees of latitude).
  const latRef = Math.round(eye.lat), cosRef = Math.cos((latRef * Math.PI) / 180);
  const ex = eye.lon * 60 * cosRef, ey = eye.lat * 60;
  const h = Math.max(50, eye.altFt - groundFt(eye)) / FT_PER_NM;
  const nearNm = h / Math.tan((GROUND_NEAR_DEG * Math.PI) / 180);
  const offOf = (x: number, y: number) => {
    const d = (Math.atan2(x - ex, y - ey) * 180) / Math.PI - eye.trackDeg;
    return ((((d % 360) + 540) % 360) - 180);
  };
  const leaves: Array<{ level: number; i: number; j: number; c: Cover; nm: number }> = [];
  const visit = (level: number, i: number, j: number) => {
    const s = CELL_NM * 2 ** level, x0 = i * s, y0 = j * s;
    const dx = Math.max(x0 - ex, 0, ex - (x0 + s)), dy = Math.max(y0 - ey, 0, ey - (y0 + s));
    const d = Math.hypot(dx, dy);
    const far = Math.hypot(Math.max(Math.abs(x0 - ex), Math.abs(x0 + s - ex)), Math.max(Math.abs(y0 - ey), Math.abs(y0 + s - ey)));
    if (d > farNm || far < nearNm) return;
    if (d > s) {
      // Well clear of the aircraft: none of it ahead, none of it drawn.
      const offs = [[x0, y0], [x0 + s, y0], [x0, y0 + s], [x0 + s, y0 + s]].map(([x, y]) => offOf(x, y));
      if (offs.every(o => o > GROUND_HALF_DEG) || offs.every(o => o < -GROUND_HALF_DEG)
        || offs.every(o => Math.abs(o) > GROUND_HALF_DEG)) return;
    }
    const wanted = Math.max(CELL_NM, (CELL_SEEN * d ** 1.5) / Math.sqrt(h));
    if (level > 0 && (s > wanted || d < s)) {
      for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) visit(level - 1, 2 * i + a, 2 * j + b);
      return;
    }
    const c = squareCover(cover, `${latRef}|${level}|${i}|${j}`, x0, y0, s, level, cosRef);
    if (c == null || !COVER_COLOUR[c]) return;
    leaves.push({ level, i, j, c, nm: Math.hypot(x0 + s / 2 - ex, y0 + s / 2 - ey) });
  };
  const top = CELL_NM * 2 ** CELL_LEVELS;
  for (let i = Math.floor((ex - farNm) / top); i * top <= ex + farNm; i++) {
    for (let j = Math.floor((ey - farNm) / top); j * top <= ey + farNm; j++) visit(CELL_LEVELS, i, j);
  }

  // Each corner as seen, once (the squares share them).
  const seen = new Map<string, Deg | null>();
  const corner = (level: number, i: number, j: number): Deg | null => {
    const key = `${level}|${i}|${j}`;
    let v = seen.get(key);
    if (v === undefined) {
      const s = CELL_NM * 2 ** level;
      const p = { lat: (j * s) / 60, lon: (i * s) / (60 * cosRef) };
      v = seenOnEarth(eye, p, Math.min(groundFt(p), eye.altFt - 3));
      seen.set(key, v);
    }
    return v;
  };
  leaves.sort((a, b) => a.level - b.level || a.j - b.j || a.i - b.i);
  const out: GroundPatch[] = [];
  const opacityAt = (nm: number) => 1 - 0.45 * Math.max(0, Math.min(1, Math.log(Math.max(0.1, nm) / 0.1) / Math.log(farNm / 0.1)));
  let run: typeof leaves = [];
  const flush = () => {
    if (run.length > 0) {
      const { level, j, c } = run[0];
      const i0 = run[0].i, i1 = run[run.length - 1].i + 1;
      const near: Deg[] = [], far: Deg[] = [];
      for (let i = i0; i <= i1; i++) {
        near.push(corner(level, i, j) as Deg);
        far.push(corner(level, i, j + 1) as Deg);
      }
      const nm = run.reduce((t, l) => t + l.nm, 0) / run.length;
      out.push({ cover: c, points: [...near, ...far.reverse()], opacity: opacityAt(nm) });
    }
    run = [];
  };
  leaves.forEach(l => {
    // Only squares with all four corners in the picture.
    if (!corner(l.level, l.i, l.j) || !corner(l.level, l.i + 1, l.j) || !corner(l.level, l.i, l.j + 1) || !corner(l.level, l.i + 1, l.j + 1)) {
      flush();
      return;
    }
    const last = run[run.length - 1];
    if (last && !(last.level === l.level && last.j === l.j && last.i + 1 === l.i && last.c === l.c)) flush();
    run.push(l);
  });
  flush();
  return out;
}

export interface LineSeen {
  kind: GroundLineKind;
  points: Deg[];
  /** How far off, NM, about: the line's width and how faint it is go by it. */
  nm: number;
}

/** Near, a line's points are this far apart at most, NM (so it follows the ground and the picture's curve) ... */
const LINE_STEP_NM = 0.1;
/** ... further off, this share of the distance (a far line looks short). */
const LINE_STEP_SHARE = 0.12;
/** A line is drawn in pieces of about this share of its distance (each as wide as it looks there), at least LINE_STEP_NM × 4. */
const LINE_PIECE_SHARE = 0.4;
/** Ordinary roads only out to this share of how far the ground is drawn (in a town they would be a tangle); motorways, railways and rivers all the way. */
const ROAD_SHARE = 0.45;

type Box = { s: number; n: number; w: number; e: number };
const boxes = new WeakMap<GroundLine, Box>();
function boxOf(line: GroundLine): Box {
  let b = boxes.get(line);
  if (!b) {
    b = { s: 90, n: -90, w: 180, e: -180 };
    for (const [la, lo] of line.points) {
      b.s = Math.min(b.s, la); b.n = Math.max(b.n, la); b.w = Math.min(b.w, lo); b.e = Math.max(b.e, lo);
    }
    boxes.set(line, b);
  }
  return b;
}

/**
 * Roads, railways and rivers ahead as seen, out as far as the ground is drawn: in pieces, each about as
 * far off (for its width), broken where they leave the picture.
 */
export function linesSeen(eye: Eye, lines: GroundLine[], groundFt: (p: At) => number, farNm = groundFarNm(eye.altFt - groundFt(eye))): LineSeen[] {
  const cosLat = Math.cos((eye.lat * Math.PI) / 180);
  const nmTo = (lat: number, lon: number) => Math.hypot((lat - eye.lat) * 60, (lon - eye.lon) * 60 * cosLat);
  const out: LineSeen[] = [];
  for (const line of lines) {
    const reach = line.kind === 'road' ? farNm * ROAD_SHARE : farNm;
    // Its box nowhere near: skipped at once.
    const b = boxOf(line);
    const dLat = Math.max(b.s - eye.lat, 0, eye.lat - b.n) * 60, dLon = Math.max(b.w - eye.lon, 0, eye.lon - b.e) * 60 * cosLat;
    if (Math.hypot(dLat, dLon) > reach) continue;
    const pts = line.points;
    let piece: Deg[] = [], sum = 0, length = 0;
    const flush = () => {
      if (piece.length >= 2) out.push({ kind: line.kind, points: piece, nm: sum / piece.length });
      piece = []; sum = 0; length = 0;
    };
    const add = (lat: number, lon: number, nm: number) => {
      const p = { lat, lon };
      const at = nm <= reach ? seenOnEarth(eye, p, Math.min(groundFt(p), eye.altFt - 3)) : null;
      if (!at || Math.abs(at[0]) > GROUND_HALF_DEG) { flush(); return; }
      piece.push(at); sum += nm;
      if (length >= Math.max(LINE_STEP_NM * 4, nm * LINE_PIECE_SHARE)) { flush(); piece.push(at); sum = nm; }
    };
    // NM gone since the last point drawn: the map's own points closer together than a step are passed over.
    let since = 0;
    for (let i = 0; i < pts.length; i++) {
      const [la1, lo1] = pts[i];
      const nm1 = nmTo(la1, lo1);
      if (i === 0) { add(la1, lo1, nm1); continue; }
      const [la0, lo0] = pts[i - 1];
      const segNm = Math.hypot((la1 - la0) * 60, (lo1 - lo0) * 60 * cosLat);
      const nm0 = nmTo(la0, lo0);
      // Out of reach all along: off the picture, skipped.
      if (Math.min(nm0, nm1) - segNm > reach) { flush(); since = 0; continue; }
      // As many points as the nearer end needs.
      const step = Math.max(LINE_STEP_NM, Math.max(0, Math.min(nm0, nm1) - segNm) * LINE_STEP_SHARE);
      if (segNm < step) {
        since += segNm; length += segNm;
        if (since >= step || i === pts.length - 1 || piece.length === 0) { add(la1, lo1, nm1); since = 0; }
        continue;
      }
      since = 0;
      const steps = Math.ceil(segNm / step);
      for (let k = 1; k <= steps; k++) {
        const la = la0 + ((la1 - la0) * k) / steps, lo = lo0 + ((lo1 - lo0) * k) / steps;
        length += segNm / steps;
        add(la, lo, k === steps ? nm1 : nmTo(la, lo));
      }
    }
    flush();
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
    const top = seenOnEarth(eye, o, o.topFt), base = seenOnEarth(eye, o, o.topFt - o.heightFt);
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
  return { name, nm, relDeg, at: seenOnEarth(eye, p, Math.min(groundFt, eye.altFt)) };
}

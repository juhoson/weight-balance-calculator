/**
 * The runway drawn on the artificial horizon: its outline, centreline, extended centreline and
 * numbers as the pilot would see them from the GPS position and altitude, in degrees (right of the
 * track, above the horizontal) - the same angles the horizon's pitch scale is drawn in. For
 * orientation only: the GPS altitude can be tens of metres off and there is no gyro.
 */
import type { AirportInfo } from '../types/route';
import { type AirportLayout, layoutRunway, runwayEnds } from './airportLayout';
import { endAt } from './arrival';

type At = { lat: number; lon: number };
export type Deg = [number, number];

export interface HorizonRunway {
  /** The end being flown to (landing) or from (takeoff), e.g. "19R". */
  ident: string;
  /** That end's threshold, and the runway's other end. */
  start: At;
  end: At;
  widthM: number;
  elevationFt: number;
  /** False for grass, gravel and the like: no painted markings drawn. Unknown counts as paved. */
  paved?: boolean;
}

export interface RunwayPicture {
  ident: string;
  /** The runway's outline, edges subdivided so they bend like the rest of the picture. */
  outline: Deg[];
  /** The centreline's dashes. */
  dashes: Array<[Deg, Deg]>;
  /** The extended centreline: from the threshold back along the approach. */
  approach: Deg[];
  /** Where the numbers are painted: the near corners and far corners of that box (null once passed). */
  numbers: { nearLeft: Deg; nearRight: Deg; farLeft: Deg; farRight: Deg } | null;
  /** The threshold, where the label goes (null once passed). */
  threshold: Deg | null;
  /** From the aircraft to the threshold, NM. */
  nm: number;
  /**
   * The painted markings as seen (paved runways): the threshold bars, the aiming point and the touchdown
   * zone's bars, each a quadrilateral.
   */
  marks?: Deg[][];
}

/**
 * Where the painted markings are, m from the threshold and right of the centreline (ICAO Annex 14, a
 * little simplified): the threshold bars from 6 m, 30 m long; the aiming point at 150 to 400 m by the
 * runway's length; the touchdown zone's pairs of bars every 150 m from 150 m (more on longer runways).
 */
export function runwayMarkings(lengthM: number, widthM: number): Array<{ from: number; to: number; left: number; right: number }> {
  const half = widthM / 2;
  const out: Array<{ from: number; to: number; left: number; right: number }> = [];
  // Threshold: bars 1.8 m wide with gaps as wide, in two groups either side of a 2-bar-wide middle.
  const bars = widthM >= 45 ? 12 : widthM >= 30 ? 8 : widthM >= 23 ? 6 : 4;
  const w = 1.8, gap = (half - 1.5 - (bars / 2) * w) / (bars / 2);
  for (let i = 0; i < bars / 2; i++) {
    const inner = 1.8 + i * (w + Math.max(0.6, gap));
    out.push({ from: 6, to: 36, left: inner, right: inner + w }, { from: 6, to: 36, left: -inner - w, right: -inner });
  }
  const aimLong = lengthM < 1200 ? 30 : 45;
  const aim = touchdownZoneEndM(lengthM) - aimLong, aimWide = Math.max(4, half * 0.25), aimInner = Math.max(3, half * 0.3);
  out.push({ from: aim, to: aim + aimLong, left: aimInner, right: aimInner + aimWide },
    { from: aim, to: aim + aimLong, left: -aimInner - aimWide, right: -aimInner });
  const pairs = lengthM < 900 ? 1 : lengthM < 1200 ? 2 : lengthM < 1500 ? 3 : lengthM < 2400 ? 4 : 6;
  const tdzInner = Math.max(3, half * 0.3), tdzW = 1.8;
  let placed = 0;
  for (let a = 150; placed < pairs && a < lengthM / 2; a += 150) {
    if (Math.abs(a - aim) < 60) continue;
    const bar = (k: number) => [
      { from: a, to: a + 22.5, left: tdzInner + k * 3, right: tdzInner + k * 3 + tdzW },
      { from: a, to: a + 22.5, left: -tdzInner - k * 3 - tdzW, right: -tdzInner - k * 3 }];
    // Fewer bars further in: three, then two, then one each side.
    const n = placed < 2 ? 3 - placed : 1;
    for (let k = 0; k < n; k++) out.push(...bar(k));
    placed++;
  }
  return out;
}

const M_PER_NM = 1852;
const FT_TO_M = 0.3048;
/** Shown within this distance of the threshold. */
export const RUNWAY_SHOWN_NM = 10;
/** Not drawn when a corner is further off the track than this (turned away, or abeam). */
const MAX_OFF_TRACK_DEG = 75;
/** The eye above the runway when on it (GPS altitude at the field's elevation). */
const EYE_ABOVE_GROUND_M = 2;
/** On the runway, it's drawn from at least this far ahead of the eye, m (over the nose). */
const NOSE_M = 6;
/** The extended centreline's length, NM. */
const APPROACH_NM = 3;

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const wrap180 = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

/** Metres east and north of `from` (flat: within a few NM). */
function enu(from: At, p: At): [number, number] {
  return [
    (p.lon - from.lon) * 60 * M_PER_NM * Math.cos(rad(from.lat)),
    (p.lat - from.lat) * 60 * M_PER_NM,
  ];
}

/** The runway's length (m) and true heading from start to end. */
export function runwayAxis(r: Pick<HorizonRunway, 'start' | 'end'>): { lengthM: number; headingDeg: number } {
  const [e, n] = enu(r.start, r.end);
  return { lengthM: Math.hypot(e, n), headingDeg: (deg(Math.atan2(e, n)) + 360) % 360 };
}

/** The other end of a runway `lengthFt` long from `start` on `headingDeg`, when no position is known. */
export function endAlong(start: At, headingDeg: number, lengthFt: number): At {
  const m = lengthFt * FT_TO_M;
  return {
    lat: start.lat + (m * Math.cos(rad(headingDeg))) / (60 * M_PER_NM),
    lon: start.lon + (m * Math.sin(rad(headingDeg))) / (60 * M_PER_NM * Math.cos(rad(start.lat))),
  };
}

/** Surfaces with no painted markings. */
const UNPAVED = /gr[as]|turf|dirt|grav|sand|soil|earth|clay|snow|ice|water|unpaved/i;

/** A runway's usual width when the layout doesn't say: long ones are wider. */
export const defaultWidthM = (lengthFt: number | null | undefined) => ((lengthFt ?? 0) >= 6000 ? 45 : 30);

/**
 * The runway as seen from the aircraft, or null when it is too far, behind or abeam, or the
 * aircraft is on it facing away. `trackDeg` is where the picture's centre points (the track).
 */
export function runwayPicture(
  r: HorizonRunway, eye: { lat: number; lon: number; altFt: number | null; trackDeg: number },
): RunwayPicture | null {
  const ground = r.elevationFt * FT_TO_M;
  const eyeM = Math.max(eye.altFt != null ? eye.altFt * FT_TO_M : ground, ground + EYE_ABOVE_GROUND_M);
  const [tE, tN] = enu(eye, r.start);
  const nm = Math.hypot(tE, tN) / M_PER_NM;
  if (nm > RUNWAY_SHOWN_NM) return null;
  const { lengthM, headingDeg } = runwayAxis(r);
  if (lengthM < 100) return null;
  const ux = Math.sin(rad(headingDeg)), uy = Math.cos(rad(headingDeg)); // along the runway (east, north)
  const vx = uy, vy = -ux; // to its right
  const half = r.widthM / 2;
  /** A point `along` m from the threshold and `across` m right of the centreline, as seen. */
  const seen = (along: number, across: number): Deg | null => {
    const e = tE + ux * along + vx * across, n = tN + uy * along + vy * across;
    const d = Math.hypot(e, n);
    if (d < 1) return null;
    const off = wrap180(deg(Math.atan2(e, n)) - eye.trackDeg);
    if (Math.abs(off) > MAX_OFF_TRACK_DEG) return null;
    return [off, deg(Math.atan2(ground - eyeM, d))];
  };
  // On the runway (taking off, or rolling out): only the part ahead is drawn.
  const eyeAlong = -(tE * ux + tN * uy), eyeAcross = -(tE * vx + tN * vy);
  const onIt = Math.abs(eyeAcross) < half + 60 && eyeAlong > -60;
  // From just ahead of the nose, as the pilot sees it lined up: the runway fills the view's bottom
  // (only as near as keeps its edges in the picture).
  // Looking at an angle to it (crabbed, or turning onto it), further ahead: the near edge must still be in the picture.
  const angled = Math.abs(wrap180(headingDeg - eye.trackDeg));
  const nose = Math.min(onIt && angled > 2 ? 120 : 40,
    Math.max(NOSE_M, (half + Math.abs(eyeAcross)) / Math.tan(rad(Math.max(10, MAX_OFF_TRACK_DEG - 5 - angled)))));
  const from = onIt ? Math.max(0, eyeAlong + nose) : 0;
  if (from >= lengthM - 50) return null;
  const steps = 16;
  const edge = (across: number, from: number, to: number) =>
    Array.from({ length: steps + 1 }, (_, i) => seen(from + ((to - from) * i) / steps, across));
  const outline = [...edge(-half, from, lengthM), ...edge(half, lengthM, from)];
  if (outline.some(p => p === null)) return null;
  const dashes: Array<[Deg, Deg]> = [];
  for (let a = Math.max(120, from); a + 30 <= lengthM - 60; a += 60) {
    const p = seen(a, 0), q = seen(a + 30, 0);
    if (p && q) dashes.push([p, q]);
  }
  const approach = from > 0 ? [] : Array.from({ length: 13 }, (_, i) => seen(-(APPROACH_NM * M_PER_NM * i) / 12, 0))
    .filter((p): p is Deg => p !== null);
  // The numbers 12 m past the threshold bars (ICAO), 9 m long, here a little longer to be read.
  const [nearLeft, nearRight, farLeft, farRight] = from > 48 ? [null, null, null, null]
    : [seen(48, -half * 0.6), seen(48, half * 0.6), seen(100, -half * 0.6), seen(100, half * 0.6)];
  const numbers = nearLeft && nearRight && farLeft && farRight ? { nearLeft, nearRight, farLeft, farRight } : null;
  const marks = r.paved === false ? [] : runwayMarkings(lengthM, r.widthM)
    .filter(m => m.from >= from)
    .map(m => [seen(m.from, m.left), seen(m.from, m.right), seen(m.to, m.right), seen(m.to, m.left)])
    .filter((q): q is Deg[] => q.every(p => p !== null));
  return { ident: r.ident, outline: outline as Deg[], dashes, approach, numbers, threshold: from > 0 ? null : seen(0, 0), nm, marks };
}

/**
 * A field's runway for the horizon, from what is known of it: `threshold` is where the takeoff or
 * landing starts (already from the layout or the runway data); the far end from the field's layout
 * when it has the runway, else the runway data's other end, else the runway's length along its heading.
 */
export function horizonRunwayOf(field: AirportInfo, end: { runway: string; headingDeg: number; lengthFt: number | null },
  threshold: At, layout?: AirportLayout | null): HorizonRunway {
  const way = layoutRunway(layout, end.runway);
  const data = (field.runways ?? []).find(r => r.le === end.runway || r.he === end.runway);
  const other = data ? (data.le === end.runway ? data.he : data.le) : null;
  // The map's other end (its own name for it: the map may number the runway one off the data).
  const mappedFar = way && other ? runwayEnds(way.f, 0).find(e => e.label.toUpperCase() !== way.name) : null;
  const far = mappedFar ? { lat: mappedFar.at[0], lon: mappedFar.at[1] }
    : (data && other ? endAt(data, other) : null) ?? endAlong(threshold, end.headingDeg, end.lengthFt ?? data?.lengthFt ?? 2600);
  return {
    ident: end.runway, start: threshold, end: far,
    paved: (() => { const surface = way?.f.surface || data?.surface; return !surface || !UNPAVED.test(surface); })(),
    widthM: way?.f.widthM && way.f.widthM > 5 ? way.f.widthM : defaultWidthM(end.lengthFt ?? data?.lengthFt),
    elevationFt: field.elevationFt ?? 0,
  };
}

/**
 * Any point at an altitude as seen from the aircraft, in the picture's degrees (right of the track,
 * above the horizontal); null when nearer than ~50 m or further off the track than the picture shows.
 */
export function seenFrom(eye: { lat: number; lon: number; altFt: number; trackDeg: number }, p: At, ft: number): Deg | null {
  const [e, n] = enu(eye, p);
  const d = Math.hypot(e, n);
  if (d < 50) return null;
  const off = wrap180(deg(Math.atan2(e, n)) - eye.trackDeg);
  if (Math.abs(off) > MAX_OFF_TRACK_DEG) return null;
  return [off, deg(Math.atan2((ft - eye.altFt) * FT_TO_M, d))];
}

/** The wind on the runway, as seen: arrows across the touchdown zone the way it blows, and its words. */
export interface WindSeen {
  /** Each arrow from its tail to its head. */
  arrows: Array<[Deg, Deg]>;
  /** "330°/12" or "330°/12G22". */
  label: string;
  /** Where the words go: by the nearest arrow's tail. */
  at: Deg;
}

/** Shown from this much wind, kt (less is as good as calm). */
export const WIND_SHOWN_KT = 3;

/**
 * The METAR wind drawn on the runway: two arrows on the ground over the touchdown zone (150 and 350 m
 * in, or a third and two thirds of a short runway), pointing the way the wind blows, longer the
 * stronger (6 m a knot, 50 to 150 m). Null when calm, variable, or the runway is out of sight.
 */
export function windOnRunway(r: HorizonRunway, eye: { lat: number; lon: number; altFt: number | null; trackDeg: number },
  wind: { fromTrue: number | null; kt: number | null; gustKt?: number | null }): WindSeen | null {
  if (wind.fromTrue == null || wind.kt == null || wind.kt < WIND_SHOWN_KT || eye.altFt == null) return null;
  const { lengthM, headingDeg } = runwayAxis(r);
  if (lengthM < 100) return null;
  const to = (wind.fromTrue + 180) % 360;
  const halfFt = (Math.min(150, Math.max(50, wind.kt * 6)) / 2) / FT_TO_M;
  const at = { ...eye, altFt: eye.altFt };
  const arrows: Array<[Deg, Deg]> = [];
  for (const m of lengthM >= 600 ? [150, 350] : [lengthM / 3, (2 * lengthM) / 3]) {
    const mid = endAlong(r.start, headingDeg, m / FT_TO_M);
    const tail = seenFrom(at, endAlong(mid, to + 180, halfFt), r.elevationFt);
    const head = seenFrom(at, endAlong(mid, to, halfFt), r.elevationFt);
    if (tail && head) arrows.push([tail, head]);
  }
  if (arrows.length === 0) return null;
  const pad = (d: number) => String(Math.round(d) % 360 || 360).padStart(3, '0');
  return {
    arrows,
    label: `${pad(wind.fromTrue)}°/${Math.round(wind.kt)}${wind.gustKt ? `G${Math.round(wind.gustKt)}` : ''}`,
    at: arrows[0][0],
  };
}

/** Where a point is from a runway's threshold: m along it (towards its far end) and m right of its centreline. */
export function alongRunway(r: Pick<HorizonRunway, 'start' | 'end'>, p: At): { alongM: number; acrossM: number } {
  const { headingDeg } = runwayAxis(r);
  const [e, n] = enu(r.start, p);
  const ux = Math.sin(rad(headingDeg)), uy = Math.cos(rad(headingDeg));
  return { alongM: e * ux + n * uy, acrossM: e * uy - n * ux };
}

/** Where the touchdown zone's aiming point markings end, m from the threshold (see runwayMarkings). */
export function touchdownZoneEndM(lengthM: number): number {
  return lengthM < 800 ? 180 : lengthM < 1200 ? 280 : lengthM < 2400 ? 345 : 445;
}

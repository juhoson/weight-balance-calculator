/**
 * Where to put the aircraft down when no airfield is in the glide: the longest open stretches
 * (fields; a frozen lake in its season; open water near the shore as the last resort) that the
 * glide reaches with height to spare, landed into the wind. From OpenStreetMap's land use only
 * (lib/landcover): it knows nothing of crops, ditches, fences, power lines or how hard the ice is,
 * so each one is a suggestion to look at, not a place to fly to blind.
 */
import { Cover, type CoverAt } from './landcover';
import { glideReachNm, type GlideInput, lossPerNm, terrainAt } from './glide';
import { bearingDistance, pointAhead } from './navigation';

type At = { lat: number; lon: number };

const M_PER_NM = 1852;
/** A field needs this long a stretch (a light aeroplane's landing, with room to spare), m. */
export const MIN_FIELD_M = 450;
/** The ice this long, landed in the middle, away from the shore where it is weakest, m. */
export const MIN_ICE_M = 600;
/** The run is looked for this far each way from a point, m, in steps of this. */
const MAX_HALF_M = 1200, STEP_M = 40;
/** As wide as this, m: the stretch is checked this far either side of its centre line too. */
const HALF_WIDTH_M = 30;
/** Arriving at least this high over it, to set up a short final into the wind, ft. */
export const SPOT_MARGIN_FT = 500;
/** More tailwind than this rules a direction out, kt. */
const MAX_TAIL_KT = 3;
/** Suggestions at least this far apart, m. */
const APART_M = 1000;
/** Points tried over the reachable area: at most about this many. */
const MAX_SAMPLES = 6000;

export type SpotKind = 'runway' | 'field' | 'ice' | 'water';

export interface LandingSpot {
  kind: SpotKind;
  /** Where the run starts, where it ends (landed from start to end) and its middle. */
  start: At;
  end: At;
  at: At;
  /** The direction to land, true degrees, and the run's length, m. */
  headingDeg: number;
  lengthM: number;
  /** From the aircraft to the middle: NM and true bearing. */
  nm: number;
  bearingDeg: number;
  /** Height left over it on arrival, ft above it. */
  arrivalAglFt: number;
  /** Wind along the landing (head positive) and across it, kt; null without a wind. */
  headwindKt: number | null;
  crosswindKt: number | null;
  score: number;
}

/**
 * Whether lakes are likely frozen hard enough to be thought of: the winter and early spring of
 * middle and northern Scandinavia (and Finland), later the further north. Only likely: the ice
 * itself has to be looked at (open water, cracks, slush, pressure ridges, inlets and outlets).
 */
export function iceSeason(lat: number, date: Date): boolean {
  const m = date.getMonth() + 1, d = date.getDate();
  const md = m * 100 + d;
  if (lat >= 64) return md >= 1201 || md <= 430;
  if (lat >= 61) return md >= 1215 || md <= 415;
  if (lat >= 58.5) return md >= 101 && md <= 331;
  return false;
}

/** The wind's direction from, degrees, and its speed, kt (lib/openMeteo's Wind is the air's motion). */
function windFrom(w: GlideInput['wind']): { fromDeg: number; kt: number } | null {
  if (!w) return null;
  const kt = Math.hypot(w.u, w.v);
  if (kt < 0.5) return null;
  return { fromDeg: (((Math.atan2(-w.u, -w.v) * 180) / Math.PI) + 360) % 360, kt };
}

const surfaceOf = (c: Cover | null, ice: boolean): SpotKind | null => {
  if (c === Cover.RUNWAY) return 'runway';
  if (c === Cover.FIELD) return 'field';
  if (c === Cover.LAKE) return ice ? 'ice' : 'water';
  if (c === Cover.SEA) return 'water';
  return null;
};

/** Cells the same kind of surface along this line? A runway counts as field and the other way round. */
const sameSurface = (a: SpotKind, b: SpotKind | null) =>
  a === b || ((a === 'field' || a === 'runway') && (b === 'field' || b === 'runway'));

/** How far the surface goes from a point along a direction, m (up to MAX_HALF_M). */
function runFrom(cover: CoverAt, p: At, deg: number, kind: SpotKind, ice: boolean): number {
  // Ice: in longer steps (a lake is large, and the stretch needed longer).
  const step = kind === 'ice' ? 2 * STEP_M : STEP_M;
  for (let m = step; m <= MAX_HALF_M; m += step) {
    if (!sameSurface(kind, surfaceOf(cover(pointAhead(p, deg, m / M_PER_NM)), ice))) return m - step;
  }
  return MAX_HALF_M;
}

/** The stretch through a point along a direction, as wide as 2 × HALF_WIDTH_M: its start and end, m back and on. */
function stretch(cover: CoverAt, p: At, deg: number, kind: SpotKind, ice: boolean): { back: number; on: number } {
  let back = runFrom(cover, p, deg + 180, kind, ice), on = runFrom(cover, p, deg, kind, ice);
  if (back + on < MIN_FIELD_M) return { back, on };
  for (const side of [-90, 90]) {
    const q = pointAhead(p, deg + side, HALF_WIDTH_M / M_PER_NM);
    if (!sameSurface(kind, surfaceOf(cover(q), ice))) return { back: 0, on: 0 };
    back = Math.min(back, runFrom(cover, q, deg + 180, kind, ice));
    on = Math.min(on, runFrom(cover, q, deg, kind, ice));
  }
  return { back, on };
}

const KIND_SCORE: Record<SpotKind, number> = { runway: 3, field: 2, ice: 1.5, water: 0.3 };

/**
 * The best places to land within the glide: up to `count`, best first, at least APART_M apart.
 * Fields (and any runway the map has) first, then a frozen lake in the ice season; open water
 * (near the shore) only when there is nothing else.
 */
export function landingSpots(g: GlideInput, cover: CoverAt, date: Date, count = 3): LandingSpot[] {
  const ice = iceSeason(g.at.lat, date);
  const reach: number[] = Array.from({ length: 36 }, (_, i) => glideReachNm(g, i * 10));
  const maxNm = Math.max(0, ...reach);
  if (maxNm < 0.1) return [];
  const reachAt = (deg: number) => {
    const f = (((deg % 360) + 360) % 360) / 10, i = Math.floor(f) % 36, j = (i + 1) % 36;
    return Math.min(reach[i], reach[j]);
  };
  const wind = windFrom(g.wind);
  const headings = wind && wind.kt >= 5
    ? [0, -20, 20, -40, 40, -60, 60].map(d => (wind.fromDeg + d + 360) % 360)
    : Array.from({ length: 12 }, (_, i) => i * 30);
  const spacingNm = Math.max(0.1, Math.sqrt((Math.PI * maxNm * maxNm) / MAX_SAMPLES));
  const k = Math.cos((g.at.lat * Math.PI) / 180);
  const found: LandingSpot[] = [];
  for (let dy = -maxNm; dy <= maxNm; dy += spacingNm) {
    for (let dx = -maxNm; dx <= maxNm; dx += spacingNm) {
      const nm = Math.hypot(dx, dy);
      if (nm > maxNm) continue;
      const p = { lat: g.at.lat + dy / 60, lon: g.at.lon + dx / (60 * k) };
      const kind = surfaceOf(cover(p), ice);
      if (!kind) continue;
      const deg = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
      if (nm > reachAt(deg)) continue;
      const loss = lossPerNm(g, deg);
      const ground = terrainAt(g.terrain, p) ?? g.groundFt;
      const arrivalAglFt = g.altFt - nm * loss - ground;
      if (arrivalAglFt < SPOT_MARGIN_FT) continue;
      let best: LandingSpot | null = null;
      for (const h of headings) {
        const head = wind ? wind.kt * Math.cos(((h - wind.fromDeg) * Math.PI) / 180) : null;
        if (head != null && head < -MAX_TAIL_KT) continue;
        const { back, on } = kind === 'water' ? { back: MIN_FIELD_M / 2, on: MIN_FIELD_M / 2 } : stretch(cover, p, h, kind, ice);
        const lengthM = back + on;
        const need = kind === 'ice' ? MIN_ICE_M : MIN_FIELD_M;
        if (lengthM < need) continue;
        const cross = wind ? Math.abs(wind.kt * Math.sin(((h - wind.fromDeg) * Math.PI) / 180)) : null;
        const score = KIND_SCORE[kind]
          + Math.min(1, (lengthM - need) / 450)
          + 0.7 * Math.min(1, arrivalAglFt / 1500)
          + (head != null ? 0.3 * Math.max(0, head) / Math.max(5, wind!.kt) - 0.02 * (cross ?? 0) : 0);
        const longest = lengthM >= 2 * MAX_HALF_M - 1;
        if (!best || score > best.score) {
          const start = pointAhead(p, h + 180, back / M_PER_NM), end = pointAhead(p, h, on / M_PER_NM);
          const mid = pointAhead(start, h, lengthM / 2 / M_PER_NM);
          const to = bearingDistance(g.at, mid);
          best = {
            kind, start, end, at: mid, headingDeg: h, lengthM, nm: to.nm, bearingDeg: to.deg,
            arrivalAglFt, headwindKt: head, crosswindKt: cross, score,
          };
        }
        // Straight into the wind (tried first) and as long as it is looked for: nothing beats it.
        if (longest && (!wind || wind.kt < 5 || h === headings[0])) break;
      }
      if (best) found.push(best);
    }
  }
  found.sort((a, b) => b.score - a.score);
  const picked: LandingSpot[] = [];
  const hasLand = found.some(s => s.kind !== 'water');
  for (const s of found) {
    if (picked.length >= count) break;
    // Water: one, near the shore, and only with nothing else.
    if (s.kind === 'water' && (hasLand || picked.length > 0 || !nearShore(cover, s.at))) continue;
    if (picked.some(o => bearingDistance(o.at, s.at).nm * M_PER_NM < APART_M)) continue;
    picked.push(s);
  }
  return picked;
}

/** Water within 300 m of land: a ditching there is a short swim (and rescue) from the shore. */
function nearShore(cover: CoverAt, p: At): boolean {
  for (let deg = 0; deg < 360; deg += 30) {
    for (const m of [100, 200, 300]) {
      const c = cover(pointAhead(p, deg, m / M_PER_NM));
      if (c != null && c !== Cover.LAKE && c !== Cover.SEA) return true;
    }
  }
  return false;
}

/** "Field", "Frozen lake", "Water (ditching)", "Runway". */
export const spotName = (k: SpotKind) => ({ runway: 'Runway or strip', field: 'Field', ice: 'Frozen lake', water: 'Water (ditching)' })[k];

/** Over water, low and coming down: the ditching checklist is shown. */
export const DITCHING_AGL_FT = 300;

/**
 * A ditching: memory items common to light aeroplanes, without type-specific numbers (the POH
 * comes first). Based on the usual guidance (e.g. the FAA's Airplane Flying Handbook).
 */
export const DITCHING_CHECKLIST: Array<{ item: string; action: string }> = [
  { item: 'Call', action: 'MAYDAY on the frequency in use or 121.5 · squawk 7700' },
  { item: 'Life jackets', action: 'ON, not inflated inside' },
  { item: 'Harnesses', action: 'TIGHT · loose items stowed' },
  { item: 'Retractable gear', action: 'UP' },
  { item: 'Doors', action: 'UNLATCHED before touchdown' },
  { item: 'Flaps', action: 'AS FOR LANDING (POH)' },
  { item: 'Direction', action: 'INTO WIND; along the swell if there is one' },
  { item: 'Touchdown', action: 'HOLD OFF: tail low, slowest safe speed - keep it flying as long as possible' },
  { item: 'Brace', action: 'face protected (fixed gear may flip the aircraft over)' },
  { item: 'Evacuate', action: 'AT ONCE; inflate life jackets outside' },
];

/** On a frozen lake, in the ice season, instead. */
export const ICE_NOTES = [
  'Land along the longest clear stretch, away from the shore, inlets, outlets, reeds and pressure ridges, where ice is thinnest.',
  'Look for dark patches, open water and slush: spring ice can be weak even when it looks white.',
  'After stopping, get out and away from the aircraft.',
];

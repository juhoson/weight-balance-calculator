import { altitudeAlongPoints } from './airspace';
import type { PathPoint } from './enroute';
import { LOW_AGL_FT, type TerrainGrid } from './glide';
import type { TerrainPoint } from './terrainProfile';

/**
 * The height above ground along the planned path and in flight. The ground is an elevation model
 * sampled at points: a peak between two samples, or beside the route, isn't in it.
 */

type At = { lat: number; lon: number };

/** Lower than this is a caution, and lower than LOW_AGL_FT (500 ft) a warning. */
export const CAUTION_AGL_FT = 1000;
export { LOW_AGL_FT };
/** This close to the departure and arrival, low is expected: only ground at or above the path counts. */
const FIELD_NM = 3;
/** Right at the field, the path and the model's ground are the same height. */
const AT_FIELD_NM = 1;

export interface HeightPoint { nm: number; groundFt: number; pathFt: number; aglFt: number }

export interface LowStretch {
  fromNm: number;
  toNm: number;
  /** Where it's lowest. */
  lowest: HeightPoint;
  /** Under 500 ft (or into the ground), not just under 1,000. */
  warn: boolean;
}

/** The height over each ground sample; the samples stretched to the route's length, as on the profile. */
export function heightsAlong(terrain: TerrainPoint[], path: PathPoint[], totalNm: number): HeightPoint[] {
  const end = terrain.length > 1 ? terrain[terrain.length - 1].nm : 0;
  if (!(end > 0) || !(totalNm > 0) || path.length === 0) return [];
  const altitudeAt = altitudeAlongPoints(path);
  return terrain.map(t => {
    const nm = (t.nm / end) * totalNm;
    const pathFt = altitudeAt(nm);
    return { nm, groundFt: t.ft, pathFt, aglFt: pathFt - t.ft };
  });
}

const fromEnd = (p: HeightPoint, totalNm: number) => Math.min(p.nm, totalNm - p.nm);
/** Away from the departure and arrival (a quarter of a short route at most). */
export const enroute = (p: HeightPoint, totalNm: number) => fromEnd(p, totalNm) > Math.min(FIELD_NM, totalNm / 4);

/** The lowest the flight gets over the ground away from its airfields; null when that isn't known. */
export function lowestHeight(heights: HeightPoint[], totalNm: number): HeightPoint | null {
  return heights.filter(p => enroute(p, totalNm)).reduce<HeightPoint | null>((low, p) => (!low || p.aglFt < low.aglFt ? p : low), null);
}

/** Where the path is too low over the ground, in route order. */
export function lowStretches(heights: HeightPoint[], totalNm: number): LowStretch[] {
  const out: LowStretch[] = [];
  let open: LowStretch | null = null;
  for (const p of heights) {
    const low = enroute(p, totalNm) ? p.aglFt < CAUTION_AGL_FT : p.aglFt <= 0 && fromEnd(p, totalNm) >= Math.min(AT_FIELD_NM, totalNm / 4);
    const warn = p.aglFt < LOW_AGL_FT;
    if (!low || (open && open.warn !== warn)) open = null;
    if (!low) continue;
    if (!open) {
      open = { fromNm: p.nm, toNm: p.nm, lowest: p, warn };
      out.push(open);
    }
    open.toNm = p.nm;
    if (p.aglFt < open.lowest.aglFt) open.lowest = p;
  }
  return out;
}

/** Samples further apart than this miss too much to give a height from. */
const MAX_SPACING_NM = 1.5;
/** This close to the route, the ground under it is the ground here. */
const ON_ROUTE_NM = 0.25;

/**
 * The ground under the aircraft, taken high: on the route the highest sample around it, elsewhere
 * the highest corner of the grid's square. Null where the samples are too far apart to tell.
 */
export function groundUnder(at: At, onRoute: { alongNm: number; offNm: number } | null, profile: TerrainPoint[] | null,
  grid: TerrainGrid | null): number | null {
  if (onRoute && profile && profile.length > 1 && onRoute.offNm <= ON_ROUTE_NM) {
    const i = profile.findIndex(t => t.nm >= onRoute.alongNm);
    const b = i < 0 ? profile.length - 1 : Math.max(1, i);
    if (profile[b].nm - profile[b - 1].nm <= MAX_SPACING_NM) {
      return Math.max(...profile.slice(Math.max(0, b - 2), b + 2).map(t => t.ft));
    }
  }
  if (!grid || grid.dLat * 60 > MAX_SPACING_NM) return null;
  const r = Math.floor((at.lat - grid.south) / grid.dLat), c = Math.floor((at.lon - grid.west) / grid.dLon);
  if (r < 0 || c < 0 || r + 1 >= grid.rows || c + 1 >= grid.cols) return null;
  const corners = [[r, c], [r, c + 1], [r + 1, c], [r + 1, c + 1]].map(([y, x]) => grid.ft[y * grid.cols + x]);
  return corners.every(Number.isFinite) ? Math.max(...corners) : null;
}

/**
 * The ground under the aircraft as best known, for the height readout (warnings use groundUnder, taken
 * high): on the route between the two samples either side, elsewhere blended from the grid square's
 * corners by where in it the aircraft is. Near a field among hills or forest, the highest sample can be
 * a hill half a mile off (ESSX: about 100 ft for a runway at 20 ft), and the height read that much low.
 */
export function groundEstimate(at: At, onRoute: { alongNm: number; offNm: number } | null, profile: TerrainPoint[] | null,
  grid: TerrainGrid | null): number | null {
  if (onRoute && profile && profile.length > 1 && onRoute.offNm <= ON_ROUTE_NM) {
    const i = profile.findIndex(t => t.nm >= onRoute.alongNm);
    const b = i < 0 ? profile.length - 1 : Math.max(1, i);
    const p = profile[b - 1], q = profile[b];
    if (q.nm - p.nm <= MAX_SPACING_NM) {
      const t = q.nm > p.nm ? Math.min(1, Math.max(0, (onRoute.alongNm - p.nm) / (q.nm - p.nm))) : 0;
      return p.ft + (q.ft - p.ft) * t;
    }
  }
  if (!grid || grid.dLat * 60 > MAX_SPACING_NM) return null;
  const y = (at.lat - grid.south) / grid.dLat, x = (at.lon - grid.west) / grid.dLon;
  const r = Math.floor(y), c = Math.floor(x);
  if (r < 0 || c < 0 || r + 1 >= grid.rows || c + 1 >= grid.cols) return null;
  const v = (yy: number, xx: number) => grid.ft[yy * grid.cols + xx];
  const corners = [v(r, c), v(r, c + 1), v(r + 1, c), v(r + 1, c + 1)];
  if (!corners.every(Number.isFinite)) return null;
  const fy = y - r, fx = x - c;
  return (corners[0] * (1 - fx) + corners[1] * fx) * (1 - fy) + (corners[2] * (1 - fx) + corners[3] * fx) * fy;
}

/**
 * Direct-to in navigation mode: a point to fly straight to (an airport, a visual reporting point, an
 * IFR fix, a navaid or one of the route's own waypoints), searched by name or code; the route then
 * goes on from it. Not the EMERGENCY's or Divert's direct-to, which leave the route.
 */
import type { AirportInfo } from '../types/route';
import { activeLeg } from './navigation';
import { distanceNm } from './openMeteo';

type At = { lat: number; lon: number };

export type DtoKind = 'route' | 'airport' | 'vrp' | 'fix' | 'navaid';

export interface DtoPoint {
  kind: DtoKind;
  /** What it's called on the screen: the ICAO code, the VRP's or fix's name, the navaid's ident. */
  code: string;
  /** More about it: the airport's name, the navaid's name and frequency. */
  name: string;
  lat: number;
  lon: number;
  /** An airport's elevation, for the horizon. */
  elevationFt?: number | null;
  /** A route waypoint's index in the route as flown. */
  index?: number;
}

export const DTO_KIND_NAME: Record<DtoKind, string> = {
  route: 'Route', airport: 'Airport', vrp: 'VRP', fix: 'IFR fix', navaid: 'Navaid',
};

/** Shown at most. */
const MAX_RESULTS = 25;
/** Further than this, a point is found only by the start of its code or of a word in its name. */
const FAR_NM = 250;

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

/**
 * The points that match what was typed (the start of a code or of a word in a name first, then anywhere
 * in them), the nearest first within each; the same place found twice (an airport on the route as well)
 * once, the route's own first. With nothing typed: the route's waypoints still ahead, in order.
 */
export function searchDto(query: string, points: DtoPoint[], here: At | null, routeAhead: DtoPoint[] = []): DtoPoint[] {
  const q = norm(query.trim());
  if (!q) return routeAhead.slice(0, MAX_RESULTS);
  const rank = (p: DtoPoint): number | null => {
    const code = norm(p.code), name = norm(p.name);
    if (code === q) return 0;
    if (code.startsWith(q)) return 1;
    if (name.split(/[\s,/()-]+/).some(w => w.startsWith(q))) return 2;
    if (code.includes(q) || name.includes(q)) return 3;
    return null;
  };
  const dist = (p: DtoPoint) => (here ? distanceNm(here.lat, here.lon, p.lat, p.lon) : 0);
  const seen = new Set<string>();
  return [...routeAhead, ...points]
    .map(p => ({ p, r: rank(p) }))
    .filter((x): x is { p: DtoPoint; r: number } => x.r != null)
    // Only matched somewhere in its name: not when it's far off (Charleroi for "arl").
    .filter(({ p, r }) => r < 3 || dist(p) <= FAR_NM)
    .filter(({ p }) => {
      const key = `${norm(p.code)}@${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;
      return !seen.has(key) && !!seen.add(key);
    })
    .sort((a, b) => a.r - b.r || (a.p.kind === 'route' ? -1 : 0) - (b.p.kind === 'route' ? -1 : 0) || dist(a.p) - dist(b.p))
    .slice(0, MAX_RESULTS)
    .map(x => x.p);
}

const asWaypoint = (p: DtoPoint): AirportInfo => ({
  code: p.code, name: p.name || p.code, type: p.kind === 'airport' ? 'small' : 'point', lat: p.lat, lon: p.lon,
  elevationFt: p.elevationFt ?? null, country: '', municipality: '', runways: [],
});

/**
 * The route flown direct: from where the aircraft was when chosen, straight to the point, then on.
 * One of the route's own waypoints: on from it, the ones before it left out. Another point: back to
 * the route at the end of the leg it is beside (of the legs still ahead), so a point ahead skips the
 * waypoints before it and one off to the side comes back to the waypoint that was next. `next` is the
 * index of the waypoint that was next (the route's end when past it).
 */
/** A direct-to point this close to the final's line, NM, is on it: from there, straight on to the threshold. */
const ON_FINAL_NM = 0.3;

export function directRoute<W extends At>(
  route: W[], labels: string[], from: At, point: DtoPoint, next: number,
): { route: Array<W | AirportInfo>; labels: string[] } {
  const start = { ...asWaypoint({ kind: 'fix', code: 'D→', name: 'D→', lat: from.lat, lon: from.lon }) };
  if (point.kind === 'route' && point.index != null && point.index < route.length) {
    return { route: [start, ...route.slice(point.index)], labels: ['D→', ...labels.slice(point.index)] };
  }
  const to = asWaypoint(point);
  if (route.length === 0) return { route: [start, to], labels: ['D→', point.code] };
  const n = Math.max(1, Math.min(next, route.length - 1));
  const ahead = [from, ...route.slice(n)];
  const beside = activeLeg(ahead, point);
  // The end of the leg it's beside: ahead[i + 1], route[n + i]. Not when it's the route's end itself.
  let rejoin = beside ? n + beside.index : n;
  const end = route[route.length - 1];
  if (distanceNm(point.lat, point.lon, end.lat, end.lon) < 0.5) return { route: [start, ...route.slice(-1)], labels: ['D→', ...labels.slice(-1)] };
  rejoin = Math.min(rejoin, route.length - 1);
  // Beside the final (a point near the field): on to where the final starts, not straight to the threshold,
  // unless the point is on the final itself.
  const f = route.length - 2;
  if (rejoin > f && f >= 0 && /\bfinal\b/i.test(labels[f] ?? '')) {
    const onFinal = activeLeg([route[f], end], point);
    if (!onFinal || onFinal.offNm > ON_FINAL_NM) rejoin = f;
  }
  return { route: [start, to, ...route.slice(rejoin)], labels: ['D→', point.code, ...labels.slice(rejoin)] };
}

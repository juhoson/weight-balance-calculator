/**
 * A route in a link: https://www.flightplanningtool.com/plan/?r=ESOW-5930N01700E-ESSB&ft=4500, with any
 * altitude changes (ch=fromNm,toNm,ft,note) and a name (n=). Anyone can make one and open one: nothing is
 * saved, so no account is needed, and it opens offline once the app is there.
 */
import type { AltitudeChange } from '../types/route';
import { isNative, WEB_APP_URL } from './native';
import { parsePosition } from './routePoint';
import type { PlannedRoute, RouteAltitudes } from './route';
import { GROUP_PARAM } from './groupFlight';

export const ROUTE_PARAM = 'r';
const CRUISE_PARAM = 'ft', CHANGE_PARAM = 'ch', NAME_PARAM = 'n';

/** Departure, waypoints and arrival: as the backend accepts for a saved route. */
const MIN_POINTS = 2, MAX_POINTS = 20;
const MIN_FT = 500, MAX_FT = 18000, MAX_CHANGES = 10, MAX_NAME = 100, MAX_NOTE = 100;

/** An airport code (ESOW, a 3-letter or local one) or a position (5930N01700E). */
const isCode = (c: string) => /^[A-Z0-9]{3,4}$/.test(c) || parsePosition(c) !== null;

const round1 = (n: number) => Math.round(n * 10) / 10;

export interface LinkedRoute {
  route: PlannedRoute;
  altitudes: RouteAltitudes;
  name: string | null;
}

/** The link for a route, pointing at the web app (the apps open it too). */
export function routeLink(route: PlannedRoute, altitudes?: RouteAltitudes | null, name?: string | null, groupCode?: string | null): string | null {
  const codes = [route.from, ...route.via, route.to].filter(Boolean).map(c => c.trim().toUpperCase());
  if (codes.length < MIN_POINTS || codes.length > MAX_POINTS || !codes.every(isCode)) return null;
  const params = new URLSearchParams();
  params.set(ROUTE_PARAM, codes.join('-'));
  if (altitudes?.cruiseAltitudeFt != null) {
    params.set(CRUISE_PARAM, String(Math.round(altitudes.cruiseAltitudeFt)));
    altitudes.altitudeChanges.slice(0, MAX_CHANGES).forEach(c => {
      const note = (c.note ?? '').trim().slice(0, MAX_NOTE);
      params.append(CHANGE_PARAM, [round1(c.fromNm), round1(c.toNm), Math.round(c.ft), ...(note ? [note] : [])].join(','));
    });
  }
  if (name?.trim()) params.set(NAME_PARAM, name.trim().slice(0, MAX_NAME));
  // A group flight to join with it (see groupFlight).
  if (groupCode) params.set(GROUP_PARAM, groupCode);
  const page = isNative() ? WEB_APP_URL : `${window.location.origin}${window.location.pathname}`;
  return `${page}?${params.toString()}`;
}

/** The route in a link's query (or the whole link), or null when it has none or it isn't one. */
export function parseRouteLink(search: string): LinkedRoute | null {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search.includes('?') ? search.slice(search.indexOf('?') + 1).split('#')[0] : search);
  } catch {
    return null;
  }
  const raw = params.get(ROUTE_PARAM);
  if (!raw) return null;
  const codes = raw.split('-').map(c => c.trim().toUpperCase()).filter(Boolean);
  if (codes.length < MIN_POINTS || codes.length > MAX_POINTS || !codes.every(isCode)) return null;
  const route: PlannedRoute = { from: codes[0], to: codes[codes.length - 1], via: codes.slice(1, -1), auto: false };

  const ft = Number(params.get(CRUISE_PARAM));
  const cruise = params.has(CRUISE_PARAM) && Number.isFinite(ft) && ft >= MIN_FT && ft <= MAX_FT ? Math.round(ft) : null;
  const changes: AltitudeChange[] = cruise === null ? [] : params.getAll(CHANGE_PARAM).slice(0, MAX_CHANGES).flatMap(text => {
    const [from, to, alt, ...note] = text.split(',');
    const c = { fromNm: Number(from), toNm: Number(to), ft: Number(alt) };
    if (![c.fromNm, c.toNm, c.ft].every(Number.isFinite) || c.fromNm < 0 || c.toNm <= c.fromNm || c.toNm > 5000
      || c.ft < MIN_FT || c.ft > MAX_FT) return [];
    const n = note.join(',').trim().slice(0, MAX_NOTE);
    return [{ ...c, ft: Math.round(c.ft), ...(n ? { note: n } : {}) }];
  });
  const name = params.get(NAME_PARAM)?.trim().slice(0, MAX_NAME) || null;
  return { route, altitudes: { cruiseAltitudeFt: cruise, altitudeChanges: changes }, name };
}

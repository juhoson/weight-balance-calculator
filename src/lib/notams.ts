/**
 * NOTAMs for a flight, from LFV's Swedish VFR bulletin (the backend parses it): the route's
 * aerodromes', the en-route ones near the route, and temporary restricted, danger and prohibited
 * areas as airspace, so the airspace check and navigation mode's warnings count them.
 */
import React from 'react';
import { fetchNotams } from '../api/backend';
import type { AirspaceView, Notam, NotamBulletin } from '../types/route';
import { finely, offRoute } from './navigation';
import { distanceNm } from './openMeteo';

type At = { lat: number; lon: number };

const STORE_KEY = 'notams.v1';

/** The bulletin, and a copy kept on the device for flying without a connection. */
export function loadNotams(): Promise<NotamBulletin | null> {
  return Promise.resolve().then(fetchNotams).then(b => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(b)); } catch { /* full */ }
    return b;
  }, () => {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as NotamBulletin | null; } catch { return null; }
  });
}

export function useNotams(enabled: boolean): NotamBulletin | null {
  const [b, setB] = React.useState<NotamBulletin | null>(null);
  React.useEffect(() => {
    if (!enabled) return undefined;
    let live = true;
    loadNotams().then(x => { if (live) setB(x); }, () => undefined);
    return () => { live = false; };
  }, [enabled]);
  return b;
}

/** In force at some time between `from` and `to` (ms). */
export const activeBetween = (n: Notam, from: number, to: number) =>
  Date.parse(n.from) <= to && (n.to == null || Date.parse(n.to) >= from);

/** How close an en-route NOTAM's point (beyond its radius) or area must be to the route to concern it, NM. */
const NEAR_NM = 15;

function nearRoute(route: At[], p: At, radiusNm = 0): boolean {
  if (route.length === 0) return false;
  const off = route.length > 1 ? offRoute(finely(route), p)?.offNm ?? Infinity : distanceNm(route[0].lat, route[0].lon, p.lat, p.lon);
  return off - radiusNm <= NEAR_NM;
}

export interface RouteNotams {
  /** By aerodrome, in route order (only those with NOTAMs). */
  aerodromes: Array<{ code: string; name: string | null; notams: Notam[] }>;
  /** En-route and navigation warnings near the route (or without a place: all of them). */
  enRoute: Notam[];
  /** Temporary areas near the route, in force during the flight. */
  areas: Notam[];
}

/**
 * The NOTAMs that concern a flight along `route` (its aerodromes by code) between `from` and `to`:
 * aerodrome NOTAMs of the route's aerodromes, en-route ones whose place is near the route, and areas.
 */
export function notamsForRoute(b: NotamBulletin, codes: string[], route: At[], from: number, to: number): RouteNotams {
  const active = b.notams.filter(n => activeBetween(n, from, to));
  const aerodromes = Array.from(new Set(codes)).map(code => {
    const list = active.filter(n => n.section === 'AERODROME' && n.location === code && !n.area);
    return { code, name: list[0]?.locationName ?? null, notams: list };
  }).filter(a => a.notams.length > 0);
  const areas = active.filter(n => n.area && n.area.polygon.some(([lon, lat]) => nearRoute(route, { lat, lon })));
  const enRoute = active.filter(n => n.section !== 'AERODROME' && !n.area
    && (!n.position || nearRoute(route, n.position, n.position.radiusNm ?? 0)));
  return { aerodromes, enRoute, areas };
}

/** The temporary areas in force during the flight, as airspace (activated by NOTAM, named with its number). */
export function notamAirspaces(b: NotamBulletin | null, from: number, to: number): AirspaceView[] {
  if (!b) return [];
  return b.notams.filter(n => n.area && activeBetween(n, from, to)).map(n => {
    const a = n.area as NonNullable<Notam['area']>;
    return {
      id: `notam-${n.id}`, name: `${a.name} (NOTAM ${n.id})`, type: a.type, icaoClass: null, activation: 'NOTAM' as const,
      lower: a.lower, upper: a.upper, polygon: a.polygon, frequencies: [],
    };
  });
}

/** "29 Nov 09:00–19:00Z", "from 23 Nov 00:00Z", "until 13 Dec 23:59Z (est)". */
export function notamTimes(n: Notam): string {
  const f = (iso: string) => {
    const d = new Date(iso);
    return `${d.getUTCDate()} ${d.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })} ${d.toISOString().slice(11, 16)}Z`;
  };
  if (!n.to) return `from ${f(n.from)} (permanent)`;
  const from = new Date(n.from), to = new Date(n.to);
  const sameDay = from.toISOString().slice(0, 10) === to.toISOString().slice(0, 10);
  return sameDay ? `${f(n.from)}–${to.toISOString().slice(11, 16)}Z` : `${f(n.from)} – ${f(n.to)}${n.toEstimated ? ' (est)' : ''}`;
}

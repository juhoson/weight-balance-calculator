/**
 * NOTAMs for a flight, from LFV's Swedish VFR bulletin (the backend parses it): the route's
 * aerodromes', the en-route ones near the route, and temporary restricted, danger and prohibited
 * areas as airspace, so the airspace check and navigation mode's warnings count them.
 */
import React from 'react';
import { fetchNotams, fetchRouteNotams } from '../api/backend';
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

/** Airports outside Sweden: LFV's bulletin hasn't them, autorouter (Eurocontrol EAD) has. */
export const abroadCodes = (codes: string[]) => Array.from(new Set(codes.filter(c => /^[A-Z0-9]{4}$/.test(c) && !c.startsWith('ES'))));

/**
 * NOTAMs for the route's airports outside Sweden and their FIRs, kept on the device per route for
 * flying without a connection; null when there are none to ask for or the server has no source.
 */
export function useRouteNotams(codes: string[], route: At[] = []): NotamBulletin | null {
  const airports = abroadCodes(codes).join(',');
  const path = route.map(p => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`).join(';');
  const key = airports ? `${airports}|${path}` : '';
  const [b, setB] = React.useState<NotamBulletin | null>(null);
  React.useEffect(() => {
    setB(null);
    if (!key) return undefined;
    let live = true;
    const store = `notams.route.${key}`;
    const [codesPart, pathPart] = key.split('|');
    const points = pathPart ? pathPart.split(';').map(p => { const [lat, lon] = p.split(',').map(Number); return { lat, lon }; }) : [];
    Promise.resolve().then(() => fetchRouteNotams(codesPart.split(','), points)).then(x => {
      try { localStorage.setItem(store, JSON.stringify(x)); } catch { /* full */ }
      if (live) setB(x);
    }, () => {
      try { const kept = JSON.parse(localStorage.getItem(store) ?? 'null') as NotamBulletin | null; if (live) setB(kept); } catch { /* none */ }
    });
    return () => { live = false; };
  }, [key]);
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
/**
 * Roughly the Swedish FIR (ESAA), which LFV's bulletin covers: a box a little over Sweden, so a route
 * near the border counts. Only for the NOTAMs that give no position, which are about the whole FIR.
 */
const SWEDEN_FIR = { south: 54.8, north: 69.2, west: 10.4, east: 24.5 };

/** The route (its legs sampled, not only its ends) passes through the Swedish FIR. */
export function inSwedishFir(route: At[]): boolean {
  const inside = (lat: number, lon: number) => lat >= SWEDEN_FIR.south && lat <= SWEDEN_FIR.north && lon >= SWEDEN_FIR.west && lon <= SWEDEN_FIR.east;
  if (route.length === 1) return inside(route[0].lat, route[0].lon);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    for (let k = 0; k <= 20; k++) {
      const t = k / 20;
      if (inside(a.lat + (b.lat - a.lat) * t, a.lon + (b.lon - a.lon) * t)) return true;
    }
  }
  return false;
}

export function notamsForRoute(b: NotamBulletin, codes: string[], route: At[], from: number, to: number,
  /** The bulletin is for the route's own FIRs (autorouter's): a NOTAM without a position concerns it. */
  ownFirs = false): RouteNotams {
  const active = b.notams.filter(n => activeBetween(n, from, to));
  const aerodromes = Array.from(new Set(codes)).map(code => {
    const list = active.filter(n => n.section === 'AERODROME' && n.location === code && !n.area);
    return { code, name: list[0]?.locationName ?? null, notams: list };
  }).filter(a => a.notams.length > 0);
  const areas = active.filter(n => n.area && n.area.polygon.some(([lon, lat]) => nearRoute(route, { lat, lon })));
  // Without a position a NOTAM is about the whole FIR: only for a route through Sweden (not JFK to Newark).
  const swedish = ownFirs || inSwedishFir(route);
  const enRoute = active.filter(n => n.section !== 'AERODROME' && !n.area
    && (n.position ? nearRoute(route, n.position, n.position.radiusNm ?? 0) : swedish));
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

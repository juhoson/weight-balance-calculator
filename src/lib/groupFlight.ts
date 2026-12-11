/**
 * Flying together: the group flight this device is in (one at a time), kept until it is left or
 * ends, so navigation mode can send our position and show the others'. See GroupFlightService
 * (backend): only the latest position is kept there, and the group ends after a day.
 */
import React from 'react';
import type { GroupFlight, GroupMember } from '../api/backend';
import { bearingDistance } from './navigation';

const KEY = 'groupFlight.v1';
export const GROUP_PARAM = 'g';
/** Our position is sent this often in flight, ms; the others' come back with it. */
export const GROUP_POLL_MS = 10_000;
/** A member's position older than this is shown as old, with its age. */
export const GROUP_STALE_S = 60;

export interface ActiveGroup {
  code: string;
  name: string | null;
  callSign: string;
  expiresAt: string;
}

type Listener = (g: ActiveGroup | null) => void;
const listeners = new Set<Listener>();

function read(): ActiveGroup | null {
  try {
    const g = JSON.parse(localStorage.getItem(KEY) ?? 'null') as ActiveGroup | null;
    if (!g?.code || Date.parse(g.expiresAt) <= Date.now()) return null;
    return g;
  } catch {
    return null;
  }
}

export const activeGroup = (): ActiveGroup | null => read();

export function setActiveGroup(g: ActiveGroup | null): void {
  try {
    if (g) localStorage.setItem(KEY, JSON.stringify(g));
    else localStorage.removeItem(KEY);
  } catch { /* private mode: for this page only */ }
  listeners.forEach(l => l(g));
}

/** From the server's answer, with the call sign we use in it. */
export const toActive = (g: GroupFlight, callSign: string): ActiveGroup => ({ code: g.code, name: g.name, callSign, expiresAt: g.expiresAt });

/** The group flight this device is in, kept up to date. */
export function useActiveGroup(): ActiveGroup | null {
  const [g, setG] = React.useState<ActiveGroup | null>(read);
  React.useEffect(() => {
    listeners.add(setG);
    // Ended while the app was closed.
    setG(read());
    return () => { listeners.delete(setG); };
  }, []);
  return g;
}

/** The last call sign used, offered next time. */
const CALL_SIGN_KEY = 'groupFlight.callSign';
export const lastCallSign = (): string => { try { return localStorage.getItem(CALL_SIGN_KEY) ?? ''; } catch { return ''; } };
export const rememberCallSign = (c: string): void => { try { localStorage.setItem(CALL_SIGN_KEY, c.trim()); } catch { /* fine */ } };

export interface GroupMemberNear extends GroupMember {
  lat: number;
  lon: number;
  nm: number;
  /** Theirs minus ours, ft; null without both altitudes. */
  dAltFt: number | null;
  /** How old the position is, s. */
  ageS: number;
}

/** The others with a position, nearest first: how far, how much higher or lower, how old. */
export function othersNear(own: { lat: number; lon: number; altFt: number | null } | null, members: GroupMember[], now = Date.now()): GroupMemberNear[] {
  return members.flatMap(m => {
    if (m.me || m.lat == null || m.lon == null) return [];
    const ageS = m.positionAt ? Math.max(0, Math.round((now - Date.parse(m.positionAt)) / 1000)) : 0;
    const nm = own ? bearingDistance(own, { lat: m.lat, lon: m.lon }).nm : 0;
    const dAltFt = own?.altFt != null && m.altFt != null ? m.altFt - own.altFt : null;
    return [{ ...m, lat: m.lat, lon: m.lon, nm, dAltFt, ageS }];
  }).sort((a, b) => a.nm - b.nm);
}

/** "+5", "−12" (hundreds of feet, as traffic is shown); empty without it. */
export function relativeHundreds(dAltFt: number | null): string {
  if (dAltFt == null) return '';
  const h = Math.round(dAltFt / 100);
  return h === 0 ? '±0' : h > 0 ? `+${h}` : `−${-h}`;
}

/** "2 min old" for a position not fresh; empty for a fresh one. */
export function ageText(ageS: number): string {
  if (ageS < GROUP_STALE_S) return '';
  return ageS < 3600 ? `${Math.round(ageS / 60)} min old` : 'over an hour old';
}

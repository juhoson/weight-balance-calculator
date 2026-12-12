/**
 * Flying together: the group flight this device is in (one at a time), kept until it is left or
 * ends, so navigation mode can send our position and show the others'. See GroupFlightService
 * (backend): only the latest position is kept there, and the group ends after a day.
 */
import React from 'react';
import type { GroupFlight, GroupMember, Traffic } from '../api/backend';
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

/**
 * The others in the ADS-B traffic feed: a member's transponder is paired with them, so they are one
 * marker (no traffic warning, as other members aren't), at whichever position is newer: the feed's
 * (every few seconds, and still there when their app has lost its connection) or the one they sent.
 * Paired by call sign (when they joined with their registration, "SE-KMI" and "SEKMI" the same), or
 * by where they are: the one aircraft near their last position, as high and on their track, and no
 * nearer to another member, PAIR_SEEN updates running. Kept once paired.
 */
export interface GroupPairing {
  /** Call sign to ICAO address. */
  pairs: Record<string, string>;
  /** Call sign to the address that has matched it, and how many updates running. */
  runs: Record<string, { hex: string; n: number }>;
}

export const newGroupPairing = (): GroupPairing => ({ pairs: {}, runs: {} });

export const PAIR_SEEN = 2;
/** Near: this close, plus as far as they flew since their position was sent; this much higher or lower. */
const PAIR_NM = 0.2, PAIR_FT = 400, PAIR_TRACK_DEG = 40;

const plain = (s: string | null | undefined) => (s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Whether the traffic is the one with this call sign (its registration or callsign). */
export function namedAs(t: Traffic, callSign: string): boolean {
  const c = plain(callSign);
  return c.length >= 3 && (plain(t.registration) === c || plain(t.callsign) === c);
}

/** After one more traffic update: which of it is which member. */
export function nextGroupPairing(state: GroupPairing, members: GroupMember[], traffic: Traffic[], own: { lat: number; lon: number } | null = null,
  now = Date.now()): GroupPairing {
  const others = members.filter(m => !m.me);
  const pairs: Record<string, string> = {};
  const runs: GroupPairing['runs'] = {};
  const taken = new Set<string>();
  // Kept, while they're still in the group; then by name.
  for (const m of others) {
    const kept = state.pairs[m.callSign];
    const named = traffic.find(t => !taken.has(t.hex) && namedAs(t, m.callSign));
    const hex = named?.hex ?? kept;
    if (hex) { pairs[m.callSign] = hex; taken.add(hex); }
  }
  // By where they are.
  const near = (m: GroupMember, t: Traffic) => {
    if (m.lat == null || m.lon == null) return Infinity;
    const ageS = m.positionAt ? Math.max(0, (now - Date.parse(m.positionAt)) / 1000 - t.seenS) : 0;
    const nm = bearingDistance({ lat: m.lat, lon: m.lon }, t).nm;
    const reach = PAIR_NM + ((m.gsKt ?? t.gsKt ?? 0) * ageS) / 3600;
    if (nm > reach) return Infinity;
    if (m.altFt != null && t.altFt != null && Math.abs(m.altFt - t.altFt) > PAIR_FT) return Infinity;
    if (m.trackDeg != null && t.trackDeg != null && (m.gsKt ?? 0) > 20 && (t.gsKt ?? 0) > 20
      && Math.abs((((m.trackDeg - t.trackDeg) % 360) + 540) % 360 - 180) > PAIR_TRACK_DEG) return Infinity;
    return nm;
  };
  for (const m of others) {
    if (pairs[m.callSign]) continue;
    // Not one nearer to us than to them: that's likely our own transponder, a few seconds behind.
    const free = traffic.filter(t => !taken.has(t.hex) && near(m, t) < Infinity && !(own && bearingDistance(own, t).nm < near(m, t)));
    if (free.length !== 1) continue; // none, or not telling which
    const t = free[0];
    // Not nearer to another member waiting to be paired.
    const d = near(m, t);
    if (others.some(o => o !== m && !pairs[o.callSign] && near(o, t) < d)) continue;
    const n = state.runs[m.callSign]?.hex === t.hex ? state.runs[m.callSign].n + 1 : 1;
    if (n >= PAIR_SEEN) { pairs[m.callSign] = t.hex; taken.add(t.hex); } else runs[m.callSign] = { hex: t.hex, n };
  }
  return { pairs, runs };
}

/** The members at the newer of their two positions: the feed's, or the one they sent. */
export function withTrafficPositions(members: GroupMember[], paired: Record<string, Traffic>, now = Date.now()): GroupMember[] {
  return members.map(m => {
    const t = paired[m.callSign];
    if (!t || m.me) return m;
    const at = now - t.seenS * 1000;
    if (m.positionAt && Date.parse(m.positionAt) >= at && m.lat != null) return m;
    return { ...m, lat: t.lat, lon: t.lon, altFt: t.altFt ?? m.altFt, trackDeg: t.trackDeg ?? m.trackDeg, gsKt: t.gsKt ?? m.gsKt,
      positionAt: new Date(at).toISOString() };
  });
}

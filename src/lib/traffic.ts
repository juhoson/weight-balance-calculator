/**
 * Other traffic for the navigation mode: where each aircraft is from us (distance, clock position,
 * height difference) and whether it is a conflict: passing within TRAFFIC_ALERT_NM and
 * TRAFFIC_ALERT_FT in the next TRAFFIC_LOOK_S, straight lines and steady climbs assumed.
 * Awareness only: many light aircraft send no ADS-B, and the positions are seconds old.
 */
import type { Traffic } from '../api/backend';
import { bearingDistance } from './navigation';

type At = { lat: number; lon: number };

/** Shown within this, NM. */
export const TRAFFIC_RANGE_NM = 10;
/** Closer than this at the closest point ... */
export const TRAFFIC_ALERT_NM = 1;
/** ... and this much above or below ... */
export const TRAFFIC_ALERT_FT = 1000;
/** ... within this many seconds is a traffic warning. */
export const TRAFFIC_LOOK_S = 120;

export interface TrafficNear extends Traffic {
  nm: number;
  bearingDeg: number;
  /** 1–12, from our track (12 ahead); from north without a track. */
  clock: number;
  /** Theirs minus ours, ft; null without both altitudes. */
  dAltFt: number | null;
  /** The closest it comes in the next TRAFFIC_LOOK_S: in how many seconds, how far, how much above or below. */
  cpa: { s: number; nm: number; dAltFt: number | null } | null;
  conflict: boolean;
}

export interface Own extends At {
  altFt: number | null;
  trackDeg: number | null;
  speedKt: number | null;
  vsFpm?: number | null;
}

/** Velocity east and north, NM per second. */
const velocity = (trackDeg: number | null, kt: number | null) => {
  if (trackDeg == null || kt == null) return { e: 0, n: 0 };
  const r = (trackDeg * Math.PI) / 180;
  return { e: (kt / 3600) * Math.sin(r), n: (kt / 3600) * Math.cos(r) };
};

/** Each aircraft in range, nearest first, with where it is from us and whether it conflicts. */
export function trafficNear(own: Own, list: Traffic[], rangeNm = TRAFFIC_RANGE_NM): TrafficNear[] {
  const k = Math.cos((own.lat * Math.PI) / 180);
  const vo = velocity(own.trackDeg, own.speedKt);
  return list.flatMap(t => {
    if (t.onGround) return [];
    const { nm, deg } = bearingDistance(own, t);
    if (nm > rangeNm) return [];
    const rel = own.trackDeg == null ? deg : deg - own.trackDeg;
    const clock = ((Math.round((((rel % 360) + 360) % 360) / 30) + 11) % 12) + 1;
    const dAltFt = t.altFt != null && own.altFt != null ? t.altFt - own.altFt : null;
    // Relative position and velocity (theirs minus ours), NM and NM/s; the closest approach ahead.
    const px = (t.lon - own.lon) * 60 * k, py = (t.lat - own.lat) * 60;
    const vt = velocity(t.trackDeg, t.gsKt);
    const vx = vt.e - vo.e, vy = vt.n - vo.n;
    const v2 = vx * vx + vy * vy;
    const s = v2 > 1e-12 ? Math.max(0, Math.min(TRAFFIC_LOOK_S, -(px * vx + py * vy) / v2)) : 0;
    const cpaNm = Math.hypot(px + vx * s, py + vy * s);
    const cpaAlt = dAltFt == null ? null : dAltFt + (((t.vsFpm ?? 0) - (own.vsFpm ?? 0)) * s) / 60;
    const vertical = (a: number | null) => a == null || Math.abs(a) <= TRAFFIC_ALERT_FT;
    const conflict = (nm <= TRAFFIC_ALERT_NM && vertical(dAltFt)) || (cpaNm <= TRAFFIC_ALERT_NM && vertical(cpaAlt));
    return [{ ...t, nm, bearingDeg: deg, clock, dAltFt, cpa: { s, nm: cpaNm, dAltFt: cpaAlt }, conflict }];
  }).sort((a, b) => a.nm - b.nm);
}

/** "+04↑": hundreds of feet above (+) or below (-), and climbing or descending, as traffic displays show it. */
export function relativeAltText(t: Pick<TrafficNear, 'dAltFt' | 'vsFpm'>): string {
  if (t.dAltFt == null) return '';
  const h = Math.round(Math.abs(t.dAltFt) / 100);
  const arrow = t.vsFpm == null || Math.abs(t.vsFpm) < 500 ? '' : t.vsFpm > 0 ? '↑' : '↓';
  return `${t.dAltFt >= 0 ? '+' : '-'}${String(h).padStart(2, '0')}${arrow}`;
}

/** "SE-MFY", "SAS488", or the ICAO address. */
export const trafficName = (t: Traffic) => t.registration ?? t.callsign ?? t.hex.toUpperCase();

/**
 * Our own aircraft in the traffic feed (its transponder is seen too, a few seconds old): never a
 * warning. Known by the registration the flight was planned with (in its registration or callsign,
 * "SE-KMI" and "SEKMI" the same); without one, or when the transponder sends something else, by
 * flying with us: within OWN_NM and OWN_FT, on our track and speed, OWN_SEEN times running. Once
 * known, its address is left out for the rest of the flight.
 */
export interface OwnshipState {
  hex: string | null;
  /** Each candidate's address, and how many times running it has flown with us. */
  runs: Record<string, number>;
}

export const newOwnship = (): OwnshipState => ({ hex: null, runs: {} });

/** How close, how much above or below (GPS against pressure altitude can differ this much), how alike. */
const OWN_NM = 0.15, OWN_FT = 300, OWN_TRACK_DEG = 30, OWN_KT = 20;
/** This many traffic updates running (each a few seconds apart). */
export const OWN_SEEN = 3;

const plain = (s: string | null | undefined) => (s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Our names: the registration planned with, and the call sign we fly together with. */
type OwnNames = string | null | undefined | (string | null | undefined)[];

/** Whether this is the aircraft the flight was planned with, by its registration or callsign. */
export function isOwnRegistration(t: Traffic, names: OwnNames): boolean {
  return (Array.isArray(names) ? names : [names]).some(n => {
    const own = plain(n);
    return own.length >= 3 && (plain(t.registration) === own || plain(t.callsign) === own);
  });
}

/** After one more traffic update: which of them is us, if any. */
export function nextOwnship(state: OwnshipState, own: Own, list: Traffic[], registration?: OwnNames, notUs: ReadonlySet<string> = new Set()): OwnshipState {
  if (state.hex) return state;
  const named = list.find(t => isOwnRegistration(t, registration));
  if (named) return { hex: named.hex, runs: {} };
  const runs: Record<string, number> = {};
  for (const t of list) {
    // Another of a group flying with us (see groupFlight) is not us, however close.
    if (notUs.has(t.hex) || t.onGround || own.trackDeg == null || own.speedKt == null || t.trackDeg == null || t.gsKt == null) continue;
    const { nm } = bearingDistance(own, t);
    const dAlt = t.altFt != null && own.altFt != null ? Math.abs(t.altFt - own.altFt) : null;
    const dTrack = Math.abs((((t.trackDeg - own.trackDeg) % 360) + 540) % 360 - 180);
    if (nm <= OWN_NM && dAlt != null && dAlt <= OWN_FT && dTrack <= OWN_TRACK_DEG && Math.abs(t.gsKt - own.speedKt) <= OWN_KT) {
      runs[t.hex] = (state.runs[t.hex] ?? 0) + 1;
      if (runs[t.hex] >= OWN_SEEN) return { hex: t.hex, runs: {} };
    }
  }
  return { hex: null, runs };
}

/** The traffic without us. */
export function withoutOwnship(list: Traffic[], state: OwnshipState, registration?: OwnNames): Traffic[] {
  return list.filter(t => t.hex !== state.hex && !isOwnRegistration(t, registration));
}

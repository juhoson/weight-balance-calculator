/**
 * The navigation mode's sums: the GPS fix, which airspace the aircraft is in, the leg it's on,
 * and the airfields within gliding range. A VFR navigation aid: the pilot stays responsible.
 */
import type { AirportInfo, AirspaceView } from '../types/route';
import { containsAltitude, contactFrequencies } from './frequencies';
import { adviceFor, type Crossing, crossingsAlong } from './airspace';
import { courseDeg, distanceNm, intermediate } from './openMeteo';

export const MS_TO_KT = 1.943844;
export const M_TO_FT = 3.28084;
const FT_PER_NM = 6076.12;
/** Arrive over an airfield at least this high: a glide that only just reaches it doesn't count. */
export const ARRIVAL_MARGIN_FT = 500;
/** A conservative still-air glide ratio for a light single, when the pilot hasn't set one. */
export const DEFAULT_GLIDE_RATIO = 8;

type At = { lat: number; lon: number };

export interface Fix extends At {
  /** Ground speed. */
  speedKt: number | null;
  /** Track over the ground, true; null when not moving. */
  trackDeg: number | null;
  /** GPS altitude, above sea level (not pressure altitude). */
  altFt: number | null;
  accuracyM: number | null;
  /** ms since the epoch. */
  at: number;
  /** Climb (+) or descent (-), ft/min, smoothed over the last few fixes; null until there are two. */
  vsFpm?: number | null;
}

/** Each new fix's climb rate counts this much in the smoothed one (GPS altitude is noisy). */
const VS_WEIGHT = 0.3;

/** The smoothed climb rate from the last fix to this altitude. */
export function verticalSpeed(prev: Fix | null, altFt: number | null, at: number): number | null {
  if (!prev || prev.altFt == null || altFt == null) return null;
  const min = (at - prev.at) / 60_000;
  if (!(min > 0)) return prev.vsFpm ?? null;
  const raw = (altFt - prev.altFt) / min;
  return prev.vsFpm == null ? raw : prev.vsFpm * (1 - VS_WEIGHT) + raw * VS_WEIGHT;
}

/** Below this the GPS's own track is noise. */
const MOVING_MS = 1.5;

/** A fix from the browser's position, with speed and track worked out from the last one when the GPS doesn't give them. */
export function fixFrom(c: Pick<GeolocationCoordinates, 'latitude' | 'longitude' | 'speed' | 'heading' | 'altitude' | 'accuracy'>,
  at: number, prev: Fix | null): Fix {
  const lat = c.latitude, lon = c.longitude;
  const dt = prev ? (at - prev.at) / 1000 : 0;
  const movedNm = prev ? distanceNm(prev.lat, prev.lon, lat, lon) : 0;
  let speedKt = c.speed != null && Number.isFinite(c.speed) ? c.speed * MS_TO_KT : null;
  if (speedKt == null && prev && dt > 0) speedKt = movedNm / (dt / 3600);
  let trackDeg: number | null = null;
  if (c.heading != null && Number.isFinite(c.heading) && (c.speed ?? 0) >= MOVING_MS) trackDeg = c.heading;
  else if (prev && movedNm * 1852 > 25) trackDeg = courseDeg(prev.lat, prev.lon, lat, lon);
  else if (prev && (speedKt ?? 0) >= MOVING_MS * MS_TO_KT) trackDeg = prev.trackDeg;
  const altFt = c.altitude != null && Number.isFinite(c.altitude) ? c.altitude * M_TO_FT : null;
  return {
    lat, lon, speedKt, trackDeg, altFt,
    accuracyM: Number.isFinite(c.accuracy) ? c.accuracy : null,
    at,
    vsFpm: verticalSpeed(prev, altFt, at),
  };
}

/** Whether a point is inside a ring of [lon, lat] (ray casting). */
export function insidePolygon(lat: number, lon: number, ring: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * The airspaces at a position: those the aircraft is in (all above the point when the altitude is
 * unknown), lowest first, and those overhead, lowest floor first.
 */
export function airspacesHere(list: AirspaceView[], at: At, altFt: number | null):
  { inside: AirspaceView[]; above: AirspaceView[]; below: AirspaceView[] } {
  const over = list.filter(a => a.polygon.length > 2 && insidePolygon(at.lat, at.lon, a.polygon));
  const byFloor = (a: AirspaceView, b: AirspaceView) => a.lower.ft - b.lower.ft;
  if (altFt == null) return { inside: over.sort(byFloor), above: [], below: [] };
  return {
    inside: over.filter(a => containsAltitude(a, altFt)).sort(byFloor),
    above: over.filter(a => a.lower.ft > altFt).sort(byFloor),
    // Nearest under the aircraft first.
    below: over.filter(a => a.upper.ft < altFt && !containsAltitude(a, altFt)).sort((a, b) => b.upper.ft - a.upper.ft),
  };
}

const SEVERITY_RANK = { prohibited: 0, restricted: 1, clearance: 2, contact: 3, info: 4 } as const;

/**
 * The airspaces the aircraft is in, for one bar: the one that matters most (prohibited, then
 * restricted, then needing a clearance, then a call), the others with something to call or heed,
 * and the minor ones (gliding sectors, sport areas: shown as a mark, not a bar).
 */
export function airspaceSummary(inside: AirspaceView[]): { main: AirspaceView | null; others: AirspaceView[]; minor: AirspaceView[] } {
  const ranked = [...inside].sort((a, b) => SEVERITY_RANK[adviceFor(a).severity] - SEVERITY_RANK[adviceFor(b).severity]);
  const major = ranked.filter(a => adviceFor(a).severity !== 'info');
  return { main: major[0] ?? null, others: major.slice(1), minor: ranked.filter(a => adviceFor(a).severity === 'info') };
}

export const bearingDistance = (from: At, to: At) => ({
  nm: distanceNm(from.lat, from.lon, to.lat, to.lon),
  deg: courseDeg(from.lat, from.lon, to.lat, to.lon),
});

/**
 * A point's distance off a leg and how far along it, in NM. Flat, so only for short legs: the middle
 * of one of 300 NM east-west is 6 NM off it (the great circle flown bends). See finely.
 */
function offLeg(a: At, b: At, p: At): { offNm: number; alongNm: number; fraction: number } {
  const k = Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180);
  const bx = (b.lon - a.lon) * k * 60, by = (b.lat - a.lat) * 60;
  const px = (p.lon - a.lon) * k * 60, py = (p.lat - a.lat) * 60;
  const len2 = bx * bx + by * by;
  const f = len2 === 0 ? 0 : Math.max(0, Math.min(1, (px * bx + py * by) / len2));
  return { offNm: Math.hypot(px - f * bx, py - f * by), alongNm: f * Math.sqrt(len2), fraction: f };
}

/**
 * The leg the aircraft is on: the one it's closest to, the later one where two are about as close
 * (at a turning point). `alongNm` is the distance flown along the route to abeam the aircraft.
 */
export function activeLeg(route: At[], p: At): { index: number; offNm: number; alongNm: number } | null {
  if (route.length < 2) return null;
  let best: { index: number; offNm: number; alongNm: number } | null = null;
  let before = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const o = offLeg(route[i], route[i + 1], p);
    if (!best || o.offNm <= best.offNm + 0.1) best = { index: i, offNm: o.offNm, alongNm: before + o.alongNm };
    before += distanceNm(route[i].lat, route[i].lon, route[i + 1].lat, route[i + 1].lon);
  }
  return best;
}

/** The route's great circles in pieces of at most `stepNm`, short enough for offRoute. */
export function finely(route: At[], stepNm = 10): At[] {
  return route.flatMap((b, i) => {
    if (i === 0) return [{ lat: b.lat, lon: b.lon }];
    const a = route[i - 1];
    const n = Math.max(1, Math.ceil(distanceNm(a.lat, a.lon, b.lat, b.lon) / stepNm));
    return Array.from({ length: n }, (_, k) => {
      const [lat, lon] = intermediate(a.lat, a.lon, b.lat, b.lon, (k + 1) / n);
      return { lat, lon };
    });
  });
}

/** How far a point is off a route (as `finely` gives it) and how far along it is abeam, NM. */
export function offRoute(fine: At[], p: At): { offNm: number; alongNm: number } | null {
  let best: { offNm: number; alongNm: number } | null = null;
  let before = 0;
  for (let i = 0; i < fine.length - 1; i++) {
    const o = offLeg(fine[i], fine[i + 1], p);
    if (!best || o.offNm <= best.offNm) best = { offNm: o.offNm, alongNm: before + o.alongNm };
    before += distanceNm(fine[i].lat, fine[i].lon, fine[i + 1].lat, fine[i + 1].lon);
  }
  return best;
}

/** How far a glide from this height reaches in still air, in NM. */
export const glideRangeNm = (heightFt: number, ratio: number) => Math.max(0, heightFt) * ratio / FT_PER_NM;

export interface NearAirfield {
  airport: AirportInfo;
  nm: number;
  deg: number;
  /** The longest runway, if known. */
  runway: { lengthFt: number | null; surface: string } | null;
  /** Reached in a still-air glide arriving ARRIVAL_MARGIN_FT above it; null when the altitude is unknown. */
  reachable: boolean | null;
}

/** The nearest airfields, nearest first. */
export function nearestAirfields(airports: AirportInfo[], p: At, altFt: number | null, ratio: number, n = 8): NearAirfield[] {
  return airports
    .map(a => ({ a, ...bearingDistance(p, a) }))
    .sort((x, y) => x.nm - y.nm)
    .slice(0, n)
    .map(({ a, nm, deg }) => {
      const longest = [...a.runways].sort((x, y) => (y.lengthFt ?? 0) - (x.lengthFt ?? 0))[0];
      return {
        airport: a, nm, deg,
        runway: longest ? { lengthFt: longest.lengthFt, surface: longest.surface } : null,
        reachable: altFt == null ? null : glideRangeNm(altFt - (a.elevationFt ?? 0) - ARRIVAL_MARGIN_FT, ratio) >= nm,
      };
    });
}

/** Where along the route an aircraft is after this many NM, and its track there (for the demo flight). */
export function positionAlong(route: At[], nm: number): At & { trackDeg: number; done: boolean } {
  let left = Math.max(0, nm);
  // A leg of no length has no direction (it would come out as 180°): the one before it stands.
  let track = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i], b = route[i + 1];
    const len = distanceNm(a.lat, a.lon, b.lat, b.lon);
    if (len > 1e-6) track = courseDeg(a.lat, a.lon, b.lat, b.lon);
    if (left <= len || i === route.length - 2) {
      if (len <= 1e-6) {
        const after = route.slice(i + 1).find((p, j) => distanceNm(route[i + j].lat, route[i + j].lon, p.lat, p.lon) > 1e-6);
        if (after && i === 0) track = courseDeg(a.lat, a.lon, after.lat, after.lon);
      }
      const f = len <= 1e-6 ? 1 : Math.min(1, left / len);
      const [lat, lon] = intermediate(a.lat, a.lon, b.lat, b.lon, f);
      return { lat, lon, trackDeg: track, done: left >= len && i === route.length - 2 };
    }
    left -= len;
  }
  return { ...route[0], trackDeg: track, done: true };
}

/** Length of a route of straight legs, NM. */
export function routeLengthNm(route: At[]): number {
  let nm = 0;
  for (let i = 1; i < route.length; i++) nm += distanceNm(route[i - 1].lat, route[i - 1].lon, route[i].lat, route[i].lon);
  return nm;
}

/** A standard-rate turn's radius (3°/s, two minutes a circle), NM, at a ground speed in kt. */
export const turnRadiusNm = (kt: number) => kt / (60 * Math.PI);

/**
 * The route with its corners flown as turns: each turning point is cut by an arc of `radiusNm`
 * (smaller where the legs are too short for it), the turn starting before the point as an
 * aircraft's does. Flat over the few miles of a turn.
 */
export function roundedRoute(route: At[], radiusNm: number): At[] {
  if (route.length < 3 || !(radiusNm > 0)) return route;
  const out: At[] = [route[0]];
  for (let i = 1; i < route.length - 1; i++) {
    const a = route[i - 1], b = route[i], c = route[i + 1];
    const k = Math.cos((b.lat * Math.PI) / 180);
    const xy = (p: At) => ({ x: (p.lon - b.lon) * k * 60, y: (p.lat - b.lat) * 60 });
    const ll = (x: number, y: number): At => ({ lat: b.lat + y / 60, lon: b.lon + x / (60 * k) });
    const pa = xy(a), pc = xy(c);
    const la = Math.hypot(pa.x, pa.y), lc = Math.hypot(pc.x, pc.y);
    if (la < 1e-6 || lc < 1e-6) { out.push(b); continue; }
    const ua = { x: pa.x / la, y: pa.y / la }, uc = { x: pc.x / lc, y: pc.y / lc };
    // The angle between the legs at the point; the turn is its supplement.
    const between = Math.acos(Math.max(-1, Math.min(1, ua.x * uc.x + ua.y * uc.y)));
    const turn = Math.PI - between;
    if (turn < (5 * Math.PI) / 180) { out.push(b); continue; }
    const d = Math.min(radiusNm * Math.tan(turn / 2), 0.45 * la, 0.45 * lc);
    const r = d / Math.tan(turn / 2);
    const t1 = { x: ua.x * d, y: ua.y * d }, t2 = { x: uc.x * d, y: uc.y * d };
    // The centre: on the bisector, r / sin(between/2) from the point.
    const bis = { x: ua.x + uc.x, y: ua.y + uc.y };
    const bl = Math.hypot(bis.x, bis.y);
    const h = r / Math.sin(between / 2);
    const o = { x: (bis.x / bl) * h, y: (bis.y / bl) * h };
    const s1 = Math.atan2(t1.y - o.y, t1.x - o.x), s2 = Math.atan2(t2.y - o.y, t2.x - o.x);
    let sweep = s2 - s1;
    if (sweep > Math.PI) sweep -= 2 * Math.PI;
    if (sweep < -Math.PI) sweep += 2 * Math.PI;
    const steps = Math.max(2, Math.ceil(Math.abs(sweep) / ((10 * Math.PI) / 180)));
    for (let j = 0; j <= steps; j++) {
      const t = s1 + (sweep * j) / steps;
      out.push(ll(o.x + r * Math.cos(t), o.y + r * Math.sin(t)));
    }
  }
  out.push(route[route.length - 1]);
  return out;
}

/** A point `nm` ahead on a true track (flat over a few NM). */
export function pointAhead(at: At, trackDeg: number, nm: number): At {
  const r = (trackDeg * Math.PI) / 180;
  return { lat: at.lat + (nm * Math.cos(r)) / 60, lon: at.lon + (nm * Math.sin(r)) / (60 * Math.cos((at.lat * Math.PI) / 180)) };
}

/**
 * Without a route: a zigzag over the square `nm` around a point, so the services that look a few
 * miles either side of a route (airspace: 5 NM) cover the whole area. Rows 10 NM apart.
 */
export function areaAround(at: At, nm = 25): At[] {
  const rows = Math.ceil((2 * nm) / 10) + 1;
  const out: At[] = [];
  for (let i = 0; i < rows; i++) {
    const dy = -nm + (2 * nm * i) / (rows - 1);
    const west = pointAhead(pointAhead(at, 0, dy), 270, nm), east = pointAhead(pointAhead(at, 0, dy), 90, nm);
    out.push(...(i % 2 === 0 ? [west, east] : [east, west]));
  }
  return out;
}

/** Circuit height over the arrival, where the demo's descent ends and the approach begins. */
export const DEMO_CIRCUIT_FT = 1000;
/** The demo's en-route descent, ft/min. */
export const DEMO_VS_FPM = 500;
/** The demo's final approach path, degrees. */
export const DEMO_APPROACH_DEG = 3.5;
const APPROACH_FT_PER_NM = Math.tan((DEMO_APPROACH_DEG * Math.PI) / 180) * FT_PER_NM;
/** Speeding up on the runway and slowing after touchdown, kt per second; changing speed in the air. */
const ROLL_ACCEL_KT_S = 3;
const BRAKE_KT_S = 4;
const AIR_ACCEL_KT_S = 1.5;

export type DemoPhase = 'roll' | 'climb' | 'cruise' | 'descent' | 'approach' | 'landed';

export interface DemoPlan {
  totalNm: number;
  depFt: number;
  arrFt: number;
  cruiseFt: number;
  cruiseKt: number;
  /** Vy, and the climb rate at it. */
  climbKt: number;
  climbFpm: number;
  approachKt: number;
  /** The path's last this many NM are along the runway, past the threshold: the landing roll. */
  rolloutNm?: number;
}

/** The landing roll braking from the approach speed to a stop, NM. */
export const demoRolloutNm = (approachKt: number) => (approachKt * (approachKt / BRAKE_KT_S)) / 2 / 3600;

export interface DemoState {
  nm: number;
  altFt: number;
  kt: number;
  vsFpm: number;
  phase: DemoPhase;
}

export const demoStart = (plan: DemoPlan): DemoState => ({ nm: 0, altFt: plan.depFt, kt: 0, vsFpm: 0, phase: 'roll' });

const toward = (v: number, target: number, step: number) => (v < target ? Math.min(target, v + step) : Math.max(target, v - step));

/**
 * The demo flight a step of `dtS` seconds on: from standstill on the runway, rolling to rotation
 * speed, climbing at Vy, cruising, descending at DEMO_VS_FPM to reach circuit height before the
 * approach, slowing to the approach speed down a DEMO_APPROACH_DEG path, and braking to a stop.
 */
export function demoStep(st: DemoState, dtS: number, plan: DemoPlan): DemoState {
  // To the touchdown, at the threshold.
  const touchdownNm = plan.totalNm - (plan.rolloutNm ?? 0);
  const left = touchdownNm - st.nm;
  const approachNm = (DEMO_CIRCUIT_FT) / APPROACH_FT_PER_NM;
  let { kt, altFt, phase } = st;
  let vsFpm = 0;
  const rotateKt = Math.max(40, Math.round(plan.climbKt * 0.75));
  switch (phase) {
  case 'roll':
    kt = toward(kt, rotateKt, ROLL_ACCEL_KT_S * dtS);
    if (kt >= rotateKt) phase = 'climb';
    break;
  case 'landed':
    kt = toward(kt, 0, BRAKE_KT_S * dtS);
    altFt = plan.arrFt;
    break;
  default: {
    // In the air: which phase now, from the height and the distance left.
    const glidePathFt = plan.arrFt + Math.max(0, left) * APPROACH_FT_PER_NM;
    const descentNm = (Math.max(0, altFt - (plan.arrFt + DEMO_CIRCUIT_FT)) / DEMO_VS_FPM) * (kt / 60);
    if (left <= approachNm && altFt >= glidePathFt - 50) phase = 'approach';
    else if (left <= approachNm + descentNm + 0.1) phase = 'descent';
    else if (altFt < plan.cruiseFt - 1) phase = 'climb';
    else phase = 'cruise';
    if (phase === 'approach') {
      kt = toward(kt, plan.approachKt, AIR_ACCEL_KT_S * dtS);
      const next = Math.min(altFt, glidePathFt);
      vsFpm = ((next - altFt) / dtS) * 60;
      altFt = next;
    } else if (phase === 'descent') {
      kt = toward(kt, plan.cruiseKt, AIR_ACCEL_KT_S * dtS);
      vsFpm = -DEMO_VS_FPM;
      altFt = Math.max(plan.arrFt + DEMO_CIRCUIT_FT, altFt - (DEMO_VS_FPM * dtS) / 60);
    } else if (phase === 'climb') {
      kt = toward(kt, plan.climbKt, AIR_ACCEL_KT_S * dtS);
      vsFpm = plan.climbFpm;
      altFt = Math.min(plan.cruiseFt, altFt + (plan.climbFpm * dtS) / 60);
    } else {
      kt = toward(kt, plan.cruiseKt, AIR_ACCEL_KT_S * dtS);
    }
  }
  }
  const nm = Math.min(plan.totalNm, st.nm + (kt * dtS) / 3600);
  if (phase !== 'roll' && phase !== 'landed' && nm >= touchdownNm) { phase = 'landed'; altFt = plan.arrFt; vsFpm = 0; }
  return { nm, altFt, kt, vsFpm, phase };
}

/** "8 min", "1 h 05 min"; "-" without a speed. */
export function eteText(nm: number, kt: number | null): string {
  if (!kt || kt < 20) return '-';
  const min = Math.round((nm / kt) * 60);
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}

export const pad3 = (deg: number) => String(Math.round(((deg % 360) + 360) % 360) % 360).padStart(3, '0');

/** Ahead this far, the next controlled airspace (and whom to call there) is shown. */
export const NEXT_AIRSPACE_NM = 10;

/** Controlled: entering it takes a clearance (a control zone, or class A–D). */
export const isControlled = (a: AirspaceView) => adviceFor(a).severity === 'clearance';

/**
 * The next controlled airspace with a frequency that the path enters within NEXT_AIRSPACE_NM, at
 * this altitude (any, when unknown), not counting one the aircraft is already in.
 */
export function nextAirspace(crossings: Crossing[], alongNm: number, altFt: number | null, insideIds: Set<string>):
  { airspace: AirspaceView; inNm: number } | null {
  const next = crossings
    .filter(c => c.fromNm > alongNm && c.fromNm - alongNm <= NEXT_AIRSPACE_NM && !insideIds.has(c.airspace.id)
      && isControlled(c.airspace) && contactFrequencies(c.airspace.frequencies).length > 0
      && (altFt == null || containsAltitude(c.airspace, altFt)))
    .sort((a, b) => a.fromNm - b.fromNm)[0];
  return next ? { airspace: next.airspace, inNm: next.fromNm - alongNm } : null;
}

/** Warned this many minutes before the track enters a prohibited, restricted or danger area. */
export const RESTRICTED_WARN_MIN = 3;
/** Slower than this the trend says little (taxiing, standing): no warning. */
const RESTRICTED_WARN_MIN_KT = 30;

export interface RestrictedAhead {
  airspace: AirspaceView;
  /** Along the track to where it enters. */
  nm: number;
  minutes: number;
  /** No flight inside at all; else entry needs permission (and the area may be inactive). */
  prohibited: boolean;
}

/** Turning at least this fast (°/s, smoothed), the path ahead is the turn, not the present track. */
export const TURNING_DPS = 1;
/** The turn's path is checked a point this often, s. */
const TURN_STEP_S = 2;

/**
 * Where the aircraft goes in the next `seconds` if it keeps turning at `turnDps` (right positive):
 * an arc from here, ending once it has come full circle.
 */
export function turnPath(at: At, trackDeg: number, speedKt: number, turnDps: number, seconds: number): At[] {
  const out: At[] = [{ lat: at.lat, lon: at.lon }];
  const stepNm = (speedKt * TURN_STEP_S) / 3600;
  let p: At = at, track = trackDeg, turned = 0;
  for (let t = 0; t < seconds && turned < 360; t += TURN_STEP_S) {
    // Each step flown on the track halfway through it (the chord of the arc).
    const d = turnDps * TURN_STEP_S;
    p = pointAhead(p, track + d / 2, stepNm);
    track += d; turned += Math.abs(d);
    out.push(p);
  }
  return out;
}

/**
 * The prohibited, restricted or danger area (also TRA, TSA, MTA) the aircraft enters within
 * RESTRICTED_WARN_MIN minutes at its groundspeed, at its altitude (any when unknown); the nearest
 * when more than one. Not one it is already in. Flying straight, on the present track; in a turn
 * (TURNING_DPS or more), on the turn as it goes on: pointing at an area partway through a turn
 * isn't a warning, a turn that would carry it in is.
 */
export function restrictedAhead(fix: { lat: number; lon: number; trackDeg: number | null; speedKt: number | null; altFt: number | null },
  airspaces: AirspaceView[], insideIds: Set<string> = new Set(), turnDps = 0): RestrictedAhead | null {
  if (fix.trackDeg == null || fix.speedKt == null || fix.speedKt < RESTRICTED_WARN_MIN_KT) return null;
  const reachNm = (fix.speedKt * RESTRICTED_WARN_MIN) / 60;
  const path = Math.abs(turnDps) >= TURNING_DPS
    ? turnPath(fix, fix.trackDeg, fix.speedKt, turnDps, RESTRICTED_WARN_MIN * 60)
    : [fix, pointAhead(fix, fix.trackDeg, reachNm)];
  const hit = crossingsAlong(path.map((p, i) => ({ code: `p${i}`, lat: p.lat, lon: p.lon })), airspaces)
    .filter(c => {
      const severity = adviceFor(c.airspace).severity;
      return (severity === 'prohibited' || severity === 'restricted') && !insideIds.has(c.airspace.id)
        && c.fromNm > 0 && c.fromNm <= reachNm && (fix.altFt == null || containsAltitude(c.airspace, fix.altFt));
    })
    .sort((a, b) => a.fromNm - b.fromNm)[0];
  if (!hit) return null;
  return {
    airspace: hit.airspace, nm: hit.fromNm, minutes: (hit.fromNm / fix.speedKt) * 60,
    prohibited: adviceFor(hit.airspace).severity === 'prohibited',
  };
}

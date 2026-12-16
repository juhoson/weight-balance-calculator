import { adviceFor, type AirspaceCheck, altitudeAlong, checkCrossings, crossingsAlong, stillAirProfile } from './airspace';
import { heightUnknown, type Obstacle as TallObstacle, obstacleKey, OBSTACLE_MARGIN_FT, obstaclesAlong } from './obstacles';
import { distanceNm, type RoutePosition } from './openMeteo';
import { circuitAltitude } from './arrival';
import { extraNm, suggestReportingPoints } from './reportingRoute';
import { parsePosition, positionCode } from './routePoint';
import type { RouteReportingPoint } from './useRouteWeather';
import type { AirspaceView } from '../types/route';

/**
 * A VFR route between two airports: out and in by their reporting points, and sideways around the
 * prohibited, restricted, danger and controlled airspace the flight would enter at its altitude,
 * and the masts and wind turbines it would pass too close over. Not around terrain (the page warns
 * of low heights over the ground), weather or NOTAMs.
 */

type Place = { code: string; lat: number; lon: number; elevationFt?: number | null };
type XY = [number, number];

/** Turning points are placed this far outside an airspace; legs keep at least CLEAR_NM from it. */
const TURN_OUT_NM = 1;
const CLEAR_NM = 0.5;
/** Each turning point costs as much as this many NM, so the route has few. */
const TURN_COST_NM = 1;
/** How much further to fly rather than go through one of these. */
const DETOUR_NM = { prohibited: 10_000, restricted: 60, clearance: 15, obstacle: 8, unknownObstacle: 3 };
/** An obstacle this close to the route without the clearance over it is gone around, with those this close to it (a wind farm). */
const OBSTACLE_NEAR_NM = 0.5;
const CLUSTER_NM = 1.5;
/** The size an obstacle is drawn as, for the way around it. */
const OBSTACLE_RADIUS_NM = 0.25;
/** This close to the departure and arrival, the flight is low anyway: warned of, not gone around. */
const FIELD_NM = 3;
/** Reporting points that lengthen the flight by more than this aren't used. */
const MAX_REPORTING_EXTRA = { nm: 5, share: 0.25 };
/** A detour can meet other airspace, so it's checked and planned again up to this many times. */
const MAX_ROUNDS = 10;
const CORNERS = 8;
/** A typical light aircraft's, to tell what it's under or over on the way up and down. */
const CLIMB = { climbTasKt: 80, climbFpm: 500, cruiseTasKt: 110, descentFpm: 500 };
const EARTH_NM = 3440.065;

export interface VfrRoutePlan {
  /** The waypoints' codes. */
  via: string[];
  /** How much longer than direct. */
  extraNm: number;
  /** Names of the airspaces it goes around that it would otherwise enter. */
  avoided: string[];
  /** What it still enters, or passes close to when prohibited or restricted. */
  remaining: AirspaceCheck[];
  /** False when the airspace couldn't be had: then nothing is avoided. */
  airspaceChecked: boolean;
  /** False when not all the obstacles could be had. */
  obstaclesChecked: boolean;
  /** How many obstacles it goes around that it would otherwise pass too close to. */
  obstaclesAvoided: number;
}

/** Gnomonic, in NM about a centre: great circles, as the legs are flown, are straight lines. */
function projection(lat0: number, lon0: number) {
  const r = Math.PI / 180;
  const sin0 = Math.sin(lat0 * r), cos0 = Math.cos(lat0 * r);
  return {
    to: (lat: number, lon: number): XY => {
      const sin = Math.sin(lat * r), cos = Math.cos(lat * r), dl = (lon - lon0) * r;
      const c = Math.max(0.05, sin0 * sin + cos0 * cos * Math.cos(dl));
      return [EARTH_NM * cos * Math.sin(dl) / c, EARTH_NM * (cos0 * sin - sin0 * cos * Math.cos(dl)) / c];
    },
    from: ([px, py]: XY): { lat: number; lon: number } => {
      const x = px / EARTH_NM, y = py / EARTH_NM;
      const c = Math.atan(Math.hypot(x, y));
      if (c < 1e-12) return { lat: lat0, lon: lon0 };
      const rho = Math.hypot(x, y);
      return {
        lat: Math.asin(Math.cos(c) * sin0 + y * Math.sin(c) * cos0 / rho) / r,
        lon: lon0 + Math.atan2(x * Math.sin(c), rho * cos0 * Math.cos(c) - y * sin0 * Math.sin(c)) / r,
      };
    },
  };
}

/** The outline projected, its long edges split: they're straight in latitude and longitude. */
function outline(ring: AirspaceView['polygon'], to: (lat: number, lon: number) => XY): XY[] {
  return ring.flatMap(([lon, lat], i) => {
    const [lon2, lat2] = ring[(i + 1) % ring.length];
    const n = Math.max(1, Math.ceil(distanceNm(lat, lon, lat2, lon2) / 10));
    return Array.from({ length: n }, (_, k) => to(lat + (lat2 - lat) * k / n, lon + (lon2 - lon) * k / n));
  });
}

function pointToSegment([px, py]: XY, [ax, ay]: XY, [bx, by]: XY): number {
  const dx = bx - ax, dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / len));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

function contains(ring: XY[], [x, y]: XY): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const side = (a: XY, b: XY, p: XY) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const cross = (a: XY, b: XY, c: XY, d: XY) => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

interface Obstacle { ring: XY[]; box: [number, number, number, number]; corners: XY[]; cost: number }

function obstacle(ring: XY[], cost: number): Obstacle {
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
  // The corners of an eight-sided box around it: few places to turn, whatever its shape.
  const reach = Array.from({ length: CORNERS }, (_, k) => {
    const t = (2 * Math.PI * k) / CORNERS;
    return Math.max(...ring.map(([x, y]) => x * Math.cos(t) + y * Math.sin(t))) + TURN_OUT_NM;
  });
  const step = (2 * Math.PI) / CORNERS;
  const corners = reach.map((h, k): XY => {
    const t = step * k, next = reach[(k + 1) % CORNERS];
    return [
      (h * Math.sin(t + step) - next * Math.sin(t)) / Math.sin(step),
      (next * Math.cos(t) - h * Math.cos(t + step)) / Math.sin(step),
    ];
  });
  return { ring, corners, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], cost };
}

function airspaceObstacle(a: AirspaceView, to: (lat: number, lon: number) => XY): Obstacle {
  const { severity } = adviceFor(a);
  return obstacle(outline(a.polygon, to), severity === 'prohibited' || severity === 'restricted' ? DETOUR_NM[severity] : DETOUR_NM.clearance);
}

/** The outline around points (their convex hull). */
function hull(points: XY[]): XY[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: XY[]) => {
    const out: XY[] = [];
    for (const p of list) {
      while (out.length > 1 && side(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** An obstacle and those near it, near those and so on, that are as tall for the flight: a wind farm is one. */
function cluster(start: TallObstacle, tall: TallObstacle[]): TallObstacle[] {
  const found = new Set([start]);
  // A set gives what's added while it's gone through too.
  found.forEach(a => tall.forEach(b => {
    if (!found.has(b) && Math.abs(a.lat - b.lat) * 60 <= CLUSTER_NM && distanceNm(a.lat, a.lon, b.lat, b.lon) <= CLUSTER_NM) found.add(b);
  }));
  return Array.from(found);
}

/** Whether a leg goes through an airspace's outline or within `margin` of it. */
function hits(o: Obstacle, a: XY, b: XY, margin: number): boolean {
  if (Math.max(a[0], b[0]) < o.box[0] - margin || Math.min(a[0], b[0]) > o.box[2] + margin
    || Math.max(a[1], b[1]) < o.box[1] - margin || Math.min(a[1], b[1]) > o.box[3] + margin) return false;
  // All of its box well to one side of the line: most are, and their outlines needn't be gone through.
  const reach = margin * Math.hypot(b[0] - a[0], b[1] - a[1]);
  const [w, s, e, n] = o.box;
  const sides = [side(a, b, [w, s]), side(a, b, [e, s]), side(a, b, [e, n]), side(a, b, [w, n])];
  if (sides.every(d => d > reach) || sides.every(d => d < -reach)) return false;
  if (contains(o.ring, a) || contains(o.ring, b)) return true;
  return o.ring.some((p, i) => {
    const q = o.ring[(i + 1) % o.ring.length];
    return cross(a, b, p, q) || pointToSegment(p, a, b) < margin || pointToSegment(a, p, q) < margin || pointToSegment(b, p, q) < margin;
  });
}

const toOutline = (o: Obstacle, p: XY) => Math.min(...o.ring.map((q, i) => pointToSegment(p, q, o.ring[(i + 1) % o.ring.length])));

/** The cheapest way from a to b, by the obstacles' corners (Dijkstra); the turning points between. */
function around(a: XY, b: XY, obstacles: Obstacle[]): XY[] {
  // One that a or b is in can't be avoided; one they're right beside is passed as close as that.
  const avoid = obstacles.filter(o => !contains(o.ring, a) && !contains(o.ring, b))
    .map(o => ({ o, margin: Math.min(CLEAR_NM, 0.9 * toOutline(o, a), 0.9 * toOutline(o, b)) }));
  const nodes: XY[] = [a, b, ...avoid.flatMap(({ o }) => o.corners)];
  const cost = nodes.map((_, i) => (i === 0 ? 0 : Infinity));
  const before = nodes.map(() => -1);
  const done = nodes.map(() => false);
  for (;;) {
    let at = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && cost[i] < Infinity && (at < 0 || cost[i] < cost[at])) at = i;
    if (at < 0 || at === 1) break;
    done[at] = true;
    for (let i = 1; i < nodes.length; i++) {
      if (done[i]) continue;
      let c = cost[at] + Math.hypot(nodes[i][0] - nodes[at][0], nodes[i][1] - nodes[at][1]) + (i === 1 ? 0 : TURN_COST_NM);
      if (c >= cost[i]) continue;
      for (const { o, margin } of avoid) {
        if (hits(o, nodes[at], nodes[i], margin)) c += o.cost;
        if (c >= cost[i]) break;
      }
      if (c < cost[i]) { cost[i] = c; before[i] = at; }
    }
  }
  const out: XY[] = [];
  for (let i = before[1]; i > 0; i = before[i]) out.unshift(nodes[i]);
  return out;
}

const isSpecial = (a: AirspaceView) => ['prohibited', 'restricted'].includes(adviceFor(a).severity);
const worthAvoiding = (c: AirspaceCheck) => (isSpecial(c.airspace) ? c.status === 'inside' || c.status === 'close'
  : c.status === 'inside' && adviceFor(c.airspace).severity === 'clearance');

export async function planVfrRoute(departure: Place, arrival: Place, opts: {
  reportingPoints: RouteReportingPoint[];
  cruiseFt: number;
  maxWaypoints: number;
  /** The known masts, wind turbines and so on near a route, and whether that's all of them. */
  fetchObstacles: (route: RoutePosition[]) => Promise<{ obstacles: TallObstacle[]; complete: boolean }>;
  fetchAirspaces: (route: RoutePosition[]) => Promise<AirspaceView[]>;
}): Promise<VfrRoutePlan> {
  const direct = distanceNm(departure.lat, departure.lon, arrival.lat, arrival.lon);
  let reporting = suggestReportingPoints(departure, arrival, opts.reportingPoints);
  // Too far round: left out, except a field's own way in and out (Johannisberg's Dingtuna).
  if (extraNm(departure, arrival, reporting) > Math.max(MAX_REPORTING_EXTRA.nm, direct * MAX_REPORTING_EXTRA.share)) reporting = reporting.filter(p => p.mandatory);
  const fixed: Place[] = [departure, ...reporting, arrival];
  const fieldFt = { departure: departure.elevationFt ?? 0, arrival: arrival.elevationFt ?? 0 };

  const profileOf = (route: Place[]) => stillAirProfile(direct + extraNm(departure, arrival, route.slice(1, -1)), {
    ...CLIMB, cruiseFt: opts.cruiseFt, departureFt: fieldFt.departure, arrivalFt: Math.max(fieldFt.arrival, circuitAltitude(arrival).ft),
  });
  const check = (route: Place[], airspaces: AirspaceView[]) => {
    const p = profileOf(route);
    const { totalNm } = p;
    return checkCrossings(crossingsAlong(route, airspaces), altitudeAlong(p), [p.tocNm, p.todNm],
      Math.max(fieldFt.departure, fieldFt.arrival), { totalNm, fieldFt: fieldFt.arrival });
  };
  let tall: TallObstacle[] = [];
  let obstaclesChecked = false;
  /** The obstacles the route passes too close to, away from its airfields. */
  const tooClose = (route: Place[]) => {
    const p = profileOf(route);
    return obstaclesAlong(tall, route, altitudeAlong(p), OBSTACLE_NEAR_NM)
      .filter(o => o.clearanceFt < OBSTACLE_MARGIN_FT && o.alongNm > FIELD_NM && o.alongNm < p.totalNm - FIELD_NM);
  };
  const result = (route: Place[], rest: Omit<VfrRoutePlan, 'via' | 'extraNm'>): VfrRoutePlan => {
    const via = route.slice(1, -1);
    return { via: via.map(p => p.code), extraNm: Math.max(0, extraNm(departure, arrival, via)), ...rest };
  };

  const mid = { lat: (departure.lat + arrival.lat) / 2, lon: (departure.lon + arrival.lon) / 2 };
  const { to, from } = projection(mid.lat, mid.lon);
  const known = new Map<string, AirspaceView>();
  const obstacles = new Map<string, Obstacle>();
  const groups: Obstacle[] = [];
  const grouped = new Set<string>();
  let closeAtFirst: string[] = [];
  let route = fixed;
  let checks: AirspaceCheck[] = [];
  let inTheWay: string[] = [];
  try {
    // Only airspace near the line is sent, so each new line's is asked for before it's trusted.
    for (let round = 0; ; round++) {
      const [near, found] = await Promise.all([opts.fetchAirspaces(route), opts.fetchObstacles(route)]);
      near.forEach(a => known.set(a.id, a));
      // As near this route: all that counts for it.
      tall = found.obstacles;
      obstaclesChecked = found.complete;
      checks = check(route, Array.from(known.values()));
      const fresh = checks.filter(c => worthAvoiding(c) && !obstacles.has(c.airspace.id));
      if (round === 0) inTheWay = fresh.map(c => c.airspace.id);
      const close = tooClose(route);
      if (round === 0) closeAtFirst = close.map(obstacleKey);
      const freshNear = close.filter(o => !grouped.has(obstacleKey(o)));
      if ((!fresh.length && !freshNear.length) || round >= MAX_ROUNDS) break;
      fresh.forEach(c => obstacles.set(c.airspace.id, airspaceObstacle(c.airspace, to)));
      freshNear.forEach(o => {
        if (grouped.has(obstacleKey(o))) return;
        const members = cluster(o, tall.filter(t => o.plannedFt - t.topFt < OBSTACLE_MARGIN_FT));
        members.forEach(m => grouped.add(obstacleKey(m)));
        groups.push(obstacle(hull(members.flatMap(m => {
          const [x, y] = to(m.lat, m.lon);
          const r = OBSTACLE_RADIUS_NM;
          return [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]] as XY[];
        })), members.every(heightUnknown) ? DETOUR_NM.unknownObstacle : DETOUR_NM.obstacle));
      });
      const all = [...Array.from(obstacles.values()), ...groups];
      const next = fixed.flatMap((p, i) => {
        if (i === 0) return [p];
        const turns = around(to(fixed[i - 1].lat, fixed[i - 1].lon), to(p.lat, p.lon), all).map(xy => {
          const at = from(xy);
          const code = positionCode(at.lat, at.lon, true);
          return { code, ...(parsePosition(code) ?? at) };
        });
        return [...turns, p];
      });
      // More waypoints than a route can have: the last one that was checked stays.
      if (next.length - 2 > opts.maxWaypoints) break;
      route = next;
    }
  } catch {
    return result(fixed, { avoided: [], remaining: [], airspaceChecked: false, obstaclesChecked: false, obstaclesAvoided: 0 });
  }
  const remaining = checks.filter(c => worthAvoiding(c) || (c.status === 'inside' && adviceFor(c.airspace).severity !== 'info'))
    .filter((c, i, all) => all.findIndex(d => d.airspace.id === c.airspace.id) === i);
  const stillClose = new Set(tooClose(route).map(obstacleKey));
  const avoided = inTheWay.filter(id => !remaining.some(c => c.airspace.id === id))
    .map(id => known.get(id)?.name ?? id);
  return result(route, { avoided: avoided.filter((n, i) => avoided.indexOf(n) === i), remaining, airspaceChecked: true,
    obstaclesChecked,
    obstaclesAvoided: closeAtFirst.filter(id => !stillClose.has(id)).length });
}

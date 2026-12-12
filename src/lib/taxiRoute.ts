/**
 * A taxi clearance drawn on the field: the taxiways in the order given ("A E C"), and where to (a
 * holding point, short of a runway, or the apron), found along the field's taxiways as OpenStreetMap
 * has them (lib/airportLayout). Only the taxiways named are used, with short unnamed links between
 * them where the map has those. A picture to follow, not a clearance: the map can be wrong or old.
 */
import { type AirportLayout, type LayoutFeature, layoutRunway } from './airportLayout';

export type LatLon = [number, number];

export type TaxiDestination =
  | { kind: 'runway'; runway: string }
  | { kind: 'hold'; name: string }
  /** `ref`: that apron ("4"), else the nearest. */
  | { kind: 'apron'; ref?: string };

export interface TaxiClearance {
  /** The taxiways, in order, as the field's map names them. */
  via: string[];
  to: TaxiDestination | null;
  /** Words that are neither a taxiway nor a holding point here. */
  unknown: string[];
}

export interface TaxiRoute {
  /** From the aircraft along the taxiways to where to stop. */
  points: LatLon[];
  /** Which taxiway each piece is on (points[i] to points[i + 1]); null: an unnamed link or off the taxiways. */
  refs: Array<string | null>;
  lengthM: number;
  /** Runways the route crosses (each needs its own clearance), in order. */
  crosses: string[];
  /** Where it ends, for the words: "holding point RWY 01", "W2", "the apron". */
  endName: string;
  /** Short of a runway with no holding position mapped there: stopped well short of it instead. */
  holdGuessed: boolean;
  /** Along the runway to its threshold (a small field with no taxiway there): it needs the runway to be clear. */
  backtrack?: boolean;
}

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;
/** Metres east and north of a (flat over a field). */
const local = (a: LatLon, b: LatLon): [number, number] => [rad(b[1] - a[1]) * R * Math.cos(rad(a[0])), rad(b[0] - a[0]) * R];
const dist = (a: LatLon, b: LatLon) => Math.hypot(...local(a, b));
const bearing = (a: LatLon, b: LatLon) => { const [e, n] = local(a, b); return ((Math.atan2(e, n) * 180) / Math.PI + 360) % 360; };

/** A taxiway's letter as on its sign: "Taxiway C", "TWY C", "APRON TWY D" are C and D. */
/** A taxiway's designator ("Taxiway A10" is A10); a description instead ("Turning point", at Kalmar) is no name. */
export const taxiwayName = (ref: string | null) => {
  const name = ref ? ref.replace(/^(apron\s+)?(taxiway|taxibana|twy)\s+/i, '').trim().toUpperCase() : null;
  return name && /^[A-Z0-9]{1,4}$/.test(name) ? name : null;
};
/** A holding position's name without "HP": "HP LY" is LY. */
const holdName = (ref: string | null) => (ref ? ref.replace(/^(hp|holding\s+point)\s+/i, '').trim().toUpperCase() : null);

/** An apron's name as on the map: "Apron 4" and "4" are 4. */
const apronName = (ref: string | null) => (ref ? ref.replace(/^(apron|platta|stand)\s+/i, '').trim().toUpperCase() : null);

/**
 * Where to park at a field, when the map can't say: the apron light aircraft use first (suggested
 * after landing), then the others worth a chip, each with what it is.
 */
export const FIELD_APRONS: Record<string, Array<{ ref: string; label: string }>> = {
  ESOW: [{ ref: '4', label: 'GA' }, { ref: '2', label: 'flight museum' }],
};

/** The field's aprons for chips: the known ones first, with what they are, then the rest of those on the map. */
export function apronChoices(code: string, layout: AirportLayout): Array<{ ref: string; label: string | null }> {
  const onMap = fieldNames(layout).aprons;
  const known = (FIELD_APRONS[code.toUpperCase()] ?? []).filter(a => onMap.includes(a.ref));
  return [...known, ...onMap.filter(r => !known.some(k => k.ref === r)).map(ref => ({ ref, label: null }))];
}

/** Where to taxi after landing, as words: the field's usual apron when the map has it ("APRON 4"), else the nearest. */
export function arrivalApron(code: string, layout: AirportLayout | null): string {
  const first = layout ? apronChoices(code, layout)[0] : undefined;
  return first && FIELD_APRONS[code.toUpperCase()]?.some(a => a.ref === first.ref) ? `APRON ${first.ref}` : 'APRON';
}

/** The names a field's taxiways and holding positions go by, sorted as a person would (A, B, … W1, W2, … W10). */
export function fieldNames(layout: AirportLayout): { taxiways: string[]; holds: string[]; runways: string[]; aprons: string[] } {
  const sort = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });
  const uniq = (xs: Array<string | null>) => Array.from(new Set(xs.filter((x): x is string => !!x))).sort(sort);
  return {
    taxiways: uniq(layout.features.filter(f => f.kind === 'taxiway').map(f => taxiwayName(f.ref))),
    holds: uniq(layout.features.filter(f => f.kind === 'holding').map(f => holdName(f.ref))),
    runways: uniq(layout.features.filter(f => f.kind === 'runway').flatMap(f => (f.ref ?? '').split('/').map(s => s.trim().toUpperCase()))),
    aprons: uniq(layout.features.filter(f => f.kind === 'apron').map(f => apronName(f.ref))),
  };
}

const FILLER = new Set(['TAXI', 'VIA', 'TO', 'AND', 'THEN', 'ON', 'ONTO', 'INTO', 'OF', 'THE', 'LEFT', 'RIGHT', 'VACATE', 'CONTINUE', 'FOLLOW', 'EXPECT', 'REPORT']);
const APRON = /\b(APRON|STAND|PARKING|GA|PLATTA|FORPLATS)\b(?:\s+(\w+))?/;

/**
 * What a clearance as written says: "A E C holding point RWY 01", "via Y, Y4 to apron", "W2 via U, W".
 * The taxiways are the words that are the field's taxiways, in order; the destination a runway (after
 * "RWY"/"runway", or a lone designator like 01), a holding point by name, or the apron.
 */
export function parseClearance(text: string, layout: AirportLayout): TaxiClearance {
  const names = fieldNames(layout);
  const taxiways = new Set(names.taxiways), holds = new Set(names.holds), runways = new Set(names.runways);
  const upper = text.toUpperCase().replace(/[,;.→>]+/g, ' ').replace(/\s+/g, ' ').trim();
  // "Apron 4", "platta 4": that apron, when the field has one by that name; else the nearest.
  const apron = upper.match(APRON);
  const apronRef = apron?.[2] && names.aprons.includes(apron[2]) ? apron[2] : undefined;
  let to: TaxiDestination | null = apron ? (apronRef ? { kind: 'apron', ref: apronRef } : { kind: 'apron' }) : null;
  const words = (apron ? upper.replace(apron[0], apronRef ? ' ' : ` ${apron[2] ?? ''} `) : upper).split(' ').filter(Boolean);
  const via: string[] = [], unknown: string[] = [];
  let holdNext = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === 'RWY' || w === 'RUNWAY' || w === 'BANA') {
      const rwy = words[i + 1];
      if (rwy && /^\d{1,2}[LRC]?$/.test(rwy)) { to = { kind: 'runway', runway: rwy.padStart(2, '0') }; i++; }
      continue;
    }
    if (w === 'HP' || w === 'HOLD' || w === 'HOLDING' || w === 'POINT' || w === 'SHORT') { holdNext = true; continue; }
    if (FILLER.has(w)) continue;
    if (/^\d{1,2}[LRC]?$/.test(w) && runways.has(w.padStart(2, '0')) && !taxiways.has(w)) { to = { kind: 'runway', runway: w.padStart(2, '0') }; continue; }
    // A holding point by name: after "holding point", or one that isn't also a taxiway.
    if (holds.has(w) && (holdNext || !taxiways.has(w))) { to = { kind: 'hold', name: w }; holdNext = false; continue; }
    holdNext = false;
    if (taxiways.has(w)) { if (via[via.length - 1] !== w) via.push(w); continue; }
    unknown.push(w);
  }
  return { via, to, unknown };
}

// ---- The taxiways as a graph: the points of the map's ways, joined where ways share a point.

/** `runway`: along a runway, only to get off it (just landed) onto the first taxiway named. */
interface Edge { to: number; m: number; ref: string | null; runway?: boolean }
interface Graph { at: LatLon[]; edges: Edge[][] }

/** The graph's points at most this far apart along a taxiway, m. */
const STEP_M = 20;
const keyOf = (p: LatLon) => `${p[0].toFixed(7)},${p[1].toFixed(7)}`;

function graphOf(layout: AirportLayout): Graph {
  const index = new Map<string, number>();
  const at: LatLon[] = [], edges: Edge[][] = [];
  const node = (p: LatLon) => {
    const k = keyOf(p);
    let i = index.get(k);
    if (i === undefined) { i = at.length; index.set(k, i); at.push(p); edges.push([]); }
    return i;
  };
  layout.features.filter(f => (f.kind === 'taxiway' || f.kind === 'runway') && f.points.length >= 2).forEach(f => {
    const runway = f.kind === 'runway';
    const ref = runway ? `RWY ${f.ref ?? ''}`.trim() : taxiwayName(f.ref);
    for (let i = 0; i + 1 < f.points.length; i++) {
      // In pieces of at most STEP_M, so a holding point or a stop can be anywhere along a long straight.
      const p0 = f.points[i], p1 = f.points[i + 1];
      const steps = Math.max(1, Math.ceil(dist(p0, p1) / STEP_M));
      let prev = node(p0);
      for (let k = 1; k <= steps; k++) {
        const p: LatLon = k === steps ? p1 : [p0[0] + ((p1[0] - p0[0]) * k) / steps, p0[1] + ((p1[1] - p0[1]) * k) / steps];
        const next = node(p);
        if (next !== prev) {
          const m = dist(at[prev], p);
          edges[prev].push({ to: next, m, ref, runway });
          edges[next].push({ to: prev, m, ref, runway });
        }
        prev = next;
      }
    }
  });
  return { at, edges };
}

/** An unnamed link costs this many times its length: used to get from one named taxiway to the next, not as a short cut. */
const UNNAMED_COST = 4;
/** Getting onto the first taxiway from where the aircraft is (an apron, the runway) costs this many times the distance. */
const JOIN_COST = 6;
/** Joined no further than this beyond its nearest point, m. */
const JOIN_SLACK_M = 40;
/** Along other taxiways to get to the first one named: this many times the length (a little dearer than straight on it). */
const LEAD_COST = 1.5;
/** The aircraft this close to a taxiway or runway point is on it, m; from there, straight across costs this much a metre. */
const ON_PAVED_M = 30, GRASS_COST = 40;

function pointInPolygon(p: LatLon, poly: LatLon[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i], [yj, xj] = poly[j];
    if ((yi > p[0]) !== (yj > p[0]) && p[1] < ((xj - xi) * (p[0] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Nearest point on a polyline: where, and how far. */
function nearestOn(p: LatLon, line: LatLon[]): { at: LatLon; m: number; seg: number; t: number } | null {
  let best: { at: LatLon; m: number; seg: number; t: number } | null = null;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = local(p, line[i]), b = local(p, line[i + 1]);
    const d = [b[0] - a[0], b[1] - a[1]], len2 = d[0] ** 2 + d[1] ** 2;
    const t = len2 ? Math.max(0, Math.min(1, -(a[0] * d[0] + a[1] * d[1]) / len2)) : 0;
    const m = Math.hypot(a[0] + t * d[0], a[1] + t * d[1]);
    if (!best || m < best.m) {
      best = { at: [line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t], m, seg: i, t };
    }
  }
  return best;
}

/** The runway with this designator at one of its ends, and that end (its threshold). */
function runwayEnd(layout: AirportLayout, designator: string): { f: LayoutFeature; threshold: LatLon } | null {
  // Named so on the map, or one number off (see sameRunwayEnd).
  const way = layoutRunway(layout, designator);
  if (!way) return null;
  const { f } = way;
  const first = f.points[0], last = f.points[f.points.length - 1];
  // The threshold of 01 is the end a takeoff on 01 starts from: the runway runs ~010° from it.
  const h = parseInt(way.name, 10) * 10;
  const along = bearing(first, last);
  const forward = Math.abs((((along - h) % 360) + 540) % 360 - 180) <= 90;
  return { f, threshold: forward ? first : last };
}

/** Stop this far short of a runway's centre line where no holding position is mapped, m (beyond half its width). */
const HOLD_GUESS_M = 60;
/** A holding position mapped this near a runway's threshold is the one for a takeoff from there, m. */
const HOLD_NEAR_END_M = 300;

/**
 * The route for a clearance from where the aircraft is: along the taxiways in order (each one entered
 * where it meets the one before), to the destination. Null when the map can't join them up.
 */
export function taxiRoute(layout: AirportLayout, from: LatLon, clearance: TaxiClearance, options: RouteOptions = {}): TaxiRoute | null {
  const r = taxiwayRoute(layout, from, clearance, options);
  const to = clearance.to;
  // A small field (a grass strip with no taxiways mapped, or none to the runway's end): along the runway
  // to its threshold, as one backtracks there. Also when on the runway already, away from that end.
  if (to?.kind === 'runway' && clearance.via.length === 0 && (!r || r.lengthM < HERE_M)) {
    const rwy = runwayEnd(layout, to.runway);
    if (rwy && dist(from, rwy.threshold) > BACKTRACK_MIN_M) {
      const along = alongRunway(rwy.f, from, rwy.threshold);
      if (along) return { ...along, crosses: [], endName: `backtrack to RWY ${to.runway}`, holdGuessed: false, backtrack: true };
    }
  }
  // No apron on the map: towards the hangars (where small fields park), along the taxiways, or the runway.
  if (to?.kind === 'apron' && !to.ref && !r && !layout.features.some(f => f.kind === 'apron' && f.points.length >= 3)) {
    const hangars = layout.features.filter(f => f.kind === 'hangar' && f.points.length >= 3);
    if (hangars.length > 0) {
      const nearestHangar = (p: LatLon) => hangars.map(h => ({ h, near: nearestOn(p, h.points) })).filter(x => x.near)
        .sort((a, b) => (a.near?.m ?? 0) - (b.near?.m ?? 0))[0];
      const onTaxiways = taxiwayRoute({ ...layout, features: [...layout.features, ...hangars.map(h => ({ ...h, kind: 'apron' }))] }, from, clearance);
      // Only if the taxiways get there (with none, the search stops wherever it can).
      const reaches = (q: LatLon) => (nearestHangar(q)?.near?.m ?? Infinity) <= 40;
      if (onTaxiways && reaches(onTaxiways.points[onTaxiways.points.length - 1])) return { ...onTaxiways, endName: 'the hangars' };
      const runway = layout.features.filter(f => f.kind === 'runway' && f.points.length >= 2)
        .sort((a, b) => (nearestOn(from, a.points)?.m ?? Infinity) - (nearestOn(from, b.points)?.m ?? Infinity))[0];
      const target = runway ? nearestHangar(from) : undefined;
      if (runway && target?.near) {
        // Off the runway where it passes nearest the hangars, to their edge.
        const off = nearestOn(target.near.at, runway.points);
        const along = off ? alongRunway(runway, from, off.at) : null;
        if (along && off) {
          const edge = nearestOn(off.at, target.h.points)?.at ?? target.near.at;
          const points = [...along.points, edge];
          return { points, refs: [...along.refs, null], lengthM: along.lengthM + dist(off.at, edge), crosses: [], endName: 'the hangars', holdGuessed: false };
        }
      }
    }
  }
  return r;
}

/** A route shorter than this is no route: the aircraft is there, m. */
export const HERE_M = 15;
/** Backtracked only when the threshold is further than this, m. */
const BACKTRACK_MIN_M = 60;

/** From where the aircraft is onto a runway (straight to its centre line) and along it to `to` (a point on it). */
function alongRunway(f: LayoutFeature, from: LatLon, to: LatLon): { points: LatLon[]; refs: Array<string | null>; lengthM: number } | null {
  const a = nearestOn(from, f.points), b = nearestOn(to, f.points);
  if (!a || !b) return null;
  const ref = `RWY ${f.ref ?? ''}`.trim();
  const pos = (n: { seg: number; t: number }) => n.seg + n.t;
  const line: LatLon[] = [a.at];
  if (pos(a) < pos(b)) for (let k = a.seg + 1; k <= b.seg; k++) line.push(f.points[k]);
  else for (let k = a.seg; k > b.seg; k--) line.push(f.points[k]);
  line.push(b.at);
  const onto = dist(from, a.at) > 3;
  const points: LatLon[] = onto ? [from, ...line] : line;
  // One a piece (points[k] to points[k + 1]): onto the runway off it, then along it.
  const refs: Array<string | null> = points.slice(1).map((_, k) => (onto && k === 0 ? null : ref));
  const lengthM = points.slice(1).reduce((t, p, k) => t + dist(points[k], p), 0);
  return { points, refs, lengthM };
}

export interface RouteOptions {
  /** After the last taxiway named, on along any to the destination: for suggesting the rest of a clearance. */
  open?: boolean;
  /** Which way the aircraft is rolling (just landed): along the runway the other way costs RUNWAY_BACK times more. */
  trackDeg?: number | null;
}

const RUNWAY_BACK = 10;

/** Off the runway along it when no taxiway is named (just landed): this many times its length, so the first exit that serves is taken. */
const RUNWAY_COST = 3;

/** Along the taxiways (see taxiRoute). */
function taxiwayRoute(layout: AirportLayout, from: LatLon, clearance: TaxiClearance, options: RouteOptions = {}): TaxiRoute | null {
  const g = graphOf(layout);
  const via = clearance.via;
  if (g.at.length === 0) return null;
  // Layers: on the i-th taxiway of the clearance. The last layer is where it can end.
  // Layer 0: getting onto the first taxiway named, along any (from the runway just landed on, say);
  // layer j: on the j-th taxiway named; open, one more: along any after the last. Without any named,
  // one layer: any taxiway.
  const open = !!options.open && via.length > 0;
  const layers = via.length ? via.length + 1 + (open ? 1 : 0) : 1;
  const n = g.at.length;
  const cost = new Float64Array(n * layers).fill(Infinity);
  const prev = new Int32Array(n * layers).fill(-1);
  const anyLayer = (layer: number) => via.length === 0 || layer === 0 || layer > via.length;
  const allowed = (ref: string | null, layer: number) => ref == null || anyLayer(layer) || ref === via[layer - 1];
  // On the runway (just landed), with no taxiway named: along it to an exit, but not when going to a
  // runway (that's a backtrack: see taxiRoute).
  const onRunway = layout.features.some(f => f.kind === 'runway' && f.points.length >= 2
    && (nearestOn(from, f.points)?.m ?? Infinity) <= (f.widthM ?? 30) / 2 + 10);
  const offRunway = via.length === 0 && onRunway && clearance.to?.kind !== 'runway';
  const usable = (e: Edge, layer: number) => (e.runway ? (layer === 0 && via.length > 0) || offRunway : allowed(e.ref, layer));
  // Start: onto any point of the first taxiway (or any taxiway with none named), the nearer the better.
  const startOn = (i: number) => via.length === 0 || g.edges[i].some(e => e.ref === via[0]);
  const queue: Array<[number, number]> = [];
  // Onto the first taxiway where it is nearest (or a little either side of there), straight from where
  // the aircraft is; or onto whichever taxiway is nearest, to follow it to the first one named.
  const near = (ok: (i: number) => boolean) => {
    let d = Infinity;
    for (let i = 0; i < n; i++) if (ok(i)) d = Math.min(d, dist(from, g.at[i]));
    return d;
  };
  const start = (ok: (i: number) => boolean, layer: number) => {
    const d0 = near(ok);
    for (let i = 0; i < n; i++) {
      if (!ok(i) || dist(from, g.at[i]) > d0 + JOIN_SLACK_M) continue;
      const s0 = layer * n + i, d = dist(from, g.at[i]);
      // Already on the paved ways: more than a few metres straight off them is across the grass.
      cost[s0] = onPaved && d > ON_PAVED_M ? ON_PAVED_M * JOIN_COST + (d - ON_PAVED_M) * GRASS_COST : d * JOIN_COST;
      queue.push([cost[s0], s0]);
    }
  };
  const onPaved = near(() => true) <= ON_PAVED_M;
  start(startOn, via.length ? 1 : 0);
  if (via.length) start(() => true, 0);
  if (queue.length === 0) return null;
  // Dijkstra, with a binary heap of [cost, state].
  const done = new Uint8Array(n * layers);
  const heap: Array<[number, number]> = [];
  const push = (item: [number, number]) => {
    heap.push(item);
    for (let k = heap.length - 1; k > 0;) {
      const up = (k - 1) >> 1;
      if (heap[up][0] <= heap[k][0]) break;
      [heap[up], heap[k]] = [heap[k], heap[up]];
      k = up;
    }
  };
  const pop = () => {
    const top = heap[0], end = heap.pop() as [number, number];
    if (heap.length) {
      heap[0] = end;
      for (let k = 0; ;) {
        const l = 2 * k + 1, r = l + 1;
        let m = k;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return { c: top[0], s: top[1] };
  };
  queue.forEach(push);
  while (heap.length) {
    const { c, s } = pop();
    if (done[s] || c > cost[s]) continue;
    done[s] = 1;
    const i = s % n, layer = Math.floor(s / n);
    const relax = (t: number, add: number) => {
      if (c + add < cost[t]) { cost[t] = c + add; prev[t] = s; push([cost[t], t]); }
    };
    for (const e of g.edges[i]) {
      if (!usable(e, layer)) continue;
      let k = e.runway && via.length === 0 ? RUNWAY_COST : layer === 0 && via.length ? LEAD_COST : e.ref == null ? UNNAMED_COST : 1;
      // Rolling one way along the runway: turning back on it is a backtrack, the last thing to suggest.
      if (e.runway && options.trackDeg != null) {
        const turn = Math.abs((((bearing(g.at[i], g.at[e.to]) - options.trackDeg) % 360) + 540) % 360 - 180);
        if (turn > 90) k *= RUNWAY_BACK;
      }
      relax(layer * n + e.to, e.m * k);
    }
    // On to the next taxiway where this point is on it; or, open, on along any from anywhere on the last.
    if (layer + 1 < layers && (layer === via.length || g.edges[i].some(e => e.ref === via[layer]))) relax((layer + 1) * n + i, 0);
  }

  // Where to end: a cost for each point of the last layer, the cheapest reached wins.
  const last = (layers - 1) * n;
  // On the last taxiway named; or at a holding position on an unnamed link off it (the way on to a
  // runway's end, at Västerås, has no name on the map).
  const holdPoints = layout.features.filter(f => f.kind === 'holding').flatMap(f => f.points);
  const atMappedHold = (i: number) => g.edges[i].some(e => e.ref == null) && holdPoints.some(p => dist(g.at[i], p) <= STEP_M);
  const reachable = (i: number) => Number.isFinite(cost[last + i])
    && (via.length === 0 || open || g.edges[i].some(e => e.ref === via[via.length - 1]) || (clearance.to?.kind !== 'apron' && atMappedHold(i)));
  let end = -1, endName = 'the end of ' + (via[via.length - 1] ?? 'the taxiway');
  let stopAt: LatLon | null = null, holdGuessed = false;
  const pick = (score: (i: number) => number) => {
    let best = -1, bestScore = Infinity;
    for (let i = 0; i < n; i++) {
      if (!reachable(i)) continue;
      const v = score(i);
      if (v < bestScore) { bestScore = v; best = i; }
    }
    return best;
  };
  const to = clearance.to;
  const holdings = layout.features.filter(f => f.kind === 'holding' && f.points.length > 0);
  const holdAt = (f: LayoutFeature): LatLon => (f.points.length === 1 ? f.points[0]
    : [f.points.reduce((s, p) => s + p[0], 0) / f.points.length, f.points.reduce((s, p) => s + p[1], 0) / f.points.length]);
  if (to?.kind === 'hold') {
    const h = holdings.find(f => holdName(f.ref) === to.name);
    if (!h) return null;
    const p = holdAt(h);
    end = pick(i => cost[last + i] * 0.05 + dist(g.at[i], p) * 10);
    stopAt = p;
    endName = `holding point ${to.name}`;
  } else if (to?.kind === 'runway') {
    const rwy = runwayEnd(layout, to.runway);
    if (!rwy) return null;
    // Where the last taxiway reaches the runway, the one nearest its threshold.
    const toRunway = (i: number) => nearestOn(g.at[i], rwy.f.points)?.m ?? Infinity;
    // Or at a holding position mapped near its threshold (Västerås's are beyond the runway's ends): there, first.
    const holdsNear = holdings.map(holdAt).filter(p => dist(p, rwy.threshold) <= HOLD_NEAR_END_M);
    const atHold = (i: number) => holdsNear.some(p => dist(g.at[i], p) <= STEP_M);
    end = pick(i => (atHold(i) ? -HOLD_NEAR_END_M : toRunway(i) < (rwy.f.widthM ?? 30) / 2 + 15 ? 0 : 1e6 + toRunway(i) * 100)
      + dist(g.at[i], rwy.threshold) + cost[last + i] * 0.05);
    endName = `holding point RWY ${to.runway}`;
  } else if (to?.kind === 'apron') {
    const all = layout.features.filter(f => f.kind === 'apron' && f.points.length >= 3);
    const aprons = to.ref ? all.filter(f => apronName(f.ref) === to.ref) : all;
    const toApron = (p: LatLon) => Math.min(...aprons.map(a => (pointInPolygon(p, a.points) ? 0 : nearestOn(p, a.points)?.m ?? Infinity)));
    if (aprons.length === 0) return null;
    end = pick(i => cost[last + i] + toApron(g.at[i]) * 20);
    endName = to.ref ? `apron ${to.ref}` : 'the apron';
  } else {
    end = pick(i => -cost[last + i]);
  }
  if (end < 0) return null;

  // Back along the way it was reached.
  const nodes: number[] = [], layerOf: number[] = [];
  for (let s = last + end; s >= 0; s = prev[s]) {
    const i = s % n;
    if (nodes[0] !== i) { nodes.unshift(i); layerOf.unshift(Math.floor(s / n)); }
  }
  let points: LatLon[] = [from, ...nodes.map(i => g.at[i])];
  let refs: Array<string | null> = [null];
  for (let k = 0; k + 1 < nodes.length; k++) {
    const e = g.edges[nodes[k]].find(x => x.to === nodes[k + 1] && usable(x, layerOf[k + 1]))
      ?? g.edges[nodes[k]].find(x => x.to === nodes[k + 1]);
    refs.push(e?.ref ?? null);
  }

  // Stopping short: at the named holding point, or the one mapped on the way in to the runway, or well short of it.
  let cutM: number | null = null;
  const total = points.slice(1).reduce((t, p, k) => t + dist(points[k], p), 0);
  /** Metres along the route to its nearest point to p, looking only at its last `withinM`. */
  const alongTo = (p: LatLon, withinM: number) => {
    let best: { m: number; along: number } | null = null, before = 0;
    for (let k = 0; k + 1 < points.length; k++) {
      const seg = dist(points[k], points[k + 1]);
      if (before + seg >= total - withinM) {
        const near = nearestOn(p, [points[k], points[k + 1]]);
        if (near && (!best || near.m < best.m)) best = { m: near.m, along: before + near.t * seg };
      }
      before += seg;
    }
    return best;
  };
  if (to?.kind === 'runway') {
    const rwy = runwayEnd(layout, to.runway) as { f: LayoutFeature; threshold: LatLon };
    const mapped = holdings.map(h => alongTo(holdAt(h), 250)).filter((x): x is { m: number; along: number } => !!x && x.m < 25)
      .sort((a, b) => b.along - a.along)[0];
    if (mapped) cutM = mapped.along;
    else {
      holdGuessed = true;
      cutM = Math.max(0, total - ((rwy.f.widthM ?? 30) / 2 + HOLD_GUESS_M));
    }
  } else if (stopAt) {
    const near = alongTo(stopAt, 400);
    if (near) cutM = near.along;
  }
  if (cutM != null) ({ points, refs } = cutAt(points, refs, cutM));
  // A named holding point just past the last point of the graph: on to it.
  if (to?.kind === 'hold' && stopAt && dist(points[points.length - 1], stopAt) <= STEP_M) {
    points = [...points, stopAt];
    refs = [...refs, refs[refs.length - 1] ?? null];
  }
  // Crossing a runway: off it on one side, then off it on the other (the points on it, rolling along
  // it after landing say, left out; so is anywhere beyond its ends).
  const crossed: string[] = [];
  const runways = layout.features.filter(f => f.kind === 'runway' && f.points.length >= 2);
  const sideOf = (r: LayoutFeature, p: LatLon): -1 | 0 | 1 => {
    const near = nearestOn(p, r.points);
    if (!near || near.m <= (r.widthM ?? 30) / 2 + 5) return 0;
    const a = r.points[near.seg], b = r.points[near.seg + 1];
    // Beyond an end: neither side.
    if ((near.seg === 0 && near.t <= 0) || (near.seg === r.points.length - 2 && near.t >= 1)) return 0;
    const [bx, by] = local(a, b), [px, py] = local(a, p);
    return bx * py - by * px > 0 ? 1 : -1;
  };
  for (const r of runways) {
    let side: -1 | 0 | 1 = 0;
    for (let k = 0; k < points.length; k++) {
      // Densely enough that a turn round the runway's end isn't missed.
      const steps = k === 0 ? 1 : Math.max(1, Math.ceil(dist(points[k - 1], points[k]) / 10));
      for (let q = 1; q <= steps; q++) {
        const p: LatLon = k === 0 ? points[0] : [points[k - 1][0] + ((points[k][0] - points[k - 1][0]) * q) / steps, points[k - 1][1] + ((points[k][1] - points[k - 1][1]) * q) / steps];
        const now = sideOf(r, p);
        if (now !== 0 && side !== 0 && now !== side && r.ref) crossed.push(r.ref);
        if (now !== 0) side = now;
      }
    }
  }
  const lengthM = points.slice(1).reduce((s, p, k) => s + dist(points[k], p), 0);
  return { points, refs, lengthM, crosses: crossed, endName, holdGuessed };
}

/** The route up to this far along it. */
function cutAt(points: LatLon[], refs: Array<string | null>, m: number): { points: LatLon[]; refs: Array<string | null> } {
  let left = m;
  for (let k = 0; k + 1 < points.length; k++) {
    const seg = dist(points[k], points[k + 1]);
    if (left <= seg) {
      const t = seg ? left / seg : 0;
      const at: LatLon = [points[k][0] + (points[k + 1][0] - points[k][0]) * t, points[k][1] + (points[k + 1][1] - points[k][1]) * t];
      return { points: [...points.slice(0, k + 1), at], refs: refs.slice(0, k + 1) };
    }
    left -= seg;
  }
  return { points, refs };
}

export interface TaxiProgress {
  /** Metres along the route to the aircraft's nearest point on it, and how far off it is. */
  alongM: number;
  offM: number;
  toGoM: number;
  /** The next turn onto another taxiway: which, which way, how far. Null on the last one. */
  next: { ref: string; turn: 'left' | 'right' | 'straight'; inM: number } | null;
}

/** Where the aircraft is along the route, and what comes next. */
export function taxiProgress(route: TaxiRoute, at: LatLon): TaxiProgress {
  const near = nearestOn(at, route.points);
  let alongM = 0;
  for (let k = 0; near && k < near.seg; k++) alongM += dist(route.points[k], route.points[k + 1]);
  if (near) alongM += dist(route.points[near.seg], near.at);
  const seg = near?.seg ?? 0;
  let next: TaxiProgress['next'] = null;
  let inM = near ? dist(near.at, route.points[seg + 1] ?? near.at) : 0;
  const here = route.refs[seg] ?? null;
  for (let k = seg + 1; k < route.refs.length; k++) {
    const ref = route.refs[k];
    if (ref && ref !== here) {
      const a = route.points[Math.max(0, k - 1)], b = route.points[k], c = route.points[k + 1];
      const d = ((((bearing(b, c) - bearing(a, b)) % 360) + 540) % 360) - 180;
      next = { ref, turn: Math.abs(d) < 25 ? 'straight' : d > 0 ? 'right' : 'left', inM };
      break;
    }
    inM += dist(route.points[k], route.points[k + 1]);
  }
  return { alongM, offM: near?.m ?? 0, toGoM: Math.max(0, route.lengthM - alongM), next };
}

/**
 * The route as seen from the cockpit on the ground, in the horizon's degrees (right of the track,
 * above the horizontal): from the eye `eyeFt` above the ground, the parts ahead, in pieces where it
 * goes out of the picture. Out to `farM`.
 */
export function taxiSeen(route: TaxiRoute, eye: { lat: number; lon: number; trackDeg: number }, eyeFt = 7, farM = 1500): Array<Array<[number, number]>> {
  const h = eyeFt * 0.3048;
  const from: LatLon = [eye.lat, eye.lon];
  const pieces: Array<Array<[number, number]>> = [];
  let piece: Array<[number, number]> = [];
  const see = (p: LatLon) => {
    const [e, n] = local(from, p);
    const d = Math.hypot(e, n);
    const off = ((((Math.atan2(e, n) * 180) / Math.PI - eye.trackDeg) % 360) + 540) % 360 - 180;
    if (d < 3 || d > farM || Math.abs(off) > 70) return null;
    return [off, -(Math.atan2(h, d) * 180) / Math.PI] as [number, number];
  };
  for (let k = 0; k + 1 < route.points.length; k++) {
    const a = route.points[k], b = route.points[k + 1];
    const steps = Math.max(1, Math.ceil(dist(a, b) / 8));
    for (let s = k === 0 ? 0 : 1; s <= steps; s++) {
      const p: LatLon = [a[0] + ((b[0] - a[0]) * s) / steps, a[1] + ((b[1] - a[1]) * s) / steps];
      const v = see(p);
      if (v) piece.push(v);
      else if (piece.length) { if (piece.length > 1) pieces.push(piece); piece = []; }
    }
  }
  if (piece.length > 1) pieces.push(piece);
  return pieces;
}

/**
 * A clearance as a tower might give it, for the demo: the shortest way along the field's named
 * taxiways from here to the apron (or a runway's holding point), as the taxiways it uses in order
 * ("C Y3 APRON", "A B HP RWY 19"). Null when none gets there.
 */
export function demoClearance(layout: AirportLayout, from: LatLon, to: TaxiDestination = { kind: 'apron' }): string | null {
  const named = (r: TaxiRoute) => r.refs.filter((x): x is string => !!x && !x.startsWith('RWY'))
    .filter((x, i, all) => x !== all[i - 1]);
  // To a named apron: only a route that gets there (within a few metres of it), not one that stops short.
  const target = to.kind === 'apron' && to.ref
    ? layout.features.filter(f => f.kind === 'apron' && f.points.length >= 3 && apronName(f.ref) === to.ref) : null;
  const gets = (r: TaxiRoute) => {
    if (!target) return true;
    const end = r.points[r.points.length - 1];
    return target.some(a => pointInPolygon(end, a.points) || (nearestOn(end, a.points)?.m ?? Infinity) <= 40);
  };
  const names = fieldNames(layout).taxiways;
  let best: { r: TaxiRoute; via: string[] } | null = null;
  const tryVia = (via: string[]) => {
    const r = taxiRoute(layout, from, { via, to, unknown: [] });
    const said = r ? named(r) : [];
    if (r && r.lengthM > 30 && said.length && gets(r) && (!best || r.lengthM < best.r.lengthM)) best = { r, via: said };
  };
  names.forEach(t => tryVia([t]));
  // None of one taxiway gets there: two.
  if (!best && target) names.forEach(a => names.forEach(b => { if (a !== b) tryVia([a, b]); }));
  if (!best) return null;
  const end = to.kind === 'runway' ? `HP RWY ${to.runway}` : to.kind === 'hold' ? `HP ${to.name}` : to.ref ? `APRON ${to.ref}` : 'APRON';
  return `${(best as { via: string[] }).via.join(' ')} ${end}`;
}

/**
 * Where the demo stands before taxiing out: on the apron of that name (the stand of the video, "4"),
 * else the apron nearest `near` (the takeoff runway's end), at the taxiway line on it nearest its middle
 * (or its middle, with none). Null when the field has no apron mapped.
 */
export function demoParking(layout: AirportLayout, near: LatLon, apronRef?: string | null): LatLon | null {
  const aprons = layout.features.filter(f => f.kind === 'apron' && f.points.length >= 3);
  if (aprons.length === 0) return null;
  const named = apronRef ? aprons.find(a => apronName(a.ref) === apronRef.trim().toUpperCase()) : undefined;
  const apron = named ?? aprons.reduce((a, b) => ((nearestOn(near, a.points)?.m ?? Infinity) <= (nearestOn(near, b.points)?.m ?? Infinity) ? a : b));
  const ring = apron.points as LatLon[];
  const middle: LatLon = [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length];
  const lines = layout.features.filter(f => f.kind === 'taxiway').flatMap(f => f.points as LatLon[]).filter(p => pointInPolygon(p, ring));
  return lines.length ? lines.reduce((a, b) => (dist(a, middle) <= dist(b, middle) ? a : b)) : middle;
}

// ---- Suggesting a clearance, and putting what's tapped where it fits.

/** Runs shorter than this along a taxiway are crossing it at a junction, not taxiing on it, m. */
const CROSSING_M = 12;

/** The taxiways a route is on, in order, as a clearance names them (no runway, no unnamed links, no mere crossings). */
export function namedVia(route: TaxiRoute): string[] {
  const runs: Array<{ ref: string; m: number }> = [];
  route.refs.forEach((ref, k) => {
    if (!ref || ref.startsWith('RWY')) return;
    const m = dist(route.points[k], route.points[k + 1]);
    const last = runs[runs.length - 1];
    if (last?.ref === ref) last.m += m; else runs.push({ ref, m });
  });
  const kept = runs.filter(r => r.m >= CROSSING_M || runs.length === 1).map(r => r.ref);
  return kept.filter((r, i) => r !== kept[i - 1]);
}

/** Whether a route gets where the clearance says: onto (or right by) the apron, to the holding point, short of the runway. */
export function reaches(layout: AirportLayout, route: TaxiRoute, to: TaxiDestination | null): boolean {
  if (!to) return true;
  const end = route.points[route.points.length - 1];
  if (to.kind === 'apron') {
    const aprons = layout.features.filter(f => (f.kind === 'apron' || (!to.ref && f.kind === 'hangar')) && f.points.length >= 3
      && (!to.ref || apronName(f.ref) === to.ref));
    return aprons.some(a => pointInPolygon(end, a.points) || (nearestOn(end, a.points)?.m ?? Infinity) <= 40);
  }
  if (to.kind === 'hold') {
    const h = layout.features.find(f => f.kind === 'holding' && holdName(f.ref) === to.name);
    return !!h && h.points.some(p => dist(p, end) <= 30);
  }
  if (route.backtrack) return true;
  const rwy = runwayEnd(layout, to.runway);
  // Short of the runway, or at a holding position mapped on the way to it (beyond its end, at Västerås).
  const atHold = layout.features.some(f => f.kind === 'holding' && f.points.some(p => dist(p, end) <= 30));
  return !!rwy && (atHold || (nearestOn(end, rwy.f.points)?.m ?? Infinity) <= (rwy.f.widthM ?? 30) / 2 + HOLD_GUESS_M + 40);
}

export interface Suggestion {
  /** The whole clearance's taxiways, in order: those given, with what's missing added where it goes. */
  via: string[];
  /** Of those, the ones not given. */
  added: string[];
  route: TaxiRoute;
}

/**
 * The way to the destination along the taxiways given (in their order) and on along any other where
 * they don't get there: the shortest, named as a clearance would be. Null without a destination, or
 * when none gets there.
 */
export function suggestClearance(layout: AirportLayout, from: LatLon, clearance: TaxiClearance, options: RouteOptions = {}): Suggestion | null {
  if (!clearance.to) return null;
  // As given, when that gets there (with any taxiway it takes to get onto the first); else on along others.
  const given = clearance.via.length ? taxiRoute(layout, from, clearance, options) : null;
  const open = given && reaches(layout, given, clearance.to) ? given : taxiRoute(layout, from, clearance, { ...options, open: true });
  if (!open || !reaches(layout, open, clearance.to)) return null;
  const via = namedVia(open);
  // The ones given are in it, in their order; the rest are the suggestion.
  let k = 0;
  const added = via.filter(t => {
    if (k < clearance.via.length && t === clearance.via[k]) { k++; return false; }
    return true;
  });
  if (k < clearance.via.length) return null; // the shortest way skips one given: not this
  const route = taxiRoute(layout, from, { ...clearance, via }, options);
  return route && reaches(layout, route, clearance.to) ? { via, added, route } : { via, added, route: open };
}

/**
 * Where a taxiway tapped goes in the clearance: at the place in the order that makes the way there
 * work and shortest (one forgotten in the middle goes in the middle); at the end when nowhere is better.
 */
export function placeTaxiway(layout: AirportLayout, from: LatLon, clearance: TaxiClearance, taxiway: string, options: RouteOptions = {}): string[] {
  const via = clearance.via;
  let best: { via: string[]; score: number } = { via: [...via, taxiway], score: Infinity };
  for (let i = via.length; i >= 0; i--) {
    const next = [...via.slice(0, i), taxiway, ...via.slice(i)];
    if (next.some((t, j) => t === next[j - 1])) continue;
    const r = taxiRoute(layout, from, { ...clearance, via: next }, options);
    if (!r) continue;
    // Getting there first, then the shortest; the end of the list when it's no worse.
    const score = (reaches(layout, r, clearance.to) ? 0 : 1e7) + r.lengthM;
    if (score < best.score - 1) best = { via: next, score };
  }
  return best.via;
}

/** A clearance as words again, taxiways then where to ("B A APRON 4"). */
export function clearanceWords(via: string[], to: TaxiDestination | null): string {
  const end = !to ? '' : to.kind === 'runway' ? `HP RWY ${to.runway}` : to.kind === 'hold' ? `HP ${to.name}` : to.ref ? `APRON ${to.ref}` : 'APRON';
  return [...via, end].filter(Boolean).join(' ');
}

/** The field's taxiways by how far each is from here, nearest first, m. */
export function taxiwaysByDistance(layout: AirportLayout, from: LatLon): Array<{ name: string; m: number }> {
  const near = new Map<string, number>();
  layout.features.filter(f => f.kind === 'taxiway' && f.points.length >= 2).forEach(f => {
    const name = taxiwayName(f.ref);
    const m = nearestOn(from, f.points)?.m;
    if (name && m != null && m < (near.get(name) ?? Infinity)) near.set(name, m);
  });
  return Array.from(near, ([name, m]) => ({ name, m })).sort((a, b) => a.m - b.m);
}

// ---- From the holding point onto the runway.

export interface LineUp {
  /** From the holding point along the taxiway onto the runway's centre line, then down it the way of the takeoff to its far end. */
  points: LatLon[];
  /** Where it gets onto the centre line. */
  entry: LatLon;
  /** Onto it part of the way along (an intersection), not at its threshold. */
  intersection: boolean;
}

/** The way onto the runway from a holding point no further than this from it, m. */
const LINE_UP_MAX_M = 400;

/**
 * Where to go when cleared to line up: from the holding point along the taxiway (or link) that leads on
 * to the runway, to its centre line, then along it in the direction of the takeoff. Null when the
 * runway isn't on the map, or nothing leads onto it from there.
 */
export function lineUp(layout: AirportLayout, from: LatLon, runway: string): LineUp | null {
  const rwy = runwayEnd(layout, runway);
  if (!rwy) return null;
  const line = rwy.f.points as LatLon[];
  const half = (rwy.f.widthM ?? 30) / 2;
  const toLine = (p: LatLon) => nearestOn(p, line)?.m ?? Infinity;
  const g = graphOf(layout);
  const n = g.at.length;
  // Shortest along the taxiways (not the runway itself) from the holding point to a point on the runway.
  const cost = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), done = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const d = dist(from, g.at[i]);
    if (d <= STEP_M) cost[i] = d;
  }
  let reached = -1;
  for (;;) {
    let i = -1;
    for (let k = 0; k < n; k++) if (!done[k] && cost[k] < Infinity && (i < 0 || cost[k] < cost[i])) i = k;
    if (i < 0 || cost[i] > LINE_UP_MAX_M) break;
    done[i] = 1;
    if (toLine(g.at[i]) <= half + 5) { reached = i; break; }
    for (const e of g.edges[i]) {
      if (e.runway || done[e.to]) continue;
      if (cost[i] + e.m < cost[e.to]) { cost[e.to] = cost[i] + e.m; prev[e.to] = i; }
    }
  }
  const path: LatLon[] = [from];
  if (reached >= 0) {
    const nodes: number[] = [];
    for (let i = reached; i >= 0; i = prev[i]) nodes.unshift(i);
    path.push(...nodes.map(i => g.at[i]));
  } else if (toLine(from) > LINE_UP_MAX_M / 2) {
    return null;
  }
  const onto = nearestOn(path[path.length - 1], line);
  if (!onto) return null;
  // Down the runway the way of the takeoff: towards the end that isn't the threshold.
  const far = dist(line[0], rwy.threshold) < dist(line[line.length - 1], rwy.threshold) ? line[line.length - 1] : line[0];
  const along = alongRunway(rwy.f, onto.at, far);
  const points = [...path, ...(along ? along.points : [onto.at, far])].filter((p, i, all) => i === 0 || dist(p, all[i - 1]) > 0.5);
  return { points, entry: onto.at, intersection: dist(onto.at, rwy.threshold) > 150 };
}

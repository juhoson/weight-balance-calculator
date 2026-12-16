/**
 * The end of the route: not the airfield's reference point but the threshold of the runway to land
 * on, reached the way a field is flown into. At a field without a control zone that is the
 * standard circuit join (45° onto the middle of the downwind, on the circuit's side, then base and
 * final); in a control zone ATC says how to join, so the plan is a straight final of 3 NM, flown as
 * cleared. The runway is the one into the wind (the arrival's METAR), else the one most in line
 * with the way the route comes in; the pilot can choose another.
 */
import type { AirportInfo, AirspaceView, Metar, Runway } from '../types/route';
import { type AirportLayout, layoutRunway, runwayEnds as layoutRunwayEnds } from './airportLayout';
import { airspacesHere } from './navigation';
import { courseDeg, distanceNm } from './openMeteo';
import { runwayWinds, seasonalRunways } from './wind';

type At = { lat: number; lon: number };

export interface RunwayEnd {
  runway: string;
  /** True heading of the landing direction. */
  headingDeg: number;
  lengthFt: number | null;
  /** The end's threshold, when the runway data has it. */
  at?: At | null;
}

export interface LandingRunway extends RunwayEnd {
  /** Why this one: into the wind, in line with the way in (no wind reported), or the pilot's. */
  by: 'wind' | 'course' | 'chosen';
}

export type CircuitSide = 'LEFT' | 'RIGHT';

export interface ArrivalPoint extends At {
  /** Short, for the map: "Downwind 19". */
  label: string;
}

export interface ArrivalPlan {
  landing: LandingRunway;
  side: CircuitSide;
  /** The side is the field's own (openAIP); false: the standard left, none being known. */
  sidePublished?: boolean;
  /** circuit: the standard join (no control zone); final: as cleared, planned as a straight final. */
  kind: 'circuit' | 'final';
  /** From the join to the threshold, which is the last. */
  points: ArrivalPoint[];
}

/** The circuit's width (downwind abeam the runway) and its final, NM: a light aircraft's. */
const CIRCUIT_WIDTH_NM = 0.8;
const FINAL_NM = 1;

/**
 * Fields' own circuits where the app knows them (openAIP has only the side): the circuit altitude
 * (ft AMSL), and where it differs from a light aircraft's, its width and final. joinNearest: joined
 * at the start of the downwind or on base, whichever the way in reaches first, not by the 45° join
 * from outside the circuit (Johannisberg's would be over Enhagen or Barkarö).
 */
interface LocalCircuit { altitudeFt: number; widthNm?: number; finalNm?: number; joinNearest?: boolean }
const LOCAL_CIRCUITS: Record<string, LocalCircuit> = {
  // A pilot's word (16 Dec 2026): 700 ft, flown north of Enhagen; in from the west south of Örtagården.
  ESSX: { altitudeFt: 700, widthNm: 0.4, finalNm: 0.5, joinNearest: true },
  ESOW: { altitudeFt: 1000 },
};
const localCircuit = (code: string | null | undefined): LocalCircuit | null => LOCAL_CIRCUITS[(code ?? '').toUpperCase()] ?? null;

/** The circuit altitude, ft AMSL: the field's own where known (known), else the standard height over it. */
export function circuitAltitude(field: { code?: string | null; elevationFt?: number | null }): { ft: number; known: boolean } {
  const own = localCircuit(field.code);
  return own ? { ft: own.altitudeFt, known: true } : { ft: (field.elevationFt ?? 0) + STANDARD_CIRCUIT_AGL_FT, known: false };
}
/** In a control zone: planned as a final this long. */
const CONTROLLED_FINAL_NM = 3;
const FT_PER_NM = 6076.12;

const angle = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** A point `nm` from `from` on a true heading (flat over a few NM). */
export function ahead(from: At, headingDeg: number, nm: number): At {
  const r = (headingDeg * Math.PI) / 180;
  return { lat: from.lat + (nm * Math.cos(r)) / 60, lon: from.lon + (nm * Math.sin(r)) / (60 * Math.cos((from.lat * Math.PI) / 180)) };
}

/** The runway ends that can be landed on (headings known, not helipads, not closed for the season). */
export function landingOptions(arr: AirportInfo, date = new Date()): RunwayEnd[] {
  return seasonalRunways(arr.runways ?? [], date, arr.lat).usable.flatMap(r =>
    ([[r.le, r.leHeadingTrue], [r.he, r.heHeadingTrue]] as Array<[string, number | null]>)
      .filter(([name, h]) => !!name && !name.startsWith('H') && h != null)
      .map(([runway, h]) => ({ runway, headingDeg: h as number, lengthFt: r.lengthFt, at: endAt(r, runway) })));
}

/**
 * The runway to land on: into the wind when the METAR gives one with a headwind, else the one
 * most in line with the way in (from `inbound`, the last point before the field). `chosen`, when
 * one of the options, wins.
 */
export function landingRunway(arr: AirportInfo, metar: Metar | null, inbound: At, chosen?: string | null, date = new Date()): LandingRunway | null {
  const options = landingOptions(arr, date);
  if (options.length === 0) return null;
  const pick = options.find(o => o.runway === chosen);
  if (pick) return { ...pick, by: 'chosen' };
  const wind = runwayWinds(metar, seasonalRunways(arr.runways ?? [], date, arr.lat).usable)[0];
  const into = wind && wind.headwindKt >= 0 ? options.find(o => o.runway === wind.runway) : null;
  if (into) return { ...into, by: 'wind' };
  const course = courseDeg(inbound.lat, inbound.lon, arr.lat, arr.lon);
  const best = [...options].sort((a, b) => angle(a.headingDeg, course) - angle(b.headingDeg, course))[0];
  return { ...best, by: 'course' };
}

/** Where a runway end's threshold is, when the runway data has it. */
export function endAt(r: Runway, runway: string): At | null {
  const [lat, lon] = runway === r.le ? [r.leLat, r.leLon] : runway === r.he ? [r.heLat, r.heLon] : [null, null];
  return lat != null && lon != null ? { lat, lon } : null;
}

/**
 * Where the runway starts: from the field's layout (OpenStreetMap) when it has the runway, else
 * where the runway data (OurAirports) puts the end, else half the runway's length back from the
 * reference point (most small fields have it mid-runway; a large one's is often between runways).
 */
export function thresholdOf(arr: AirportInfo, end: RunwayEnd, layout?: AirportLayout | null): At {
  const way = layoutRunway(layout, end.runway);
  const mapped = way ? layoutRunwayEnds(way.f, 0).find(e => e.label.toUpperCase() === way.name) : null;
  if (mapped) return { lat: mapped.at[0], lon: mapped.at[1] };
  if (end.at) return end.at;
  const halfNm = (end.lengthFt ?? 2600) / 2 / FT_PER_NM;
  return ahead(arr, end.headingDeg + 180, halfNm);
}

/** The circuit's side for a runway end as openAIP gives it, or null when it doesn't say. */
export const publishedCircuitSide = (circuits: Array<{ runway: string; direction: CircuitSide | null }> | null | undefined, runway: string): CircuitSide | null =>
  circuits?.find(c => c.runway === runway)?.direction ?? null;

/** The circuit's side for a runway end, as openAIP gives it; left (the standard) when it doesn't say. */
export function circuitSide(circuits: Array<{ runway: string; direction: CircuitSide | null }> | null | undefined, runway: string): CircuitSide {
  return circuits?.find(c => c.runway === runway)?.direction ?? 'LEFT';
}

/** In a control zone (CTR) at the field: ATC gives the way in. */
export function isControlledField(arr: AirportInfo, airspaces: AirspaceView[] | null | undefined): boolean {
  if (!airspaces?.length) return false;
  return airspacesHere(airspaces, arr, (arr.elevationFt ?? 0) + 500).inside.some(a => a.type === 'CTR');
}

/** The way in to the threshold of `landing`. */
export function arrivalPlan(arr: AirportInfo, landing: LandingRunway, opts: {
  side?: CircuitSide | null; controlled?: boolean; layout?: AirportLayout | null;
  /** The last point before the field, for a field joined where the way in reaches the circuit first. */
  inbound?: At | null;
} = {}): ArrivalPlan {
  const side = opts.side ?? 'LEFT';
  const sidePublished = opts.side != null;
  const thr = thresholdOf(arr, landing, opts.layout);
  const h = landing.headingDeg, back = h + 180, out = h + (side === 'LEFT' ? -90 : 90);
  const rwy = landing.runway;
  if (opts.controlled) {
    return {
      landing, side, sidePublished, kind: 'final',
      points: [{ ...ahead(thr, back, CONTROLLED_FINAL_NM), label: `Final ${rwy} (as cleared)` }, { ...thr, label: `RWY ${rwy}` }],
    };
  }
  const lengthNm = (landing.lengthFt ?? 2600) / FT_PER_NM;
  const own = localCircuit(arr.code);
  const width = own?.widthNm ?? CIRCUIT_WIDTH_NM;
  const midDownwind = ahead(ahead(thr, h, lengthNm / 2), out, width);
  const finalStart = ahead(thr, back, own?.finalNm ?? FINAL_NM);
  const base = ahead(finalStart, out, width);
  const sideWord = side === 'LEFT' ? 'left' : 'right';
  if (own?.joinNearest && opts.inbound) {
    // Onto the downwind where it starts (abeam the far end of the runway and on) or onto base.
    const downwindStart = ahead(ahead(ahead(thr, h, lengthNm), h, UPWIND_NM), out, width);
    const nm = (p: At) => distanceNm(p.lat, p.lon, opts.inbound!.lat, opts.inbound!.lon);
    const points: ArrivalPoint[] = nm(base) < nm(downwindStart)
      ? [{ ...base, label: `Join ${sideWord} base ${rwy}` }]
      : [{ ...downwindStart, label: `Join ${sideWord} downwind ${rwy}` }, { ...midDownwind, label: `Downwind ${rwy}` }, { ...base, label: `Base ${rwy}` }];
    return { landing, side, sidePublished, kind: 'circuit', points: [...points, { ...finalStart, label: `Final ${rwy}` }, { ...thr, label: `RWY ${rwy}` }] };
  }
  // 45° onto the downwind from outside the circuit, a mile before its middle.
  const join = ahead(ahead(midDownwind, h, 1), out, 1);
  return {
    landing, side, sidePublished, kind: 'circuit',
    points: [
      { ...join, label: `Join ${side === 'LEFT' ? 'left' : 'right'} downwind ${rwy}` },
      { ...midDownwind, label: `Downwind ${rwy}` },
      { ...base, label: `Base ${rwy}` },
      { ...finalStart, label: `Final ${rwy}` },
      { ...thr, label: `RWY ${rwy}` },
    ],
  };
}

/** "RWY 19 (into the wind)" */
export const landingText = (l: LandingRunway) =>
  `RWY ${l.runway} (${l.by === 'wind' ? 'into the wind' : l.by === 'course' ? 'in line with the way in; no wind reported' : 'your choice'})`;

/** The upwind leg goes on this far past the runway's end before the crosswind turn, NM. */
const UPWIND_NM = 0.5;
/** The standard circuit height above the field, ft, where none is published. */
export const STANDARD_CIRCUIT_AGL_FT = 1000;

/**
 * The whole circuit for a runway end, from its threshold round to it again: upwind past the far end,
 * crosswind, downwind, base and final, on `side`. For a go-around (or a touch and go).
 */
export function circuitPattern(arr: AirportInfo, end: RunwayEnd, side: CircuitSide, layout?: AirportLayout | null): ArrivalPoint[] {
  const thr = thresholdOf(arr, end, layout);
  const h = end.headingDeg, back = h + 180, out = h + (side === 'LEFT' ? -90 : 90);
  const lengthNm = (end.lengthFt ?? 2600) / FT_PER_NM;
  const own = localCircuit(arr.code);
  const width = own?.widthNm ?? CIRCUIT_WIDTH_NM;
  const upwindEnd = ahead(ahead(thr, h, lengthNm), h, UPWIND_NM);
  const downwindStart = ahead(upwindEnd, out, width);
  const finalStart = ahead(thr, back, own?.finalNm ?? FINAL_NM);
  const base = ahead(finalStart, out, width);
  const rwy = end.runway;
  return [
    { ...thr, label: `RWY ${rwy}` },
    { ...upwindEnd, label: 'Crosswind' },
    { ...downwindStart, label: 'Downwind' },
    { ...base, label: 'Base' },
    { ...finalStart, label: 'Final' },
    { ...thr, label: `RWY ${rwy}` },
  ];
}

/** The runway end most in line with a track (the one an approach was flown to). */
export function runwayAlong(arr: AirportInfo, trackDeg: number | null, date = new Date()): RunwayEnd | null {
  const options = landingOptions(arr, date);
  if (options.length === 0) return null;
  if (trackDeg == null) return options[0];
  return [...options].sort((a, b) => angle(a.headingDeg, trackDeg) - angle(b.headingDeg, trackDeg))[0];
}

/** A circuit point this near is reached, NM. */
const CIRCUIT_REACHED_NM = 0.3;

/**
 * Which point of a circuit (circuitPattern) is next: on from `next` once it's reached, or passed abeam
 * (a circuit is flown by eye, the turns rarely right over the points). The last, the threshold, stays.
 */
export function circuitNext(points: At[], next: number, at: At): number {
  let i = Math.max(1, Math.min(next, points.length - 1));
  while (i < points.length - 1) {
    const from = points[i - 1], to = points[i];
    const leg = distanceNm(from.lat, from.lon, to.lat, to.lon);
    const d = distanceNm(at.lat, at.lon, to.lat, to.lon);
    // How far along the leg, abeam: past its end is passed.
    const k = Math.cos(((from.lat + to.lat) / 2) * Math.PI / 180);
    const lx = (to.lon - from.lon) * k, ly = to.lat - from.lat, px = (at.lon - from.lon) * k, py = at.lat - from.lat;
    const t = lx * lx + ly * ly > 0 ? (px * lx + py * ly) / (lx * lx + ly * ly) : 1;
    if (d > CIRCUIT_REACHED_NM && (t < 1 || leg === 0)) break;
    i++;
  }
  return i;
}

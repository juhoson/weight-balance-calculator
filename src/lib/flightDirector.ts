/**
 * The flight director on the artificial horizon: command bars for the bank and the flight path angle
 * that fly the planned route (laterally) and the planned vertical path (the climb at the aircraft's
 * rate to the cruise altitude, the cruise, a 500 ft/min descent to circuit height and a 3.5°
 * approach - as the demo flight flies it), and the route ahead drawn in perspective at that path
 * on the climb and the descent.
 * From the GPS only: guidance for orientation, not to fly by.
 */
import { activeLeg, DEMO_APPROACH_DEG, DEMO_CIRCUIT_FT, DEMO_VS_FPM, positionAlong, routeLengthNm } from './navigation';
import { courseDeg, distanceNm } from './openMeteo';
import { bankFor, STANDARD_RATE_DPS } from './hud';
import { type Deg, seenFrom } from './horizonRunway';

type At = { lat: number; lon: number };

const FT_PER_NM = 6076.12;
/** The steering point is this many seconds ahead along the route, within these distances. */
const LEAD_S = 20, LEAD_MIN_NM = 0.3, LEAD_MAX_NM = 1.5;
/** Bank commanded per degree of track error, up to a standard-rate turn (and never past 25°). */
const BANK_PER_DEG = 1, MAX_BANK_DEG = 25;
/** The flight path commanded, degrees: within what the horizon shows. */
const MAX_CLIMB_DEG = 6, MAX_DESCENT_DEG = -6;
/** Below this ground speed there is nothing to direct (on the ground). */
const MIN_KT = 35;
/** The route drawn ahead, NM, a point this often. */
const LINE_AHEAD_NM = 6, LINE_STEP_NM = 0.2;

export interface VerticalPlan {
  totalNm: number;
  depFt: number;
  arrFt: number;
  cruiseFt: number;
  /** Climb and descent gradients, ft per NM. */
  climbFtPerNm: number;
  descentFtPerNm: number;
}

/** The vertical path's gradients from the aircraft's figures (as the demo flight flies). */
export function verticalPlan(path: At[], o: { depFt: number; arrFt: number; cruiseFt: number; climbFpm: number; climbKt: number; cruiseKt: number }): VerticalPlan {
  return {
    totalNm: routeLengthNm(path), depFt: o.depFt, arrFt: o.arrFt, cruiseFt: Math.max(o.cruiseFt, o.depFt, o.arrFt),
    climbFtPerNm: o.climbFpm / (Math.max(30, o.climbKt) / 60),
    descentFtPerNm: DEMO_VS_FPM / (Math.max(30, o.cruiseKt) / 60),
  };
}

const APPROACH_FT_PER_NM = Math.tan((DEMO_APPROACH_DEG * Math.PI) / 180) * FT_PER_NM;

/** The planned altitude this far along the route, ft: the lowest of the climb, cruise, descent and approach. */
export function plannedAltFt(v: VerticalPlan, alongNm: number): number {
  const along = Math.max(0, Math.min(v.totalNm, alongNm));
  const left = v.totalNm - along;
  const approachNm = DEMO_CIRCUIT_FT / APPROACH_FT_PER_NM;
  return Math.min(
    v.cruiseFt,
    v.depFt + along * v.climbFtPerNm,
    v.arrFt + DEMO_CIRCUIT_FT + Math.max(0, left - approachNm) * v.descentFtPerNm,
    v.arrFt + left * APPROACH_FT_PER_NM,
  );
}

const wrap180 = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

export interface FlightDirector {
  /** The bank to fly, degrees (right positive), and the flight path angle (up positive). */
  bankDeg: number;
  pathDeg: number;
  /** Off the route, NM (right of it positive), and the planned altitude here, ft. */
  xtkNm: number;
  targetFt: number;
  /**
   * The route ahead as seen, at the planned altitudes, where they climb or descend (not along the
   * cruise): pieces, broken where it leaves the picture.
   */
  line: Deg[][];
}

/**
 * The commands for where the aircraft is: steer for a point LEAD_S seconds ahead on the route (so a
 * course error and a cross-track error both turn it back, cutting corners like a turn would), and
 * climb or descend for the planned altitude there. Null on the ground, without a track or an
 * altitude, or with the route flown.
 */
export function flightDirector(path: At[], v: VerticalPlan,
  fix: { lat: number; lon: number; altFt: number | null; trackDeg: number | null; speedKt: number | null }): FlightDirector | null {
  if (path.length < 2 || fix.altFt == null || fix.trackDeg == null || !fix.speedKt || fix.speedKt < MIN_KT) return null;
  const leg = activeLeg(path, fix);
  if (!leg || leg.alongNm >= v.totalNm - 0.05) return null;
  const lead = clamp((fix.speedKt * LEAD_S) / 3600, LEAD_MIN_NM, LEAD_MAX_NM);
  const aim = positionAlong(path, leg.alongNm + lead);
  const toAim = distanceNm(fix.lat, fix.lon, aim.lat, aim.lon);
  const trackError = wrap180(courseDeg(fix.lat, fix.lon, aim.lat, aim.lon) - fix.trackDeg);
  const maxBank = Math.min(MAX_BANK_DEG, bankFor(STANDARD_RATE_DPS, fix.speedKt));
  const a = path[leg.index], b = path[leg.index + 1];
  const side = Math.sign(wrap180(courseDeg(a.lat, a.lon, fix.lat, fix.lon) - courseDeg(a.lat, a.lon, b.lat, b.lon))) || 1;
  const climbFt = plannedAltFt(v, leg.alongNm + lead) - fix.altFt;
  const eye = { lat: fix.lat, lon: fix.lon, altFt: fix.altFt, trackDeg: fix.trackDeg };
  const line: Deg[][] = [[]];
  for (let s = LINE_STEP_NM; s <= LINE_AHEAD_NM && leg.alongNm + s <= v.totalNm; s += LINE_STEP_NM) {
    const p = positionAlong(path, leg.alongNm + s);
    const ft = plannedAltFt(v, leg.alongNm + s);
    // Only the climb out and the way down to the field: en route, at the cruise, there is no line.
    const seen = ft < v.cruiseFt - 1 ? seenFrom(eye, p, ft) : null;
    if (seen) line[line.length - 1].push(seen);
    else if (line[line.length - 1].length) line.push([]);
  }
  return {
    bankDeg: clamp(trackError * BANK_PER_DEG, -maxBank, maxBank),
    pathDeg: clamp((Math.atan2(climbFt, Math.max(toAim, 0.1) * FT_PER_NM) * 180) / Math.PI, MAX_DESCENT_DEG, MAX_CLIMB_DEG),
    xtkNm: side * leg.offNm,
    targetFt: Math.round(plannedAltFt(v, leg.alongNm)),
    line: line.filter(piece => piece.length > 1),
  };
}

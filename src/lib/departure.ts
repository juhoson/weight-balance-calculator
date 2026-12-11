/**
 * The climb-out: from the departure, straight ahead on the runway heading until DEPARTURE_TURN_FT
 * above the field, before turning on course. Drawn on the maps and flown in the navigation mode.
 */
import type { AirportInfo, Metar, Runway } from '../types/route';
import { endAt } from './arrival';
import { sameRunwayEnd } from './airportLayout';
import { courseDeg } from './openMeteo';
import { runwayWinds, seasonalRunways } from './wind';

type At = { lat: number; lon: number };

/** Height above the field at which to turn on course. */
export const DEPARTURE_TURN_FT = 700;
/** Without the aircraft's figures. */
const DEFAULT_CLIMB = { fpm: 600, kt: 70 };
/** A course this close to the runway's needs no climb-out point: the route already goes that way. */
const ALIGNED_DEG = 15;

export interface DepartureClimb extends At {
  /** The runway end, e.g. "30". */
  runway: string;
  headingDeg: number;
  /** Ahead of the airport's reference point, NM. */
  nm: number;
  /** Why this runway: the wind, the course (no wind reported), or the taxi clearance's. */
  by: 'wind' | 'course' | 'cleared';
}

const angle = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Every runway end with a known heading. */
function ends(runways: Runway[]): Array<{ runway: string; headingDeg: number }> {
  return runways.flatMap(r => ([[r.le, r.leHeadingTrue], [r.he, r.heHeadingTrue]] as Array<[string, number | null]>)
    .filter(([name, h]) => !!name && !name.startsWith('H') && h !== null && h !== undefined)
    .map(([runway, headingDeg]) => ({ runway, headingDeg: headingDeg as number })));
}

/** A runway end by name, with its true heading: named so, else one number off (the map may number it so). */
export function runwayEndFor(runways: Runway[], name: string): { runway: string; headingDeg: number } | undefined {
  const all = ends(runways);
  return all.find(e => e.runway === name) ?? all.find(e => sameRunwayEnd(e.runway, name));
}

/** A runway end's threshold, when the runway data has it. */
function thresholdAt(runways: Runway[], runway: string): At | null {
  const r = runways.find(x => x.le === runway || x.he === runway);
  return r ? endAt(r, runway) : null;
}

/** A point `nm` from `from` on a true heading (flat over a few NM). */
function ahead(from: At, headingDeg: number, nm: number): At {
  const r = (headingDeg * Math.PI) / 180;
  return { lat: from.lat + (nm * Math.cos(r)) / 60, lon: from.lon + (nm * Math.sin(r)) / (60 * Math.cos((from.lat * Math.PI) / 180)) };
}

/** The runway to take off on, e.g. to start the takeoff roll at its threshold. */
export interface TakeoffRunway {
  runway: string;
  headingDeg: number;
  lengthFt: number | null;
  /** The threshold, when the runway data has it. */
  at: At | null;
  /** Why this runway: the wind, the course (no wind reported), or the taxi clearance's. */
  by: 'wind' | 'course' | 'cleared';
}

/**
 * The runway to take off on: the one the taxi clearance gives (`cleared`), else the one into the wind
 * (the departure's METAR), or without a usable wind the one most along the course to the next point. Null when the field's runways have no headings.
 */
export function takeoffRunway(dep: AirportInfo, metar: Metar | null, next: At, date = new Date(), cleared?: string | null): TakeoffRunway | null {
  const usable = seasonalRunways(dep.runways ?? [], date, dep.lat).usable;
  const lengthOf = (runway: string) => usable.find(r => r.le === runway || r.he === runway)?.lengthFt ?? null;
  // The one the taxi clearance gives ("holding point RWY 19"), whatever the wind (by the map's name: one number off is the same end).
  const given = cleared ? runwayEndFor(usable, cleared) : undefined;
  if (given) return { ...given, lengthFt: lengthOf(given.runway), at: thresholdAt(usable, given.runway), by: 'cleared' };
  const course = courseDeg(dep.lat, dep.lon, next.lat, next.lon);
  const wind = runwayWinds(metar, usable)[0];
  if (wind && wind.headwindKt >= 0) {
    return { runway: wind.runway, headingDeg: wind.headingTrue, lengthFt: lengthOf(wind.runway), at: thresholdAt(usable, wind.runway), by: 'wind' };
  }
  const best = ends(usable).sort((a, b) => angle(a.headingDeg, course) - angle(b.headingDeg, course))[0];
  return best ? { ...best, lengthFt: lengthOf(best.runway), at: thresholdAt(usable, best.runway), by: 'course' } : null;
}

/** About how far the takeoff roll takes, NM: the climb starts this far down the runway. */
export const TAKEOFF_ROLL_NM = 0.25;

/**
 * Where the climb-out ends: on the takeoff runway (see takeoffRunway), reached after climbing
 * DEPARTURE_TURN_FT at the aircraft's climb rate and speed. Measured from the airport's reference
 * point, or, given `from` (the runway's threshold, where the takeoff roll starts), from there
 * after the roll. Null when the field's runways have no headings, or the course is within a few
 * degrees of the runway anyway.
 */
export function departureClimb(dep: AirportInfo, metar: Metar | null, next: At, climb?: { fpm: number; kt: number } | null,
  date = new Date(), from?: At | null, cleared?: string | null): DepartureClimb | null {
  const takeoff = takeoffRunway(dep, metar, next, date, cleared);
  if (!takeoff) return null;
  const pick = { runway: takeoff.runway, headingDeg: takeoff.headingDeg, by: takeoff.by };
  const course = courseDeg(dep.lat, dep.lon, next.lat, next.lon);
  if (angle(pick.headingDeg, course) < ALIGNED_DEG) return null;
  const { fpm, kt } = climb && climb.fpm > 0 && climb.kt > 0 ? climb : DEFAULT_CLIMB;
  const nm = Math.min(3, Math.max(0.7, (DEPARTURE_TURN_FT / fpm) * (kt / 60)));
  const start = from ?? dep;
  return { ...ahead(start, pick.headingDeg, from ? nm + TAKEOFF_ROLL_NM : nm), ...pick, nm };
}

/** "RWY 30 to 700 ft". */
export const departureClimbLabel = (d: DepartureClimb) => `RWY ${d.runway} to ${DEPARTURE_TURN_FT} ft`;

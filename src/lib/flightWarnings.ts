/**
 * Warnings in flight, worked out from the GPS fix and the plan: climbing into the airspace above, a
 * call due before controlled airspace, fuel against the reserve, the end of daylight. Each is a pure
 * function of what navigation mode already knows, so it works offline.
 */
import type { AirspaceView } from '../types/route';
import { adviceFor } from './airspace';

/** Climbing toward a floor this close (or within a minute at the climb rate), it's time to level off. */
const FLOOR_WARN_FT = 300;
const CLIMBING_FPM = 150;

/**
 * The floor of the airspace above (controlled, restricted or prohibited) the aircraft is climbing
 * into: within FLOOR_WARN_FT, or a minute at its climb rate. `above` is lowest first (airspacesHere).
 * Floors given above the ground (GND) are left out: a GPS altitude can't be held against them here.
 */
export function floorAhead(above: AirspaceView[], altFt: number | null, vsFpm: number | null | undefined):
  { airspace: AirspaceView; gapFt: number } | null {
  if (altFt == null || vsFpm == null || vsFpm < CLIMBING_FPM) return null;
  const reach = Math.max(FLOOR_WARN_FT, vsFpm);
  const hit = above.find(a => a.lower.datum !== 'GND' && ['clearance', 'restricted', 'prohibited'].includes(adviceFor(a).severity));
  if (!hit) return null;
  const gapFt = hit.lower.ft - altFt;
  return gapFt > 0 && gapFt <= reach ? { airspace: hit, gapFt } : null;
}

/** A call is due this many minutes before entering controlled airspace. */
export const CALL_AHEAD_MIN = 3;

/** Minutes to the next controlled airspace when a call is due (CALL_AHEAD_MIN or less), else null. */
export function callDue(next: { inNm: number } | null, speedKt: number | null): number | null {
  if (!next || speedKt == null || speedKt < 30) return null;
  const minutes = (next.inNm / speedKt) * 60;
  return minutes <= CALL_AHEAD_MIN ? minutes : null;
}

export interface FuelPlan {
  /** Usable fuel on board at engine start, litres. */
  liters: number;
  /** One tank at a time (a left/right selector): reminded to switch on longer flights. */
  switchTanks?: boolean;
  /** The electric fuel pump on for the switch, and off again after (the DA40). */
  pumpForSwitch?: boolean;
  /** At the cruise power set in the plan. */
  litersPerHour: number;
  /** Final reserve to land with. */
  reserveLiters: number;
  taxiLiters: number;
}

/** Warned when this little time is left before only the reserve is. */
export const FUEL_WARN_MIN = 15;

/**
 * Fuel now (taxi fuel and the cruise flow from takeoff), the time until only the reserve is left,
 * and what's left at the destination at this groundspeed; null before takeoff.
 */
export function fuelState(plan: FuelPlan, takeoffAt: number | null, now: number, toGoNm: number | null, speedKt: number | null):
  { remainingL: number; minutesToReserve: number; atDestinationL: number | null } | null {
  if (takeoffAt == null || !(plan.litersPerHour > 0)) return null;
  const hours = Math.max(0, now - takeoffAt) / 3_600_000;
  const remainingL = plan.liters - plan.taxiLiters - plan.litersPerHour * hours;
  const minutesToReserve = ((remainingL - plan.reserveLiters) / plan.litersPerHour) * 60;
  const atDestinationL = toGoNm != null && speedKt != null && speedKt > 30 ? remainingL - plan.litersPerHour * (toGoNm / speedKt) : null;
  return { remainingL, minutesToReserve, atDestinationL };
}

const rad = Math.PI / 180;

/**
 * The end of civil twilight (the sun 6° below the horizon: the end of daylight for VFR by day in
 * Sweden and most of Europe) on the date of `day` at a place, by the NOAA sunrise equation; null when
 * the sun doesn't go that low (summer near the pole) or doesn't rise that high (polar night).
 */
export function civilDusk(day: Date, lat: number, lon: number): Date | null {
  const start = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
  const n = Math.round((start - Date.UTC(2000, 0, 1, 12)) / 86_400_000) + 0.0008 + 69.184 / 86400;
  const meanNoon = n - lon / 360;
  const m = (357.5291 + 0.98560028 * meanNoon) % 360;
  const c = 1.9148 * Math.sin(m * rad) + 0.02 * Math.sin(2 * m * rad) + 0.0003 * Math.sin(3 * m * rad);
  const ecliptic = (m + c + 180 + 102.9372) % 360;
  const transit = 2451545 + meanNoon + 0.0053 * Math.sin(m * rad) - 0.0069 * Math.sin(2 * ecliptic * rad);
  const decl = Math.asin(Math.sin(ecliptic * rad) * Math.sin(23.4397 * rad));
  const cosH = (Math.sin(-6 * rad) - Math.sin(lat * rad) * Math.sin(decl)) / (Math.cos(lat * rad) * Math.cos(decl));
  if (cosH < -1 || cosH > 1) return null;
  const julian = transit + Math.acos(cosH) / rad / 360;
  return new Date((julian - 2440587.5) * 86_400_000);
}

/** Warned this long before the end of daylight. */
export const DAYLIGHT_WARN_MIN = 30;

/**
 * Daylight at the arrival: 'late' when the estimated landing is after the end of civil twilight,
 * 'soon' within DAYLIGHT_WARN_MIN of it; null when there's time (or no dusk today).
 */
export function daylightWarning(now: number, etaAt: number | null, arrival: { lat: number; lon: number }):
  { kind: 'late' | 'soon'; dusk: Date; minutesLeft: number } | null {
  const dusk = civilDusk(new Date(now), arrival.lat, arrival.lon);
  if (!dusk) return null;
  const minutesLeft = (dusk.getTime() - now) / 60_000;
  if (minutesLeft < -60) return null; // well past dusk: this is about yesterday's (a night flight is the pilot's own call)
  if (etaAt != null && etaAt > dusk.getTime()) return { kind: 'late', dusk, minutesLeft };
  if (minutesLeft <= DAYLIGHT_WARN_MIN) return { kind: 'soon', dusk, minutesLeft };
  return null;
}

/** Descending within this distance of the arrival, its QNH is shown to set. */
export const QNH_NM = 15;

/** Tanks switched this often (minutes of flight), on flights expected to last TANK_SWITCH_FLIGHT_MIN or more. */
export const TANK_SWITCH_EVERY_MIN = 30;
export const TANK_SWITCH_FLIGHT_MIN = 60;

/**
 * A high-wing Cessna feeds from BOTH tanks: no switching. Low-wing types (Piper, Diamond, Cirrus,
 * Grumman…) feed from one tank at a time, selected left or right.
 */
export const feedsFromBothTanks = (modelCode: string) => /^[CR]1[5-8]\d/i.test(modelCode.trim());

/** The DA40 switches tanks with the electric fuel pump on, and turns it off again once the pressure is steady. */
export const pumpForTankSwitch = (modelCode: string) => /^DA-?40/i.test(modelCode.trim());

/** After a switch with the pump on: reminded to turn it off this long after (1–2 minutes). */
export const PUMP_OFF_AFTER_MS = 90_000;

/**
 * Whether it's time to switch tanks: airborne, the flight expected to last at least
 * TANK_SWITCH_FLIGHT_MIN (flown so far and still to go), and TANK_SWITCH_EVERY_MIN since takeoff
 * or the last switch.
 */
export function tankSwitchDue(takeoffAt: number | null, lastSwitchAt: number | null, now: number, toGoMinutes: number | null): boolean {
  if (takeoffAt == null) return false;
  const flownMin = (now - takeoffAt) / 60_000;
  if (flownMin + (toGoMinutes ?? 0) < TANK_SWITCH_FLIGHT_MIN) return false;
  return (now - Math.max(takeoffAt, lastSwitchAt ?? 0)) / 60_000 >= TANK_SWITCH_EVERY_MIN;
}

/**
 * The sun's height above the horizon, degrees, at a moment and place (NOAA's approximation, good to a
 * fraction of a degree): below about −0.8 the sun has set.
 */
export function sunElevationDeg(at: Date, lat: number, lon: number): number {
  const days = (at.getTime() - Date.UTC(2000, 0, 1, 12)) / 86_400_000;
  const m = (357.5291 + 0.98560028 * days) % 360;
  const c = 1.9148 * Math.sin(m * rad) + 0.02 * Math.sin(2 * m * rad) + 0.0003 * Math.sin(3 * m * rad);
  const ecliptic = (m + c + 180 + 102.9372) % 360;
  const decl = Math.asin(Math.sin(ecliptic * rad) * Math.sin(23.4397 * rad));
  const rightAscension = Math.atan2(Math.sin(ecliptic * rad) * Math.cos(23.4397 * rad), Math.cos(ecliptic * rad));
  const siderealDeg = (280.16 + 360.9856235 * days + lon) % 360;
  const hourAngle = siderealDeg * rad - rightAscension;
  return Math.asin(Math.sin(lat * rad) * Math.sin(decl) + Math.cos(lat * rad) * Math.cos(decl) * Math.cos(hourAngle)) / rad;
}

/** After sunset (and before sunrise): navigation mode's night colours, when set to automatic. */
export const isAfterSunset = (at: Date, lat: number, lon: number) => sunElevationDeg(at, lat, lon) < -0.833;

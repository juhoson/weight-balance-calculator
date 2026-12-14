import { alongRunway, runwayAxis, type HorizonRunway } from './horizonRunway';
import { onFinal } from './wind';

/** Climbing faster than this, ft/min, is going around: the obstacles past the runway count again. */
export const LANDING_CLIMB_FPM = 300;
/** Over the runway (in the flare, or floating) up to this high above it, ft, and this far off its centreline, m. */
const OVER_RUNWAY_FT = 300;
const OVER_RUNWAY_M = 100;
/**
 * Turning onto final: within this short of the threshold, NM, this far off the centreline, NM, the track
 * within this of the runway's, degrees, and this low above it, ft. In the turn the track sweeps across
 * what lies past the runway (ESSX 05, 14 Dec replay: a one-fix chimney warning turning final at 350 ft).
 */
const TURNING_FINAL_NM = 2;
const TURNING_FINAL_OFF_NM = 1;
const TURNING_FINAL_DEG = 60;
const TURNING_FINAL_FT = 1000;

export interface LandingFix { lat: number; lon: number; trackDeg: number | null; altFt: number | null; speedKt: number | null; vsFpm?: number | null }

/**
 * Landing, and not going around: on final to the runway, or low over it, and not climbing away. Then
 * an obstacle past the threshold is one the aircraft won't get to (it lands first): the Västerås
 * chimney 1.4 NM beyond ESSX 23's threshold was "114 ft above you" on every approach.
 */
export function landingOn(fix: LandingFix, rw: HorizonRunway): boolean {
  if ((fix.vsFpm ?? 0) > LANDING_CLIMB_FPM) return false;
  if (onFinal(fix, rw)) return true;
  if (fix.altFt == null) return false;
  const above = fix.altFt - rw.elevationFt;
  const { alongM, acrossM } = alongRunway(rw, fix);
  const { lengthM, headingDeg } = runwayAxis(rw);
  if (above <= OVER_RUNWAY_FT && alongM >= 0 && alongM <= lengthM && Math.abs(acrossM) <= OVER_RUNWAY_M) return true;
  const off = fix.trackDeg == null ? 180 : Math.abs(((fix.trackDeg - headingDeg + 540) % 360) - 180);
  return above <= TURNING_FINAL_FT && alongM <= 0 && alongM >= -TURNING_FINAL_NM * 1852
    && Math.abs(acrossM) <= TURNING_FINAL_OFF_NM * 1852 && off <= TURNING_FINAL_DEG;
}

/** The obstacles to warn of while landing on rw: those short of its threshold (none past it). */
export function shortOfThreshold<T extends { lat: number; lon: number }>(all: T[], rw: HorizonRunway): T[] {
  return all.filter(o => alongRunway(rw, o).alongM <= 0);
}

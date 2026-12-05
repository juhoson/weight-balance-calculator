import type { Metar, Runway } from '../types/route';

export interface RunwayWind {
  /** Runway end designator, e.g. "23". */
  runway: string;
  headingTrue: number;
  headingEstimated: boolean;
  surface: string;
  lengthFt: number | null;
  /** Positive = headwind, negative = tailwind. */
  headwindKt: number;
  /** Always positive; side in crossFrom. */
  crosswindKt: number;
  crossFrom: 'left' | 'right' | null;
  /** Crosswind in the gusts (equals crosswindKt without gusts). */
  gustCrosswindKt: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/** Head- and crosswind for one runway end. Wind and heading both true (METAR wind is true). */
export function components(windFromTrue: number, windKt: number, headingTrue: number): { head: number; cross: number } {
  const angle = rad(windFromTrue - headingTrue);
  return { head: windKt * Math.cos(angle), cross: windKt * Math.sin(angle) };
}

/**
 * Wind on every usable runway end, best (most headwind) first. Empty when the wind is variable,
 * calm or unknown, or no runway has a heading.
 */
export function runwayWinds(metar: Metar | null, runways: Runway[]): RunwayWind[] {
  if (!metar || metar.windDirTrue === null || metar.windKt === null) return [];
  const out: RunwayWind[] = [];
  for (const r of runways) {
    const ends: Array<[string, number | null]> = [[r.le, r.leHeadingTrue], [r.he, r.heHeadingTrue]];
    for (const [name, heading] of ends) {
      if (!name || heading === null || heading === undefined || name.startsWith('H')) continue; // helipads
      const { head, cross } = components(metar.windDirTrue, metar.windKt, heading);
      const gust = metar.gustKt ? Math.abs(components(metar.windDirTrue, metar.gustKt, heading).cross) : Math.abs(cross);
      out.push({
        runway: name,
        headingTrue: heading,
        headingEstimated: r.headingEstimated,
        surface: r.surface,
        lengthFt: r.lengthFt,
        headwindKt: Math.round(head),
        crosswindKt: Math.round(Math.abs(cross)),
        crossFrom: Math.round(Math.abs(cross)) === 0 ? null : cross > 0 ? 'right' : 'left',
        gustCrosswindKt: Math.round(gust),
      });
    }
  }
  return out.sort((a, b) => b.headwindKt - a.headwindKt || a.crosswindKt - b.crosswindKt);
}

/** Flight time in minutes for a distance at a true airspeed (no wind), rounded up to 5 minutes. */
export function flightMinutes(distanceNm: number, speedKt: number): number {
  if (!(speedKt > 0) || !(distanceNm > 0)) return 0;
  return Math.max(5, Math.ceil(((distanceNm / speedKt) * 60) / 5) * 5);
}

export const MPH_TO_KT = 0.868976;

const GRASS = /GRASS|TURF|GRS|SOD|^GRE$|^G$/i;

/** Grass, turf or sod surface (OurAirports' free-text surface codes). */
export const isGrass = (surface: string | null | undefined) => GRASS.test((surface ?? '').trim());

/** Grass strips are usually closed November–March (May–September south of the equator). */
export function isWinter(date: Date, lat: number): boolean {
  const month = date.getMonth(); // 0 = January
  return lat >= 0 ? month >= 10 || month <= 2 : month >= 4 && month <= 8;
}

/**
 * Runways to pick the best one from: grass runways are left out in winter, unless the field has nothing else.
 * `excluded` lists the grass runways left out.
 */
export function seasonalRunways(runways: Runway[], date: Date, lat: number): { usable: Runway[]; excluded: Runway[]; grassOnly: boolean } {
  if (!isWinter(date, lat)) return { usable: runways, excluded: [], grassOnly: false };
  const hard = runways.filter(r => !isGrass(r.surface));
  if (hard.length === 0) return { usable: runways, excluded: [], grassOnly: runways.length > 0 };
  return { usable: hard, excluded: runways.filter(r => isGrass(r.surface)), grassOnly: false };
}

/** On final: within this of the threshold, NM, ... */
export const FINAL_NM = 4;
/** ... this close to the extended centreline, NM, ... */
const FINAL_OFF_NM = 0.6;
/** ... tracking within this of the runway's heading, degrees, ... */
const FINAL_TRACK_DEG = 30;
/** ... and lower than this above the runway, ft. */
const FINAL_HEIGHT_FT = 2000;

const wrap180 = (d: number) => ((((d % 360) + 540) % 360) - 180);
const NM_PER_DEG = 60;

/**
 * Whether the aircraft is on final for a runway: short of its threshold (`start`, the far end `end`),
 * near the extended centreline, tracking along it and low enough to be landing.
 */
export function onFinal(
  fix: { lat: number; lon: number; trackDeg: number | null; altFt: number | null; speedKt: number | null },
  rw: { start: { lat: number; lon: number }; end: { lat: number; lon: number }; elevationFt: number },
): boolean {
  if (fix.trackDeg == null || (fix.speedKt ?? 0) < 30) return false;
  const k = Math.cos((rw.start.lat * Math.PI) / 180);
  const hx = (rw.end.lon - rw.start.lon) * k, hy = rw.end.lat - rw.start.lat;
  const len = Math.hypot(hx, hy);
  if (!(len > 0)) return false;
  const heading = (Math.atan2(hx, hy) * 180) / Math.PI;
  // The aircraft from the threshold, along the runway (negative: short of it) and across.
  const px = (fix.lon - rw.start.lon) * k * NM_PER_DEG, py = (fix.lat - rw.start.lat) * NM_PER_DEG;
  const along = (px * hx + py * hy) / len, across = (px * hy - py * hx) / len;
  return along <= 0 && along >= -FINAL_NM && Math.abs(across) <= FINAL_OFF_NM
    && Math.abs(wrap180(fix.trackDeg - heading)) <= FINAL_TRACK_DEG
    && (fix.altFt == null || fix.altFt - rw.elevationFt <= FINAL_HEIGHT_FT);
}

export interface FinalWind {
  /** True, as the METAR gives it; null when variable. */
  dirTrue: number | null;
  kt: number;
  gustKt: number | null;
  /** On the runway: + headwind, − tailwind. */
  headKt: number;
  crossKt: number;
  crossFrom: 'left' | 'right' | null;
  /** The crosswind in the gusts. */
  gustCrossKt: number | null;
}

/** The METAR's wind on a runway of this true heading; null without a wind in the METAR. */
export function finalWind(metar: Metar | null, headingTrue: number): FinalWind | null {
  if (!metar || metar.windKt == null) return null;
  const base = { kt: metar.windKt, gustKt: metar.gustKt };
  if (metar.windDirTrue == null) return { ...base, dirTrue: null, headKt: 0, crossKt: 0, crossFrom: null, gustCrossKt: null };
  const { head, cross } = components(metar.windDirTrue, metar.windKt, headingTrue);
  const crossKt = Math.round(Math.abs(cross));
  return {
    ...base, dirTrue: metar.windDirTrue, headKt: Math.round(head) || 0, crossKt,
    crossFrom: crossKt === 0 ? null : cross > 0 ? 'right' : 'left',
    gustCrossKt: metar.gustKt ? Math.round(Math.abs(components(metar.windDirTrue, metar.gustKt, headingTrue).cross)) : null,
  };
}

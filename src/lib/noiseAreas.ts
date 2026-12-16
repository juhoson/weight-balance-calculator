import type { AirspaceView } from '../types/route';
import { distanceNm } from './openMeteo';
import data from '../data/swedenNoiseAreas.json';

/**
 * Noise-sensitive areas to keep out of below a height: from an aerodrome's AIP page and its chart
 * (Västerås: central Västerås, Irsta and Björnön below 2,000 ft AMSL), or a field's own rules
 * (Johannisberg: Örtagården, Barkarö and Enhagen). Not airspace in openAIP, so they are added here to
 * what the server gives, as type NOISE: the route check, the suggested route and navigation mode treat
 * them as restricted. Where the rule exempts the aerodrome's own traffic (the AIP's "except in direct
 * connection with approach or departure"), they're information on a flight to or from it.
 */
export interface NoiseArea { id: string; name: string; airport: string; upperFt: number; polygon: Array<[number, number]> }
interface NoiseAirport { lat: number; lon: number; exemptOwn: boolean; remark: string; source: string; rule: string }

export const NOISE_AREAS = data.areas as NoiseArea[];
const AREAS = NOISE_AREAS;
export const NOISE_AIRPORTS = data.airports as Record<string, NoiseAirport>;
/** A route starting or ending this close to the aerodrome is its departure or arrival. */
const AT_AIRPORT_NM = 1.5;
/** Areas this close to the route's points are included; the crossing check does the rest. */
const NEAR_NM = 30;

/** The rule in a line, for the map: "avoid below 2,000 ft MSL, except arriving at or departing ESOW (AIP)". */
export function noiseRule(a: NoiseArea): string {
  const ad = NOISE_AIRPORTS[a.airport];
  const below = `avoid below ${a.upperFt.toLocaleString('en-US')} ft MSL`;
  return ad?.exemptOwn === false
    ? `${below}, also arriving at or departing ${a.airport} (${ad.remark})`
    : `${below}, except arriving at or departing ${a.airport} (AIP)`;
}

export function noiseAirspaces(points: Array<{ lat: number; lon: number }>): AirspaceView[] {
  if (points.length === 0) return [];
  const ends = [points[0], points[points.length - 1]];
  return AREAS.filter(a => {
    const [lon, lat] = a.polygon[0];
    return points.some(p => distanceNm(p.lat, p.lon, lat, lon) <= NEAR_NM);
  }).map(a => {
    const ad = NOISE_AIRPORTS[a.airport];
    const own = !!ad && ad.exemptOwn && ends.some(p => distanceNm(p.lat, p.lon, ad.lat, ad.lon) <= AT_AIRPORT_NM);
    return {
      id: `noise-${a.id}`, name: `${a.name} (noise, ${a.airport})`, type: 'NOISE', icaoClass: null, activation: null,
      lower: { ft: 0, datum: 'GND', label: 'GND' },
      upper: { ft: a.upperFt, datum: 'MSL', label: `${a.upperFt.toLocaleString('en-US')} ft MSL` },
      polygon: a.polygon, frequencies: [], advisory: own, remark: ad?.remark,
    };
  });
}

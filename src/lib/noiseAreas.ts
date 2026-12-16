import type { AirspaceView } from '../types/route';
import { distanceNm } from './openMeteo';
import data from '../data/swedenNoiseAreas.json';

/**
 * Noise-sensitive areas to keep out of below a height, from an aerodrome's AIP page and its chart
 * (Västerås: central Västerås, Irsta and Björnön below 2,000 ft AMSL). Not airspace in openAIP, so they
 * are added here to what the server gives, as type NOISE: the route check, the suggested route and
 * navigation mode treat them as restricted, except on a flight to or from their aerodrome, which the
 * rule exempts ("except in direct connection with approach or departure"): there they're information.
 */
export interface NoiseArea { id: string; name: string; airport: string; upperFt: number; polygon: Array<[number, number]> }

export const NOISE_AREAS = data.areas as NoiseArea[];
const AREAS = NOISE_AREAS;
const AIRPORTS = data.airports as Record<string, { lat: number; lon: number }>;
/** A route starting or ending this close to the aerodrome is its departure or arrival. */
const AT_AIRPORT_NM = 1.5;
/** Areas this close to the route's points are included; the crossing check does the rest. */
const NEAR_NM = 30;

export const NOISE_SOURCE = data.source;

export function noiseAirspaces(points: Array<{ lat: number; lon: number }>): AirspaceView[] {
  if (points.length === 0) return [];
  const ends = [points[0], points[points.length - 1]];
  return AREAS.filter(a => {
    const [lon, lat] = a.polygon[0];
    return points.some(p => distanceNm(p.lat, p.lon, lat, lon) <= NEAR_NM);
  }).map(a => {
    const ad = AIRPORTS[a.airport];
    const own = !!ad && ends.some(p => distanceNm(p.lat, p.lon, ad.lat, ad.lon) <= AT_AIRPORT_NM);
    return {
      id: `noise-${a.id}`, name: `${a.name} (noise, ${a.airport})`, type: 'NOISE', icaoClass: null, activation: null,
      lower: { ft: 0, datum: 'GND', label: 'GND' },
      upper: { ft: a.upperFt, datum: 'MSL', label: `${a.upperFt.toLocaleString('en-US')} ft MSL` },
      polygon: a.polygon, frequencies: [], advisory: own,
    };
  });
}

import type { AerodromeInfo } from '../types/route';

/**
 * A field's own way in and out that openAIP doesn't have, flown through on every flight to or from it
 * (mandatory). Johannisberg (ESSX): in and out of the ATZ via Dingtuna, west of the field, keeping clear of
 * Örtagården, Barkarö and Enhagen (its noise-sensitive areas, in swedenNoiseAreas.json).
 */
const LOCAL: Record<string, AerodromeInfo['reportingPoints']> = {
  ESSX: [{ name: 'DINGTUNA', lat: 59.5724, lon: 16.3887, compulsory: true, mandatory: true }],
};

/** The aerodrome's reporting points with its local ones added (once). */
export function withLocalReportingPoints(info: AerodromeInfo): AerodromeInfo {
  const local = LOCAL[info.code?.toUpperCase()] ?? [];
  const have = info.reportingPoints ?? [];
  const extra = local.filter(p => !have.some(q => q.name.toUpperCase() === p.name));
  return extra.length ? { ...info, reportingPoints: [...have, ...extra] } : info;
}

/** The local reporting points of these airports, for the map. */
export function localReportingPointsOf(airports: string[]): Array<{ airport: string; name: string; lat: number; lon: number; compulsory: boolean }> {
  return airports.flatMap(code => (LOCAL[code] ?? []).map(({ name, lat, lon, compulsory }) => ({ airport: code, name, lat, lon, compulsory })));
}

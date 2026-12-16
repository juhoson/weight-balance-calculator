import type { AerodromeInfo } from '../types/route';
import { localData } from './localData';

/**
 * A field's own way in and out that openAIP doesn't have, flown through on every flight to or from it
 * (mandatory), in order from the field out: from the app's local data (lib/localData.ts). Johannisberg
 * (ESSX): south of Örtagården, then Dingtuna, keeping clear of its noise-sensitive areas.
 */
const localOf = (code: string | null | undefined) => localData().reportingPoints[(code ?? '').toUpperCase()] ?? [];

/** The aerodrome's reporting points with its local ones added (once). */
export function withLocalReportingPoints(info: AerodromeInfo): AerodromeInfo {
  const have = info.reportingPoints ?? [];
  const extra = localOf(info.code).filter(p => !have.some(q => q.name.toUpperCase() === p.name.toUpperCase()));
  return extra.length ? { ...info, reportingPoints: [...have, ...extra] } : info;
}

/** The local reporting points of these airports, for the map. */
export function localReportingPointsOf(airports: string[]): Array<{ airport: string; name: string; lat: number; lon: number; compulsory: boolean }> {
  return airports.flatMap(code => localOf(code).map(({ name, lat, lon, compulsory }) => ({ airport: code, name, lat, lon, compulsory })));
}

import bundled from '../data/localData.json';
import { fetchKept } from '../api/backend';

/**
 * The data the app carries that isn't in openAIP: noise-sensitive areas, fields' own ways in and out,
 * local circuits. The server has the newest (GET /api/map/local-data, from the backend's
 * resources/localdata/local-data.json), so a change reaches installed apps without an app update: it
 * is fetched at start and every few hours, and kept on the device. The copy built into the app
 * (src/data/localData.json, `npm run data:sync` before an app build) is for a first start offline.
 */
export interface NoiseArea { id: string; name: string; airport: string; upperFt: number; polygon: Array<[number, number]> }
/** exemptOwn: the aerodrome's own arrivals and departures are exempt (the AIP's), so for them it's information. */
export interface NoiseAirport { lat: number; lon: number; exemptOwn: boolean; remark: string; source: string; rule: string }
/** In order from the field out; mandatory: always flown through, however far round. */
export interface LocalPoint { name: string; lat: number; lon: number; compulsory: boolean; mandatory?: boolean }
/**
 * Circuit altitude (ft AMSL), and where it differs from a light aircraft's, its width and final (NM);
 * joinNearest: joined at the start of the downwind or on base, whichever the way in reaches first.
 */
export interface LocalCircuit { altitudeFt: number; widthNm?: number; finalNm?: number; joinNearest?: boolean }
export interface LocalData {
  version: string;
  noiseAreas: { airports: Record<string, NoiseAirport>; areas: NoiseArea[] };
  reportingPoints: Record<string, LocalPoint[]>;
  circuits: Record<string, LocalCircuit>;
}

const KEY = 'localData.v1';
/** Fetched again after this long, while the app is open. */
export const LOCAL_DATA_REFRESH_MS = 6 * 3600_000;

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function isLocalData(d: unknown): d is LocalData {
  if (!isObject(d) || typeof d.version !== 'string' || !d.version) return false;
  const noise = d.noiseAreas;
  return isObject(noise) && isObject(noise.airports) && Array.isArray(noise.areas)
    && noise.areas.every(a => isObject(a) && typeof a.id === 'string' && typeof a.upperFt === 'number' && Array.isArray(a.polygon) && a.polygon.length >= 3)
    && isObject(d.reportingPoints) && isObject(d.circuits);
}

/** The newer of two (by version: "2026-12-16.1" sorts by date, then the day's number). */
const newer = (a: LocalData, b: LocalData | null) => (b && b.version.localeCompare(a.version, 'en', { numeric: true }) > 0 ? b : a);

function stored(): LocalData | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return isLocalData(d) ? d : null;
  } catch {
    return null;
  }
}

const BUNDLED = bundled as unknown as LocalData;
let current: LocalData = newer(BUNDLED, stored());
const listeners = new Set<() => void>();

/** The newest the app has. */
export const localData = (): LocalData => current;

/** Called when newer data arrives; returns the way to stop. */
export function onLocalData(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** Takes `d` when it is newer than what the app has (kept on the device); true when taken. */
export function takeLocalData(d: unknown): boolean {
  if (!isLocalData(d) || newer(current, d) !== d) return false;
  current = d;
  try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* full: this session only */ }
  listeners.forEach(fn => fn());
  return true;
}

/** Asks the server for newer data; true when some came. Quietly false offline. */
export async function refreshLocalData(): Promise<boolean> {
  try {
    return takeLocalData(await fetchKept<LocalData>('/api/map/local-data', current.version));
  } catch {
    return false;
  }
}

/** Test hook: back to the built-in copy. */
export function resetLocalData(): void {
  current = BUNDLED;
  try { localStorage.removeItem(KEY); } catch { /* fine */ }
}

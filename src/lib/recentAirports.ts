/**
 * The airports picked last on this device, newest first: offered in an airport field before anything
 * is typed, since most pilots fly from and to the same few fields.
 */
import type { AirportInfo } from '../types/route';

const KEY = 'recentAirports.v1';
export const RECENT_MAX = 8;

type Recent = Pick<AirportInfo, 'code' | 'name' | 'municipality' | 'country'>;

export function loadRecentAirports(): Recent[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Recent[];
    return Array.isArray(list) ? list.filter(a => a && typeof a.code === 'string' && typeof a.name === 'string').slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

export function rememberAirport(a: Recent): Recent[] {
  const entry: Recent = { code: a.code, name: a.name, municipality: a.municipality ?? '', country: a.country ?? '' };
  const list = [entry, ...loadRecentAirports().filter(r => r.code !== a.code)].slice(0, RECENT_MAX);
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* not remembered; fine */ }
  return list;
}

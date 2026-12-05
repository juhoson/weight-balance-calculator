import { loadRecentAirports, RECENT_MAX, rememberAirport } from './recentAirports';

beforeEach(() => localStorage.clear());

const field = (code: string) => ({ code, name: `Field ${code}`, municipality: 'Town', country: 'SE' });

test('newest first, each once, at most RECENT_MAX', () => {
  rememberAirport(field('ESOW'));
  rememberAirport(field('ESSB'));
  rememberAirport(field('ESOW'));
  expect(loadRecentAirports().map(a => a.code)).toEqual(['ESOW', 'ESSB']);
  for (let i = 0; i < RECENT_MAX + 3; i++) rememberAirport(field(`ES${i}`));
  expect(loadRecentAirports()).toHaveLength(RECENT_MAX);
  expect(loadRecentAirports()[0].code).toBe(`ES${RECENT_MAX + 2}`);
});

test('a broken store is an empty list', () => {
  localStorage.setItem('recentAirports.v1', '{nope');
  expect(loadRecentAirports()).toEqual([]);
});

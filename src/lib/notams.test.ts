import { inSwedishFir, notamAirspaces, notamsForRoute, notamTimes } from './notams';
import { crossingsAlong } from './airspace';
import { intermediate } from './openMeteo';
import type { Notam, NotamBulletin } from '../types/route';

const n = (over: Partial<Notam>): Notam => ({
  id: 'B0001/26', section: 'AERODROME', location: 'ESOW', locationName: 'STOCKHOLM/VAESTERAS', text: 'RWY 19 CLSD',
  from: '2026-11-28T00:00:00Z', to: '2026-12-10T00:00:00Z', toEstimated: false, area: null, position: null, ...over,
});
const rocklunda = n({
  id: 'B3901/26', text: 'TEMPORARY RESTRICTED AREA ESR615 VASTERAS ROCKLUNDA ...', from: '2026-11-29T09:00:00Z', to: '2026-11-29T19:00:00Z',
  area: { type: 'R', name: 'ESR615 VASTERAS ROCKLUNDA',
    polygon: [[16.536, 59.606], [16.514, 59.625], [16.524, 59.636], [16.546, 59.630], [16.559, 59.610], [16.549, 59.606], [16.536, 59.606]],
    lower: { ft: 0, datum: 'GND', label: 'GND' }, upper: { ft: 1000, datum: 'MSL', label: '1,000 ft MSL' } },
});
const bulletin: NotamBulletin = {
  issuedAt: '2026-11-28T18:30:00Z', source: 'x',
  notams: [
    n({}),
    n({ id: 'B0002/26', location: 'ESCF', locationName: 'LINKOEPING/MALMEN' }),
    n({ id: 'A1362/26', section: 'EN_ROUTE', location: null, locationName: null, text: 'GNSS JAMMING', position: { lat: 60.106, lon: 17.058, radiusNm: 95 } }),
    n({ id: 'E0777/26', section: 'EN_ROUTE', location: null, locationName: null, text: 'OBST LIGHTS U/S EMMABODA', position: { lat: 56.77, lon: 15.58, radiusNm: null } }),
    rocklunda,
  ],
};
const esow = { code: 'ESOW', lat: 59.5894, lon: 16.6336 };
const essb = { code: 'ESSB', lat: 59.3544, lon: 17.9417 };
const at = (iso: string) => Date.parse(iso);

test('the route\'s aerodromes, the en-route ones near it, and areas in force during the flight', () => {
  const r = notamsForRoute(bulletin, ['ESOW', 'ESSB'], [esow, essb], at('2026-11-29T10:00:00Z'), at('2026-11-29T12:00:00Z'));
  expect(r.aerodromes.map(a => [a.code, a.notams.map(x => x.id)])).toEqual([['ESOW', ['B0001/26']]]);
  expect(r.enRoute.map(x => x.id)).toEqual(['A1362/26']); // the jamming circle reaches the route; Emmaboda doesn't
  expect(r.areas.map(x => x.id)).toEqual(['B3901/26']);
  // The day before, Rocklunda isn't in force.
  expect(notamsForRoute(bulletin, ['ESOW'], [esow, essb], at('2026-11-28T10:00:00Z'), at('2026-11-28T12:00:00Z')).areas).toEqual([]);
});

test('a temporary area is restricted airspace, activated by NOTAM, that the route check counts', () => {
  const spaces = notamAirspaces(bulletin, at('2026-11-29T10:00:00Z'), at('2026-11-29T12:00:00Z'));
  expect(spaces).toHaveLength(1);
  expect(spaces[0]).toMatchObject({ id: 'notam-B3901/26', type: 'R', activation: 'NOTAM', name: 'ESR615 VASTERAS ROCKLUNDA (NOTAM B3901/26)' });
  const crossing = crossingsAlong([{ code: 'A', lat: 59.62, lon: 16.45 }, { code: 'B', lat: 59.62, lon: 16.65 }], spaces);
  expect(crossing.map(c => c.airspace.id)).toEqual(['notam-B3901/26']);
  expect(notamAirspaces(null, 0, 1)).toEqual([]);
});

test('times as a pilot reads them', () => {
  expect(notamTimes(rocklunda)).toBe('29 Nov 09:00Z–19:00Z');
  expect(notamTimes(n({ to: null }))).toBe('from 28 Nov 00:00Z (permanent)');
});

test('a NOTAM under the great circle of a long leg concerns the flight', () => {
  const [lat, lon] = intermediate(59, 6, 59, 30, 0.5);
  expect((lat - 59) * 60).toBeGreaterThan(25); // further off a straight line than a NOTAM may be
  const b: NotamBulletin = { ...bulletin, notams: [n({ section: 'EN_ROUTE', location: null, position: { lat, lon, radiusNm: null } })] };
  const ends = [{ code: 'W', lat: 59, lon: 6 }, { code: 'E', lat: 59, lon: 30 }];
  expect(notamsForRoute(b, [], ends, at('2026-11-29T10:00:00Z'), at('2026-11-29T12:00:00Z')).enRoute).toHaveLength(1);
});

test('JFK to Newark: none of the Swedish bulletin\'s NOTAMs, not even those for the whole FIR', () => {
  const jfk = { code: 'KJFK', lat: 40.6398, lon: -73.7789 }, ewr = { code: 'KEWR', lat: 40.6925, lon: -74.1687 };
  const fir = n({ id: 'ES FIR', section: 'EN_ROUTE', position: null, from: '2026-11-29T00:00:00Z', to: '2026-11-30T00:00:00Z' });
  const b = { ...bulletin, notams: [...bulletin.notams, fir] };
  const window = [at('2026-11-29T10:00:00Z'), at('2026-11-29T12:00:00Z')] as const;
  expect(notamsForRoute(b, ['KJFK', 'KEWR'], [jfk, ewr], ...window)).toEqual({ aerodromes: [], enRoute: [], areas: [] });
  expect(notamsForRoute(b, ['ESOW', 'ESSB'], [esow, essb], ...window).enRoute.map(x => x.id)).toContain('ES FIR');
  expect(inSwedishFir([jfk, ewr])).toBe(false);
  // Oslo to Helsinki crosses Sweden without landing there.
  expect(inSwedishFir([{ lat: 60.19, lon: 11.10 }, { lat: 60.32, lon: 24.96 }])).toBe(true);
});

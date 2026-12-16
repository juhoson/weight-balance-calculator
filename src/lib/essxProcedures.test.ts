import { arrivalPlan, circuitAltitude, circuitPattern, type LandingRunway } from './arrival';
import { localReportingPointsOf } from './localReportingPoints';
import { noiseAirspaces } from './noiseAreas';
import { suggestReportingPoints } from './reportingRoute';
import type { AirportInfo } from '../types/route';

// Johannisberg's runway 05/23 as OpenStreetMap has it.
const T05 = { lat: 59.573431, lon: 16.496472 }, T23 = { lat: 59.578009, lon: 16.50849 };
const ESSX: AirportInfo = { code: 'ESSX', name: 'Johannisberg', type: 'small', lat: 59.57786, lon: 16.50333, elevationFt: 20, country: 'SE', municipality: 'Västerås', runways: [] };
const rwy05: LandingRunway = { runway: '05', headingDeg: 53, lengthFt: 2790, at: T05, by: 'chosen' };
const rwy23: LandingRunway = { runway: '23', headingDeg: 233, lengthFt: 2790, at: T23, by: 'chosen' };
const points = localReportingPointsOf(['ESSX']).map(p => ({ ...p, mandatory: true, code: p.name }));
const [gate, dingtuna] = points;
const ESSB = { code: 'ESSB', lat: 59.3544, lon: 17.9417 };
const ESOW = { code: 'ESOW', lat: 59.5894, lon: 16.6336 };

const areas = noiseAirspaces([ESSX]).filter(a => a.name.endsWith('ESSX)'));
const inside = (poly: Array<[number, number]>, lat: number, lon: number) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
/** No point of the legs (every 50th of each) in Örtagården, Barkarö or Enhagen. */
const clear = (path: Array<{ lat: number; lon: number }>) => path.slice(1).every((b, i) => {
  const a = path[i];
  return Array.from({ length: 51 }, (_, k) => k / 50).every(t =>
    areas.every(z => !inside(z.polygon, a.lat + (b.lat - a.lat) * t, a.lon + (b.lon - a.lon) * t)));
});

test('in and out of Johannisberg south of Örtagården and via Dingtuna, clear of its noise areas', () => {
  expect(areas).toHaveLength(3);
  expect(suggestReportingPoints(ESSX, ESSB, points).map(p => p.name)).toEqual(['ÖRTAGÅRDEN S', 'DINGTUNA']);
  expect(suggestReportingPoints(ESSB, ESSX, points).map(p => p.name)).toEqual(['DINGTUNA', 'ÖRTAGÅRDEN S']);
  expect(clear([ESSX, gate, dingtuna])).toBe(true);
  expect(clear([T05, gate])).toBe(true);
});

test("Johannisberg's circuits at 700 ft north of Enhagen, Västerås's at 1,000 ft; elsewhere 1,000 ft over the field", () => {
  expect(circuitAltitude(ESSX)).toEqual({ ft: 700, known: true });
  expect(circuitAltitude({ code: 'ESOW', elevationFt: 21 })).toEqual({ ft: 1000, known: true });
  expect(circuitAltitude({ code: 'ESSB', elevationFt: 14 })).toEqual({ ft: 1014, known: false });
  for (const [end, side] of [[rwy05, 'RIGHT'], [rwy23, 'LEFT']] as const) {
    expect(clear(circuitPattern(ESSX, end, side))).toBe(true);
  }
});

test('joined from the way in from the west: runway 23 at the start of the downwind, 05 on base; all clear of the areas', () => {
  const in23 = arrivalPlan(ESSX, rwy23, { side: 'LEFT', inbound: gate });
  expect(in23.points.map(p => p.label)).toEqual(['Join left downwind 23', 'Downwind 23', 'Base 23', 'Final 23', 'RWY 23']);
  const in05 = arrivalPlan(ESSX, rwy05, { side: 'RIGHT', inbound: gate });
  expect(in05.points.map(p => p.label)).toEqual(['Join right base 05', 'Final 05', 'RWY 05']);
  expect(clear([gate, ...in23.points])).toBe(true);
  expect(clear([gate, ...in05.points])).toBe(true);
  // Without the way in, as before: the 45° join.
  expect(arrivalPlan(ESSX, rwy23, { side: 'LEFT' }).points[0].label).toBe('Join left downwind 23');
  expect(arrivalPlan({ ...ESSX, code: 'ESOW' }, rwy23, { side: 'LEFT', inbound: gate }).points).toHaveLength(5);
});

test('a hop to Västerås is flown direct', () => {
  expect(suggestReportingPoints(ESSX, ESOW, points)).toEqual([]);
});

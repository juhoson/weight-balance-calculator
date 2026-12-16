import { crossingsAlong } from './airspace';
import { type Obstacle, obstaclesAlong } from './obstacles';
import { parsePosition } from './routePoint';
import { planVfrRoute } from './vfrRoute';
import type { AirspaceView } from '../types/route';

const dep = { code: 'AAAA', lat: 59, lon: 16, elevationFt: 100 };
const arr = { code: 'BBBB', lat: 59, lon: 18, elevationFt: 100 };

/** A box airspace, from the ground up to 5,000 ft unless given. */
const box = (id: string, type: string, [w, s, e, n]: number[], more: Partial<AirspaceView> = {}): AirspaceView => ({
  id, name: id, type, icaoClass: type === 'CTR' || type === 'TMA' ? 'C' : null, activation: null, frequencies: [],
  polygon: [[w, s], [e, s], [e, n], [w, n], [w, s]],
  lower: { ft: 0, datum: 'GND', label: 'GND' }, upper: { ft: 5000, datum: 'MSL', label: '5,000 ft MSL' }, ...more,
} as AirspaceView);

const given = (obstacles: Obstacle[], complete = true) => ({ fetchObstacles: async () => ({ obstacles, complete }) });
const plan = (airspaces: AirspaceView[], more: object = {}) => planVfrRoute(dep, arr, {
  reportingPoints: [], cruiseFt: 3000, maxWaypoints: 18, ...given([]), fetchAirspaces: async () => airspaces, ...more,
});
const at = (code: string) => ({ code, ...(parsePosition(code) as { lat: number; lon: number }) });
const routeOf = (via: string[]) => [dep, ...via.map(at), arr];

test('nothing in the way: direct', async () => {
  expect(await plan([])).toEqual({ via: [], extraNm: 0, avoided: [], remaining: [], airspaceChecked: true, obstaclesChecked: true, obstaclesAvoided: 0 });
});

test('goes around a restricted area and another field\'s control zone', async () => {
  const areas = [box('R1', 'R', [16.6, 58.9, 16.8, 59.15]), box('OTHER CTR', 'CTR', [17.2, 58.85, 17.5, 59.05])];
  const p = await plan(areas);
  expect(p.avoided.sort()).toEqual(['OTHER CTR', 'R1']);
  expect(p.remaining).toEqual([]);
  expect(p.via.length).toBeGreaterThan(0);
  expect(p.extraNm).toBeLessThan(10);
  expect(crossingsAlong(routeOf(p.via), areas)).toEqual([]);
});

test('airspace well above the cruise altitude is flown under', async () => {
  const tma = box('HIGH TMA', 'TMA', [16.6, 58.5, 17.4, 59.5], { lower: { ft: 4500, datum: 'MSL', label: '4,500 ft MSL' } } as Partial<AirspaceView>);
  expect((await plan([tma])).via).toEqual([]);
  expect((await plan([tma], { cruiseFt: 4800 })).remaining.length + (await plan([tma], { cruiseFt: 4800 })).avoided.length).toBe(1);
});

test('the departure\'s own control zone is entered, and said so', async () => {
  const p = await plan([box('HOME CTR', 'CTR', [15.8, 58.9, 16.2, 59.1])]);
  expect(p.via).toEqual([]);
  expect(p.remaining.map(c => c.airspace.name)).toEqual(['HOME CTR']);
});

test('too long a way around controlled airspace: straight through, and said so; a prohibited area never', async () => {
  const wide = [16.9, 58, 17.1, 60];
  const through = await plan([box('WIDE', 'TMA', wide)]);
  expect(through.via).toEqual([]);
  expect(through.remaining.map(c => c.airspace.name)).toEqual(['WIDE']);
  const around = await plan([box('WIDE', 'P', wide)]);
  expect(around.remaining).toEqual([]);
  expect(around.avoided).toEqual(['WIDE']);
});

test('airspace the detour meets, not near the direct line, is asked for and avoided too', async () => {
  const first = box('R1', 'R', [16.9, 58.95, 17.1, 59.2]);
  const second = box('R2', 'R', [16.8, 58.8, 17.2, 58.94]);
  const fetchAirspaces = jest.fn().mockResolvedValueOnce([first]).mockResolvedValue([first, second]);
  const p = await plan([], { fetchAirspaces });
  expect(fetchAirspaces.mock.calls.length).toBeGreaterThan(1);
  expect(p.remaining).toEqual([]);
  expect(crossingsAlong(routeOf(p.via), [first, second])).toEqual([]);
});

test('by the reporting points; without airspace data it says nothing was checked', async () => {
  const vrp = { airport: 'AAAA', name: 'EXIT', lat: 59.03, lon: 16.2, compulsory: true, code: '590148N0161200E' };
  const p = await plan([], { reportingPoints: [vrp], fetchAirspaces: async () => { throw new Error('down'); } });
  expect(p.via).toEqual([vrp.code]);
  expect(p.airspaceChecked).toBe(false);
});

test('reporting points too far round are left out, except a field\'s own way in and out (Johannisberg\'s Dingtuna)', async () => {
  const far = { airport: 'AAAA', name: 'BEHIND', lat: 59, lon: 15.68, compulsory: true, code: '590000N0154048E' };
  expect((await plan([], { reportingPoints: [far] })).via).toEqual([]);
  const own = { ...far, mandatory: true };
  expect((await plan([], { reportingPoints: [own] })).via).toEqual([own.code]);
});

test('a long flight east-west is clear as flown on the great circle', async () => {
  const from = { code: 'W', lat: 60, lon: 10, elevationFt: 0 }, to = { code: 'E', lat: 60, lon: 20, elevationFt: 0 };
  const r = box('R1', 'R', [14.5, 59.9, 15.5, 60.5]);
  const p = await planVfrRoute(from, to, { reportingPoints: [], cruiseFt: 3000, maxWaypoints: 18, ...given([]), fetchAirspaces: async () => [r] });
  expect(p.avoided).toEqual(['R1']);
  expect(crossingsAlong([from, ...p.via.map(at), to], [r])).toEqual([]);
});

test('no more waypoints than a route can have', async () => {
  const p = await plan([box('R1', 'R', [16.6, 58.9, 16.8, 59.15])], { maxWaypoints: 0 });
  expect(p.via).toEqual([]);
  expect(p.remaining.map(c => c.airspace.name)).toEqual(['R1']);
});

const mast = (lat: number, lon: number, topFt: number) => ({ lat, lon, topFt, heightFt: 900, type: 'WINDMILL', name: `M${lat},${lon}`, lit: true });

test('goes around a wind farm it would be too low over, as one; not around lower ones', async () => {
  const farm = [16.9, 16.93, 16.96, 17].flatMap(lon => [58.99, 59.0, 59.01].map(lat => mast(lat, lon, 2800)));
  const p = await plan([], given(farm));
  expect(p.obstaclesAvoided).toBeGreaterThan(0);
  expect(p.via.length).toBeGreaterThan(0);
  expect(p.extraNm).toBeLessThan(5);
  expect(obstaclesAlong(farm, routeOf(p.via), () => 3000, 0.5)).toEqual([]);
  expect((await plan([], given(farm.map(o => ({ ...o, topFt: 2400 }))))).via).toEqual([]);
});

test('masts by the airfields are not gone around; without the list it says so', async () => {
  expect((await plan([], given([mast(59, 16.03, 900), mast(59, 17.97, 900)]))).via).toEqual([]);
  expect((await plan([], given([], false))).obstaclesChecked).toBe(false);
});

test('a few miles more are flown around known heights, not around unknown ones', async () => {
  const line = Array.from({ length: 11 }, (_, i) => mast(58.9 + i * 0.02, 17, 2900));
  expect((await plan([], given(line))).obstaclesAvoided).toBeGreaterThan(0);
  const wall = Array.from({ length: 17 }, (_, i) => ({ ...mast(58.85 + i * 0.02, 17, 2900), basis: 'ASSUMED' as const }));
  expect((await plan([], given(wall))).via).toEqual([]);
  expect((await plan([], given(wall.map(o => ({ ...o, basis: 'STATED' as const }))))).via.length).toBeGreaterThan(0);
});

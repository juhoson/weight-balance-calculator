import { groundEstimate, groundUnder, heightsAlong, lowestHeight, lowStretches } from './heightAboveGround';

const flat = (n: number, at: (nm: number) => number) => Array.from({ length: n + 1 }, (_, nm) => ({ nm, ft: at(nm) }));
const level = [{ nm: 0, ft: 3000 }, { nm: 40, ft: 3000 }];

test('a ridge: caution under 1,000 ft, a warning under 500', () => {
  const heights = heightsAlong(flat(40, nm => (nm === 20 ? 2800 : nm === 19 || nm === 21 ? 2200 : 500)), level, 40);
  expect(lowStretches(heights, 40).map(s => [s.fromNm, s.toNm, s.lowest.aglFt, s.warn]))
    .toEqual([[19, 19, 800, false], [20, 20, 200, true], [21, 21, 800, false]]);
  expect(lowestHeight(heights, 40)).toMatchObject({ nm: 20, aglFt: 200 });
});

test('low near the airfields is expected, but not ground above the path', () => {
  const path = [{ nm: 0, ft: 100 }, { nm: 5, ft: 3000 }, { nm: 35, ft: 3000 }, { nm: 40, ft: 1100 }];
  expect(lowStretches(heightsAlong(flat(40, () => 100), path, 40), 40)).toEqual([]);
  const hill = lowStretches(heightsAlong(flat(40, nm => (nm === 2 ? 2000 : 100)), path, 40), 40);
  expect(hill).toHaveLength(1);
  expect(hill[0]).toMatchObject({ fromNm: 2, warn: true });
});

test('samples are stretched to the route, and nothing is known without them', () => {
  expect(heightsAlong(flat(10, () => 0), level, 40)[5].nm).toBe(20);
  expect(heightsAlong([], level, 40)).toEqual([]);
  expect(lowestHeight([], 40)).toBeNull();
});

test('in flight: the highest ground around, or nothing where the samples are far apart', () => {
  const profile = flat(10, nm => (nm === 6 ? 2000 : 100));
  const here = { lat: 60, lon: 15 };
  expect(groundUnder(here, { alongNm: 5.2, offNm: 0.1 }, profile, null)).toBe(2000);
  expect(groundUnder(here, { alongNm: 1.2, offNm: 0.1 }, profile, null)).toBe(100);
  expect(groundUnder(here, { alongNm: 5.2, offNm: 2 }, profile, null)).toBeNull(); // off the route
  expect(groundUnder(here, { alongNm: 5, offNm: 0 }, profile.map(t => ({ ...t, nm: t.nm * 5 })), null)).toBeNull();
  const grid = { south: 59.99, west: 14.99, dLat: 1 / 60, dLon: 1 / 30, rows: 2, cols: 2, ft: [100, 200, 900, 300] };
  expect(groundUnder(here, null, null, grid)).toBe(900);
  expect(groundUnder(here, null, null, { ...grid, dLat: 5 / 60 })).toBeNull();
  expect(groundUnder(here, null, null, { ...grid, ft: [100, NaN, 900, 300] })).toBeNull();
});

test('for the readout: the ground as best known, between the samples, not the highest around', () => {
  const profile = flat(10, nm => (nm === 6 ? 2000 : 100));
  const here = { lat: 60, lon: 15 };
  expect(groundEstimate(here, { alongNm: 5.5, offNm: 0.1 }, profile, null)).toBeCloseTo(1050);
  expect(groundEstimate(here, { alongNm: 1.2, offNm: 0.1 }, profile, null)).toBeCloseTo(100);
  // In a grid square: the corners blended by where in it (the highest, 900, is a corner away).
  const grid = { south: 59.99, west: 14.99, dLat: 1 / 60, dLon: 1 / 30, rows: 2, cols: 2, ft: [100, 200, 900, 300] };
  const g = groundEstimate(here, null, null, grid) as number;
  expect(g).toBeGreaterThan(100);
  expect(g).toBeLessThan(900);
  expect(groundEstimate(here, null, null, { ...grid, ft: [100, NaN, 900, 300] })).toBeNull();
});

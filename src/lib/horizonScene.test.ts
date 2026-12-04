import { Cover, type CoverAt } from './landcover';
import { groundPicture, groundRings, obstaclesSeen, trafficSeen, waypointSeen } from './horizonScene';
import type { Obstacle } from './obstacles';
import type { TrafficNear } from './traffic';

const eye = { lat: 59.5, lon: 17.0, altFt: 2000, trackDeg: 0 };
const k = Math.cos((59.5 * Math.PI) / 180);
const east = (nm: number) => eye.lon + nm / (60 * k);

it('colours the ground ahead by what it is: a lake to the right, forest to the left, fields beyond', () => {
  const cover: CoverAt = p => (p.lat > eye.lat + 3 / 60 ? Cover.FIELD : p.lon > eye.lon ? Cover.LAKE : Cover.FOREST);
  const patches = groundPicture(eye, cover, () => 0);
  const of = (c: Cover) => patches.filter(g => g.cover === c);
  expect(of(Cover.LAKE).length).toBeGreaterThan(0);
  expect(of(Cover.LAKE).every(g => g.points.every(([x]) => x >= -0.01))).toBe(true);
  expect(of(Cover.FOREST).every(g => g.points.every(([x]) => x <= 0.01))).toBe(true);
  // All below the horizon, the fields (further) nearer it, and fainter.
  expect(patches.every(g => g.points.every(([, y]) => y < 0))).toBe(true);
  const fieldY = Math.min(...of(Cover.FIELD).flatMap(g => g.points.map(([, y]) => y)));
  const lakeY = Math.min(...of(Cover.LAKE).flatMap(g => g.points.map(([, y]) => y)));
  expect(fieldY).toBeGreaterThan(lakeY);
  expect(Math.min(...of(Cover.FIELD).map(g => g.opacity))).toBeLessThan(Math.max(...of(Cover.LAKE).map(g => g.opacity)));
  // Without the map there: nothing drawn.
  expect(groundPicture(eye, () => null, () => 0)).toEqual([]);
});

it('obstacles ahead stand up from the ground, red when their top is near or above the aircraft', () => {
  const mast = (nm: number, topFt: number): Obstacle => ({ lat: eye.lat + nm / 60, lon: eye.lon, topFt, heightFt: 300, type: 'TOWER', name: '', lit: false });
  const [low, high] = obstaclesSeen(eye, [mast(2, 600), mast(2.5, 1900), mast(8, 600)], 500);
  expect(low.top[1]).toBeGreaterThan(low.base[1]);
  expect(low.warn).toBe(false);
  expect(low.label).toBe('600');
  expect(high.warn).toBe(true);
  expect(obstaclesSeen(eye, [mast(8, 600), mast(-2, 600)], 500)).toEqual([]); // too far, behind
});

it('traffic where it is: above the horizon when higher, marked when in conflict', () => {
  const t = (nm: number, eastNm: number, altFt: number, conflict = false) => ({
    hex: 'abc', lat: eye.lat + nm / 60, lon: east(eastNm), altFt, trackDeg: 180, gsKt: 100, vsFpm: 0, onGround: false,
    nm: Math.hypot(nm, eastNm), bearingDeg: 0, clock: 12, dAltFt: altFt - eye.altFt, cpa: null, conflict,
  }) as unknown as TrafficNear;
  const [a, b] = trafficSeen(eye, [t(3, 1, 2500), t(1, 0, 1800, true)]);
  expect(a.at[0]).toBeGreaterThan(0);
  expect(a.at[1]).toBeGreaterThan(0);
  expect(a).toMatchObject({ level: 'near', label: '+05', above: true });
  expect(b).toMatchObject({ level: 'conflict', above: false });
  expect(b.at[1]).toBeLessThan(0);
});

it('the next waypoint: its bearing off the track and where it is on the ground', () => {
  const ahead = waypointSeen(eye, { lat: eye.lat + 10 / 60, lon: east(10) }, 0, 'ESOW');
  expect(ahead.relDeg).toBeCloseTo(45, 0);
  expect(ahead.nm).toBeCloseTo(14.1, 0);
  expect(ahead.at![0]).toBeCloseTo(45, 0);
  expect(ahead.at![1]).toBeLessThan(0);
  const behind = waypointSeen(eye, { lat: eye.lat - 5 / 60, lon: eye.lon - 0.01 }, 0, 'ESSA');
  expect(Math.abs(behind.relDeg)).toBeGreaterThan(170);
  expect(behind.at).toBeNull();
});

it('the ground in bands about a degree tall as seen, near and far, from low and high', () => {
  for (const ft of [300, 1500, 5000]) {
    const rings = groundRings(ft);
    expect(rings[rings.length - 1]).toBe(11);
    const down = rings.map(nm => (Math.atan(ft / 6076.12 / nm) * 180) / Math.PI);
    expect(down[0]).toBeCloseTo(60, 5); // the nearest: below the bottom of the picture
    for (let i = 0; i + 1 < down.length; i++) expect(down[i] - down[i + 1]).toBeLessThanOrEqual(1.0001);
    expect(rings.length).toBeLessThan(80);
  }
});

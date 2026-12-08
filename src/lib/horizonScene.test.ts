import { Cover, type CoverAt } from './landcover';
import { groundPicture, obstaclesSeen, trafficSeen, waypointSeen } from './horizonScene';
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

it('the ground is in squares fixed to it: a little further on, the same patches, moved a little (no flicker)', () => {
  // Blotches of forest and fields, about 300 m across.
  const cover: CoverAt = p => ((Math.floor(p.lat * 360) + Math.floor(p.lon * 180)) % 3 === 0 ? Cover.FOREST : Cover.FIELD);
  const before = groundPicture(eye, cover, () => 0);
  // 1/30 s at 4 × 110 kt: about 8 m on.
  const after = groundPicture({ ...eye, lat: eye.lat + 0.0045 / 60 }, cover, () => 0);
  expect(before.length).toBeGreaterThan(20);
  // Nearly all the same squares, each only a little moved; a few near ones split or joined as they come closer.
  const moved = (a: typeof before[0], b: typeof before[0]) => a.cover === b.cover && a.points.length === b.points.length
    && a.points.every(([x, y], m) => Math.abs(x - b.points[m][0]) < 1 && Math.abs(y - b.points[m][1]) < 1);
  const kept = after.filter(g => before.some(b => moved(g, b)));
  expect(kept.length / after.length).toBeGreaterThan(0.9);
});

it('not too much to draw, low and high', () => {
  const cover: CoverAt = p => ((Math.floor(p.lat * 720) + Math.floor(p.lon * 400)) % 2 === 0 ? Cover.FOREST : Cover.FIELD);
  for (const ft of [300, 1500, 5000]) {
    groundPicture({ ...eye, altFt: ft }, cover, () => 0);
    const t = performance.now();
    const patches = groundPicture({ ...eye, altFt: ft, lat: eye.lat + 0.001 }, cover, () => 0);
    // Worked out again many times a second.
    expect(performance.now() - t).toBeLessThan(60);
    expect(patches.length).toBeLessThan(2500);
  }
});

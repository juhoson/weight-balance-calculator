import { bankFor, headingFromWind, metarWind, nextTurn, pathAngle, predictFix } from './hud';

it('a standard-rate turn at 100 kt is about 15° of bank', () => {
  expect(bankFor(3, 100)).toBeCloseTo(15.1, 0);
  expect(bankFor(-3, 100)).toBeCloseTo(-15.1, 0);
  expect(bankFor(3, 10)).toBe(0); // taxiing
  expect(bankFor(30, 120)).toBe(60);
});

it('smooths the turn rate, the short way round through north', () => {
  let t = nextTurn(null, 350, 0, 100);
  expect(t.dps).toBe(0);
  t = nextTurn(t, 356, 2000, 100); // 3°/s right
  expect(t.dps).toBeCloseTo(1.2);
  t = nextTurn(t, 2, 4000, 100);
  expect(t.dps).toBeCloseTo(1.92);
  expect(nextTurn(t, 2, 30_000, 100).dps).toBe(0); // a gap: start again
});

it('a 500 ft/min descent at 70 kt is about a 4° path', () => {
  expect(pathAngle(-500, 70)).toBeCloseTo(-4.0, 1);
  expect(pathAngle(null, 70)).toBe(0);
});

describe('predictFix', () => {
  const f = { lat: 59.5, lon: 16.6, altFt: 2000, trackDeg: 0, speedKt: 120, vsFpm: 600 };

  test('straight on: moved on by the ground speed, climbed by the climb rate', () => {
    const p = predictFix(f, 0, 1);
    expect((p.lat - f.lat) * 60 * 3600).toBeCloseTo(120, 3); // 120 kt for a second, in NM per hour
    expect(p.lon).toBeCloseTo(f.lon, 9);
    expect(p.altFt).toBeCloseTo(2010, 6);
    expect(p.trackDeg).toBe(0);
  });

  test('in a turn: the track turns on, the position follows the arc', () => {
    const p = predictFix({ ...f, trackDeg: 358 }, 3, 2);
    expect(p.trackDeg).toBeCloseTo(4, 6);
    expect(p.lon).toBeGreaterThan(f.lon); // half way through, the track is 001°: a little east
    expect(predictFix(f, -3, 2).trackDeg).toBeCloseTo(354, 6);
  });

  test('standing still or without a track: only the altitude moves; taxiing: straight on, no turn', () => {
    expect(predictFix({ ...f, speedKt: 2 }, 3, 1)).toMatchObject({ lat: f.lat, lon: f.lon, trackDeg: 0 });
    const taxiing = predictFix({ ...f, speedKt: 10 }, 3, 1);
    expect(taxiing.trackDeg).toBe(0);
    expect((taxiing.lat - f.lat) * 60 * 1852).toBeCloseTo(10 * 1852 / 3600, 1);
    expect(predictFix({ ...f, trackDeg: null }, 3, 1)).toMatchObject({ lat: f.lat, lon: f.lon });
    expect(predictFix(f, 0, 0)).toEqual(f);
  });
});

describe('the heading from the track and the wind', () => {
  // ESSX RWY 05 final, 12 Dec 2026: track 050°, 66 kt over the ground, ESOW METAR 330°/12 kt.
  const metar = metarWind({ windDirTrue: 330, windKt: 12 });
  it('crabbed into a wind from the left: the nose left of the track, the track drifting right of it', () => {
    const h = headingFromWind(50, 66, metar);
    expect(h).not.toBeNull();
    expect(h?.driftDeg).toBeGreaterThan(8);
    expect(h?.driftDeg).toBeLessThan(12);
    expect(h?.headingDeg).toBeCloseTo(50 - (h?.driftDeg ?? 0), 5);
  });
  it('a headwind turns nothing; slow, calm or variable says nothing', () => {
    expect(headingFromWind(330, 80, metar)?.driftDeg).toBeCloseTo(0, 5);
    expect(headingFromWind(50, 20, metar)).toBeNull();
    expect(metarWind({ windDirTrue: null, windKt: 0 })).toBeNull();
    expect(metarWind({ windDirTrue: 330, windKt: 12, windVariable: true })).toBeNull();
  });
});

import { flightDirector, plannedAltFt, verticalPlan } from './flightDirector';

// 30 NM due north, from a field at 100 ft to one at 200 ft; cruise 3,000 ft at 100 kt, climb 700 ft/min at 70 kt.
const a = { lat: 59.0, lon: 17.0 };
const b = { lat: 59.5, lon: 17.0 };
const path = [a, b];
const v = verticalPlan(path, { depFt: 100, arrFt: 200, cruiseFt: 3000, climbFpm: 700, climbKt: 70, cruiseKt: 100 });
const at = (nm: number, eastNm = 0) => ({ lat: a.lat + nm / 60, lon: a.lon + eastNm / (60 * Math.cos((59 * Math.PI) / 180)) });

it('plans the climb, cruise, descent and approach as the demo flies them', () => {
  expect(v.totalNm).toBeCloseTo(30, 1);
  expect(plannedAltFt(v, 0)).toBe(100);
  expect(plannedAltFt(v, 1)).toBeCloseTo(100 + 600, 0); // 700 ft/min at 70 kt: 600 ft/NM
  expect(plannedAltFt(v, 10)).toBe(3000);
  // The descent at 500 ft/min at 100 kt (300 ft/NM) to 1,000 ft above the field, then 3.5° (~371 ft/NM) to it.
  const end = v.totalNm;
  expect(plannedAltFt(v, end)).toBeCloseTo(200, 0);
  expect(plannedAltFt(v, end - 1)).toBeCloseTo(200 + 371.6, 0);
  expect(plannedAltFt(v, end - 2.69 - 2)).toBeCloseTo(1200 + 600, -1);
});

it('on the route and at the planned altitude: wings level, level flight; the line only for the descent', () => {
  const fd = flightDirector(path, v, { ...at(15), altFt: 3000, trackDeg: 0, speedKt: 100 })!;
  expect(fd.bankDeg).toBeCloseTo(0, 1);
  expect(fd.pathDeg).toBeCloseTo(0, 1);
  expect(fd.xtkNm).toBeCloseTo(0, 2);
  expect(fd.targetFt).toBe(3000);
  // En route at the cruise: no line.
  expect(fd.line).toEqual([]);
  // Near the top of descent, only the way down: from where it starts, straight ahead and below the horizon.
  const tod = flightDirector(path, v, { ...at(v.totalNm - 12), altFt: 3000, trackDeg: 0, speedKt: 100 })!;
  expect(tod.line).toHaveLength(1);
  expect(tod.line[0].every(([x, y]) => Math.abs(x) < 0.5 && y < 0)).toBe(true);
  // Low on the climb, the route ahead climbs above the horizon.
  const low = flightDirector(path, v, { ...at(3), altFt: 1000, trackDeg: 0, speedKt: 70 })!;
  expect(low.line[0][low.line[0].length - 1][1]).toBeGreaterThan(1);
});

it('right of the route: bank left back onto it (up to a standard-rate turn), and the route seen to the left', () => {
  const fd = flightDirector(path, v, { ...at(15, 0.5), altFt: 3000, trackDeg: 0, speedKt: 100 })!;
  expect(fd.xtkNm).toBeCloseTo(0.5, 2);
  expect(fd.bankDeg).toBeLessThan(-10);
  expect(fd.bankDeg).toBeGreaterThanOrEqual(-16); // standard rate at 100 kt is ~15°
  // On the climb, the line is there: seen to the left.
  const climbing = flightDirector(path, v, { ...at(3, 0.5), altFt: 1500, trackDeg: 0, speedKt: 70 })!;
  expect(climbing.line[0][0][0]).toBeLessThan(0);
});

it('intercepting at 90°: turn towards the route', () => {
  const fd = flightDirector(path, v, { ...at(15, -0.3), altFt: 3000, trackDeg: 90, speedKt: 100 })!;
  expect(fd.bankDeg).toBeLessThan(0); // heading east, the route is behind-left: turn left
});

it('low on the climb: climb more; high on the approach: descend more', () => {
  expect(flightDirector(path, v, { ...at(3), altFt: 1000, trackDeg: 0, speedKt: 70 })!.pathDeg).toBeGreaterThan(4);
  const approach = flightDirector(path, v, { ...at(28.5), altFt: 1500, trackDeg: 0, speedKt: 70 })!;
  expect(approach.pathDeg).toBeLessThan(-3.5);
  expect(approach.pathDeg).toBeGreaterThanOrEqual(-6);
});

it('nothing to direct on the ground, without a track or altitude, or with the route flown', () => {
  expect(flightDirector(path, v, { ...at(0), altFt: 100, trackDeg: 0, speedKt: 20 })).toBeNull();
  expect(flightDirector(path, v, { ...at(10), altFt: null, trackDeg: 0, speedKt: 100 })).toBeNull();
  expect(flightDirector(path, v, { ...at(10), altFt: 3000, trackDeg: null, speedKt: 100 })).toBeNull();
  expect(flightDirector(path, v, { ...b, altFt: 200, trackDeg: 0, speedKt: 60 })).toBeNull();
});

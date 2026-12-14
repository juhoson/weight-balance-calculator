import { endAlong } from './horizonRunway';
import { landingOn, shortOfThreshold } from './landingObstacles';

// ESSX 23: threshold to the north-east, landing towards 232°. The Västerås chimney 1.4 NM past it.
const start = { lat: 59.5825, lon: 16.6440 };
const rw = { ident: '23', start, end: endAlong(start, 232, 2600), widthM: 23, elevationFt: 21 };
const chimney = { ...endAlong(start, 232, 1.4 * 6076), topFt: 384 };
const mastShort = { ...endAlong(start, 52, 0.8 * 6076), topFt: 300 };

it('on final or over the runway, descending: landing; climbing away (a go-around) or high: not', () => {
  const final = { ...endAlong(start, 52, 1.0 * 6076), altFt: 21 + 300, trackDeg: 232, speedKt: 67, vsFpm: -500 };
  expect(landingOn(final, rw)).toBe(true);
  const flare = { ...endAlong(start, 232, 600), altFt: 21 + 10, trackDeg: 232, speedKt: 58, vsFpm: -100 };
  expect(landingOn(flare, rw)).toBe(true);
  expect(landingOn({ ...flare, vsFpm: 700 }, rw)).toBe(false); // going around
  expect(landingOn({ ...flare, altFt: 21 + 900 }, rw)).toBe(false); // overflying high
  expect(landingOn({ ...final, trackDeg: 52 }, rw)).toBe(false); // flying the other way
  // Turning final (40° to go, 1.2 NM out, 0.4 NM off the centreline, 350 ft): landing too; a crosswind leg isn't.
  const turning = { ...endAlong(endAlong(start, 52, 1.2 * 6076), 142, 0.4 * 6076), altFt: 21 + 350, trackDeg: 192, speedKt: 65, vsFpm: -400 };
  expect(landingOn(turning, rw)).toBe(true);
  expect(landingOn({ ...turning, trackDeg: 142 }, rw)).toBe(false);
  expect(landingOn({ ...turning, altFt: 21 + 1500 }, rw)).toBe(false);
});

it('while landing, only the obstacles short of the threshold are warned of', () => {
  expect(shortOfThreshold([chimney, mastShort], rw)).toEqual([mastShort]);
});

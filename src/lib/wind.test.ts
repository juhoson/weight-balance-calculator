import { components, finalWind, flightMinutes, onFinal, runwayWinds, isGrass, seasonalRunways } from './wind';
import type { Metar, Runway } from '../types/route';

const metar = (dir: number | null, kt: number, gust: number | null = null): Metar => ({
  station: 'ESOW', raw: '', observedAt: null, flightCategory: 'VFR', windDirTrue: dir, windVariable: dir === null,
  windKt: kt, gustKt: gust, visibilityM: 10000, ceilingFt: null, tempC: null, dewpointC: null, qnhHpa: null,
});
const essx: Runway[] = [
  { le: '05', he: '23', lengthFt: 2788, surface: 'ASP', leHeadingTrue: 50, heHeadingTrue: 230, headingEstimated: true },
  { le: '16', he: '34', lengthFt: null, surface: 'GRASS', leHeadingTrue: 160, heHeadingTrue: 340, headingEstimated: true },
];

it('splits wind into head- and crosswind', () => {
  const straight = components(230, 10, 230);
  expect(straight.head).toBeCloseTo(10);
  expect(straight.cross).toBeCloseTo(0);
  const across = components(320, 10, 230); // from the right
  expect(across.head).toBeCloseTo(0);
  expect(across.cross).toBeCloseTo(10);
});

it('ranks runway ends by headwind and reports gust crosswind', () => {
  const winds = runwayWinds(metar(250, 12, 22), essx);
  expect(winds[0]).toMatchObject({ runway: '23', headwindKt: 11, crosswindKt: 4, crossFrom: 'right', gustCrosswindKt: 8 });
  expect(winds[3].runway).toBe('05'); // 16 and 34 are both pure crosswind, in between
  expect(winds.find(w => w.runway === '05')?.headwindKt).toBe(-11); // tailwind
});

it('has nothing to say about variable or calm wind', () => {
  expect(runwayWinds(metar(null, 3), essx)).toEqual([]);
  expect(runwayWinds(null, essx)).toEqual([]);
});

it('estimates flight time, rounded up to 5 minutes', () => {
  expect(flightMinutes(175, 107)).toBe(100); // 98 min -> 1:40
  expect(flightMinutes(0, 107)).toBe(0);
  expect(flightMinutes(3, 107)).toBe(5);
});

describe('seasonalRunways', () => {
  const grass = { le: '16', he: '34', lengthFt: null, surface: 'GRASS', leHeadingTrue: 160, heHeadingTrue: 340, headingEstimated: true };
  const asphalt = { ...grass, le: '05', he: '23', surface: 'ASP', leHeadingTrue: 50, heHeadingTrue: 230 };
  const nov = new Date(2026, 10, 20);
  const jul = new Date(2026, 6, 15);

  it('leaves grass out in the northern winter only', () => {
    expect(seasonalRunways([asphalt, grass], nov, 59).excluded).toEqual([grass]);
    expect(seasonalRunways([asphalt, grass], jul, 59).excluded).toEqual([]);
    expect(seasonalRunways([asphalt, grass], jul, -33).excluded).toEqual([grass]);
  });

  it('keeps grass when the field has nothing else', () => {
    expect(seasonalRunways([grass], nov, 59)).toEqual({ usable: [grass], excluded: [], grassOnly: true });
  });

  it('recognises grass surface codes but not gravel', () => {
    expect(['GRASS', 'Turf', 'GRS', 'sod', 'GRE'].every(isGrass)).toBe(true);
    expect(['ASP', 'GRVL', 'GRAVEL', 'CON'].some(isGrass)).toBe(false);
  });
});

describe('on final', () => {
  // Runway 36: threshold at 59.5 N, the far end 1.2 NM north; field at 50 ft.
  const rw = { start: { lat: 59.5, lon: 16.6 }, end: { lat: 59.52, lon: 16.6 }, elevationFt: 50 };
  const at = (nmSouth: number, nmEast = 0) => ({ lat: 59.5 - nmSouth / 60, lon: 16.6 + nmEast / (60 * Math.cos((59.5 * Math.PI) / 180)) });
  const f = { ...at(2), trackDeg: 2, altFt: 700, speedKt: 70 };

  test('short of the threshold, on the centreline, along it and low', () => {
    expect(onFinal(f, rw)).toBe(true);
    expect(onFinal({ ...f, ...at(2, 0.4), trackDeg: 345 }, rw)).toBe(true);
  });

  test('not past it, off it, crossing it, high or slow', () => {
    expect(onFinal({ ...f, ...at(-0.5) }, rw)).toBe(false);
    expect(onFinal({ ...f, ...at(5) }, rw)).toBe(false);
    expect(onFinal({ ...f, ...at(2, 1) }, rw)).toBe(false);
    expect(onFinal({ ...f, trackDeg: 90 }, rw)).toBe(false);
    expect(onFinal({ ...f, altFt: 3000 }, rw)).toBe(false);
    expect(onFinal({ ...f, speedKt: 10 }, rw)).toBe(false);
  });

  test('the METAR wind on the runway: head or tail, and the crosswind with its gusts', () => {
    const m = (windDirTrue: number | null, windKt: number | null, gustKt: number | null = null) => ({
      station: 'ESXX', raw: '', observedAt: null, flightCategory: null, windDirTrue, windVariable: windDirTrue == null,
      windKt, gustKt, visibilityM: null, ceilingFt: null, tempC: null, dewpointC: null, qnhHpa: null,
    });
    expect(finalWind(m(270, 10, 20), 0)).toMatchObject({ headKt: 0, crossKt: 10, crossFrom: 'left', gustCrossKt: 20 });
    expect(finalWind(m(30, 10), 0)).toMatchObject({ headKt: 9, crossKt: 5, crossFrom: 'right', gustCrossKt: null });
    expect(finalWind(m(180, 8), 0)?.headKt).toBe(-8);
    expect(finalWind(m(null, 4), 0)).toMatchObject({ dirTrue: null, kt: 4 });
    expect(finalWind(m(null, null), 0)).toBeNull();
    expect(finalWind(null, 0)).toBeNull();
  });
});

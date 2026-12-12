import { defaultWidthM, endAlong, horizonRunwayOf, runwayAxis, runwayPicture, type HorizonRunway, runwayMarkings, windOnRunway } from './horizonRunway';

// A runway 2,000 m long heading north (00), 30 m wide, at 100 ft.
const start = { lat: 59.6, lon: 16.6 };
const rwy: HorizonRunway = { ident: '36', start, end: endAlong(start, 0, 2000 / 0.3048), widthM: 30, elevationFt: 100 };
/** `nm` south of the threshold, on the extended centreline. */
const onFinal = (nm: number) => ({ lat: start.lat - nm / 60, lon: start.lon });
const ftOnGlide = (nm: number, glideDeg = 3) => 100 + Math.tan((glideDeg * Math.PI) / 180) * nm * 6076.12;

it('knows the runway\'s length and heading from its two ends', () => {
  const { lengthM, headingDeg } = runwayAxis(rwy);
  expect(lengthM).toBeCloseTo(2000, 0);
  expect(headingDeg).toBeCloseTo(0, 3);
  expect(defaultWidthM(8000)).toBe(45);
  expect(defaultWidthM(2788)).toBe(30);
  expect(defaultWidthM(null)).toBe(30);
});

it('on a 3° final, the threshold is 3° below the horizon, straight ahead, and the runway narrows away', () => {
  const pic = runwayPicture(rwy, { ...onFinal(2), altFt: ftOnGlide(2), trackDeg: 0 })!;
  expect(pic.nm).toBeCloseTo(2, 2);
  expect(pic.threshold![0]).toBeCloseTo(0, 3);
  expect(pic.threshold![1]).toBeCloseTo(-3, 1);
  expect(pic.numbers).not.toBeNull();
  const nearLeft = pic.outline[0], farLeft = pic.outline[16], farRight = pic.outline[17], nearRight = pic.outline[33];
  expect(nearLeft[0]).toBeLessThan(0);
  expect(nearRight[0]).toBeGreaterThan(0);
  expect(nearRight[0] - nearLeft[0]).toBeGreaterThan(farRight[0] - farLeft[0]); // perspective
  expect(farLeft[1]).toBeGreaterThan(nearLeft[1]); // the far end is nearer the horizon
  expect(pic.dashes.length).toBeGreaterThan(20);
  // The extended centreline runs back under the aircraft: straight down the middle, below the threshold.
  expect(pic.approach.every(p => Math.abs(p[0]) < 1e-6)).toBe(true);
});

it('off to the side when the track points elsewhere, and gone when it is behind or too far', () => {
  const right = runwayPicture(rwy, { ...onFinal(3), altFt: ftOnGlide(3), trackDeg: 340 })!;
  expect(right.threshold![0]).toBeCloseTo(20, 0);
  expect(runwayPicture(rwy, { ...onFinal(3), altFt: ftOnGlide(3), trackDeg: 180 })).toBeNull();
  expect(runwayPicture(rwy, { ...onFinal(12), altFt: 3000, trackDeg: 0 })).toBeNull();
});

it('lined up for takeoff, the runway runs ahead to the horizon from just below the eye', () => {
  const pic = runwayPicture(rwy, { ...start, altFt: 100, trackDeg: 0 });
  expect(pic).not.toBeNull();
  // A few metres up: everything ahead is just below the horizon, the far end nearly on it.
  expect(pic!.outline[16][1]).toBeLessThan(0);
  expect(pic!.outline[16][1]).toBeGreaterThan(-0.2);
  // On the threshold: its numbers painted just ahead; no label, no extended centreline.
  expect(pic!.threshold).toBeNull();
  expect(pic!.numbers).not.toBeNull();
  expect(pic!.approach).toEqual([]);
  // Its near corners wide out to the sides, as from the cockpit (inside the picture's 75 degrees).
  expect(Math.abs(pic!.outline[0][0])).toBeLessThan(75);
  // Facing away from it (taking off the other way): not drawn.
  expect(runwayPicture(rwy, { ...rwy.end, altFt: 100, trackDeg: 0 })).toBeNull();
});

it('builds the runway from the layout\'s far end, else the runway data\'s, else its length', () => {
  const field = {
    code: 'ESXX', name: 'Test', type: 'small_airport', lat: 59.6, lon: 16.6, elevationFt: 120, country: 'SE', municipality: '',
    runways: [{ le: '01', he: '19', lengthFt: 8000, surface: 'ASP', leHeadingTrue: 0, heHeadingTrue: 180, headingEstimated: false,
      leLat: 59.59, leLon: 16.6, heLat: 59.61, heLon: 16.6 }],
  };
  const end = { runway: '01', headingDeg: 0, lengthFt: 8000 };
  const thr = { lat: 59.59, lon: 16.6 };
  const layout = { code: 'ESXX', available: true, features: [
    { kind: 'runway', ref: '01/19', widthM: 40, surface: 'asphalt', points: [[59.5901, 16.6], [59.6098, 16.6]] as Array<[number, number]> },
  ] };
  expect(horizonRunwayOf(field, end, thr, layout)).toEqual({ ident: '01', start: thr, end: { lat: 59.6098, lon: 16.6 }, widthM: 40, elevationFt: 120, paved: true });
  expect(horizonRunwayOf(field, end, thr, null)).toMatchObject({ end: { lat: 59.61, lon: 16.6 }, widthM: 45 });
  const bare = { ...field, runways: [{ ...field.runways[0], heLat: null, heLon: null }] };
  const r = horizonRunwayOf(bare, end, thr, null);
  expect(runwayAxis(r).lengthM).toBeCloseTo(8000 * 0.3048, 0);
});

it('lined up on the runway: drawn from just ahead of the nose, filling the bottom of the view', () => {
  const pic = runwayPicture(rwy, { ...start, altFt: 100, trackDeg: 0 })!;
  const ys = pic.outline.map(([, y]) => y);
  // Its near corners a few metres ahead from a 2 m eye: well below the horizon (from 40 m ahead it was under 3 degrees).
  expect(Math.min(...ys)).toBeLessThan(-6);
  expect(pic.outline.every(([x]) => Math.abs(x) < 75)).toBe(true);
  expect(pic.numbers).not.toBeNull();
});

describe('the wind on the runway', () => {
  // ESSX 05 (heading about 050°), 0.5 NM out at 300 ft, METAR 330°/12: a crosswind from the left.
  const start = { lat: 59.578, lon: 16.63 };
  const rwy = { ident: '05', start, end: endAlong(start, 50, 2900), widthM: 23, elevationFt: 150 };
  const eye = { ...endAlong(start, 230, 3038), altFt: 450, trackDeg: 50 };
  it('arrows across the touchdown zone, blowing from left to right', () => {
    const w = windOnRunway(rwy, eye, { fromTrue: 330, kt: 12 });
    expect(w?.arrows).toHaveLength(2);
    w?.arrows.forEach(([tail, head]) => expect(head[0]).toBeGreaterThan(tail[0]));
    expect(w?.label).toBe('330°/12');
  });
  it('a headwind points back at the aircraft (down the picture); gusts in the words', () => {
    const w = windOnRunway(rwy, eye, { fromTrue: 50, kt: 15, gustKt: 25 });
    w?.arrows.forEach(([tail, head]) => expect(head[1]).toBeLessThan(tail[1]));
    expect(w?.label).toBe('050°/15G25');
  });
  it('calm or variable: nothing', () => {
    expect(windOnRunway(rwy, eye, { fromTrue: 330, kt: 2 })).toBeNull();
    expect(windOnRunway(rwy, eye, { fromTrue: null, kt: 6 })).toBeNull();
  });
});

describe('the painted markings', () => {
  it('ESOW 01 (2,580 m, 45 m): 12 threshold bars, the aiming point at 400 m, six touchdown zone pairs', () => {
    const m = runwayMarkings(2580, 45);
    expect(m.filter(x => x.from === 6)).toHaveLength(12);
    expect(m.filter(x => x.from === 400)).toHaveLength(2);
    expect(m.every(x => Math.abs(x.left) <= 22.5 && Math.abs(x.right) <= 22.5)).toBe(true);
  });
  it('a short runway: the aiming point at 150 m, nearer than the touchdown zone bars would be', () => {
    expect(runwayMarkings(700, 23).filter(x => x.from === 150 && x.to === 180)).toHaveLength(2);
  });
  it('seen on final for a paved runway, none on grass', () => {
    const start = { lat: 59.6, lon: 16.6 };
    const rwy = { ident: '01', start, end: endAlong(start, 0, 2580 / 0.3048), widthM: 45, elevationFt: 20 };
    const eye = { lat: 59.6 - 0.5 / 60, lon: 16.6, altFt: 20 + 160, trackDeg: 0 };
    expect(runwayPicture(rwy, eye)?.marks?.length).toBeGreaterThan(20);
    expect(runwayPicture({ ...rwy, paved: false }, eye)?.marks).toEqual([]);
  });
});

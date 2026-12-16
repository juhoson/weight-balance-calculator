import { noiseAirspaces } from './noiseAreas';
import { adviceFor } from './airspace';

const ESOW = { lat: 59.5894, lon: 16.6336 };
const ESSX = { lat: 59.578, lon: 16.503 };
const ESSB = { lat: 59.3544, lon: 17.9417 };
const ESSA = { lat: 59.6519, lon: 17.9186 };
const ESGG = { lat: 57.6628, lon: 12.2798 };

/** Ray casting on [lon, lat]. */
const inside = (poly: Array<[number, number]>, lat: number, lon: number) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

test('Västerås\'s three noise-sensitive areas, from the ground to 2,000 ft MSL, where the chart has them', () => {
  const areas = noiseAirspaces([ESSX, ESSB]).filter(a => a.name.endsWith('ESOW)'));
  expect(areas.map(a => a.name)).toEqual(['Central Västerås (noise, ESOW)', 'Irsta (noise, ESOW)', 'Björnön (noise, ESOW)']);
  expect(areas.every(a => a.type === 'NOISE' && a.lower.label === 'GND' && a.upper.ft === 2000 && a.upper.label === '2,000 ft MSL')).toBe(true);
  const [city, irsta, bjornon] = areas;
  expect(inside(city.polygon, 59.611, 16.545)).toBe(true); // Västerås centre
  expect(inside(city.polygon, ESSX.lat, ESSX.lon)).toBe(false); // Johannisberg is just south of it
  expect(inside(irsta.polygon, 59.604, 16.690)).toBe(true);
  expect(inside(bjornon.polygon, 59.570, 16.627)).toBe(true);
  expect(inside(bjornon.polygon, ESOW.lat, ESOW.lon)).toBe(false);
});

test('restricted on other flights; information on a flight to or from Västerås, which the rule exempts', () => {
  for (const a of noiseAirspaces([ESSX, ESSB]).filter(a => a.name.endsWith('ESOW)'))) {
    expect(a.advisory).toBe(false);
    expect(adviceFor(a)).toMatchObject({ label: 'Noise-sensitive area', severity: 'restricted' });
  }
  for (const route of [[ESOW, ESSB], [ESSA, ESOW]]) {
    for (const a of noiseAirspaces(route).filter(a => a.name.endsWith('ESOW)'))) {
      expect(a.advisory).toBe(true);
      expect(adviceFor(a).severity).toBe('info');
    }
  }
});

test('none on a route far from them', () => {
  expect(noiseAirspaces([ESSA, ESGG])).toEqual([]);
  expect(noiseAirspaces([])).toEqual([]);
});

test("Johannisberg's own: Örtagården, Barkarö and Enhagen, the field and the way out to Dingtuna clear of them", () => {
  const areas = noiseAirspaces([ESSX, ESSB]).filter(a => a.name.endsWith('ESSX)'));
  expect(areas.map(a => a.name)).toEqual(['Örtagården (noise, ESSX)', 'Barkarö (noise, ESSX)', 'Enhagen (noise, ESSX)']);
  expect(areas.every(a => a.upper.ft === 1500 && a.upper.label === '1,500 ft MSL')).toBe(true);
  const [ortagarden, barkaro, enhagen] = areas;
  expect(inside(ortagarden.polygon, 59.5625, 16.466)).toBe(true);
  expect(inside(barkaro.polygon, 59.5545, 16.505)).toBe(true);
  expect(inside(enhagen.polygon, 59.5656, 16.532)).toBe(true);
  for (const a of areas) {
    expect(inside(a.polygon, ESSX.lat, ESSX.lon)).toBe(false);
    for (let k = 0; k <= 20; k++) {
      // The straight line to Dingtuna.
      expect(inside(a.polygon, ESSX.lat + (59.5724 - ESSX.lat) * k / 20, ESSX.lon + (16.3887 - ESSX.lon) * k / 20)).toBe(false);
    }
  }
});

test("Johannisberg's are to be avoided arriving and departing there too, its local rule", () => {
  for (const route of [[ESSX, ESSB], [ESSA, ESSX], [ESOW, ESSB]]) {
    for (const a of noiseAirspaces(route).filter(a => a.name.endsWith('ESSX)'))) {
      expect(a.advisory).toBe(false);
      expect(adviceFor(a)).toMatchObject({ severity: 'restricted', hint: expect.stringContaining('Dingtuna') });
    }
  }
});

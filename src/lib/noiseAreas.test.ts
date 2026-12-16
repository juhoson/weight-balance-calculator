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
  const areas = noiseAirspaces([ESSX, ESSB]);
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
  for (const a of noiseAirspaces([ESSX, ESSB])) {
    expect(a.advisory).toBe(false);
    expect(adviceFor(a)).toMatchObject({ label: 'Noise-sensitive area', severity: 'restricted' });
  }
  for (const route of [[ESOW, ESSB], [ESSA, ESOW]]) {
    for (const a of noiseAirspaces(route)) {
      expect(a.advisory).toBe(true);
      expect(adviceFor(a).severity).toBe('info');
    }
  }
});

test('none on a route far from them', () => {
  expect(noiseAirspaces([ESSA, ESGG])).toEqual([]);
  expect(noiseAirspaces([])).toEqual([]);
});

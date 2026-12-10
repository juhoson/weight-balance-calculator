import type { AirportLayout } from './airportLayout';
import { apronChoices, arrivalApron, demoClearance, demoParking, parseClearance, taxiProgress, taxiRoute, taxiSeen, taxiwayName, type LatLon } from './taxiRoute';
import esow from './__fixtures__/layout-ESOW.json';
import essb from './__fixtures__/layout-ESSB.json';

const ESOW = esow as AirportLayout, ESSB = essb as AirportLayout;
const m = (a: LatLon, b: LatLon) => Math.hypot((b[0] - a[0]) * 111_320, (b[1] - a[1]) * 111_320 * Math.cos((a[0] * Math.PI) / 180));
const toLine = (p: LatLon, line: LatLon[]) => Math.min(...line.slice(1).map((b, i) => {
  const a = line[i];
  for (let t = 0, best = Infinity; ; t += 0.01) { best = Math.min(best, m(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])); if (t >= 1) return best; }
}));

it('reads a clearance as written: the field\'s taxiways in order, and where to', () => {
  expect(parseClearance('Taxi via A, B, holding point runway 19', ESOW)).toEqual({ via: ['A', 'B'], to: { kind: 'runway', runway: '19' }, unknown: [] });
  expect(parseClearance('a b hp rwy 1', ESOW).to).toEqual({ kind: 'runway', runway: '01' });
  expect(parseClearance('A → C to the apron', ESOW)).toEqual({ via: ['A', 'C'], to: { kind: 'apron' }, unknown: [] });
  // "Taxiway C" on the map is C; a word that's nothing here is said so.
  expect(parseClearance('C X 30', ESSB)).toEqual({ via: ['C'], to: { kind: 'runway', runway: '30' }, unknown: ['X'] });
  expect(parseClearance('Y4 Y', ESSB)).toEqual({ via: ['Y4', 'Y'], to: null, unknown: [] });
});

it('a holding point by name, from a field that names them', () => {
  const layout: AirportLayout = {
    code: 'TEST', available: true, features: [
      { kind: 'taxiway', ref: 'W', widthM: 20, surface: null, points: [[59.0, 18.0], [59.0, 18.01]] },
      { kind: 'holding', ref: 'HP W2', widthM: null, surface: null, points: [[59.0, 18.005]] },
    ],
  };
  expect(parseClearance('W2 via W', layout)).toEqual({ via: ['W'], to: { kind: 'hold', name: 'W2' }, unknown: [] });
  const r = taxiRoute(layout, [59.0001, 18.0], parseClearance('W hp W2', layout));
  expect(r?.endName).toBe('holding point W2');
  expect(m(r!.points[r!.points.length - 1], [59.0, 18.005])).toBeLessThan(5);
});

it('along the taxiways named, in order, and stops short of the runway', () => {
  const apron: LatLon = [59.588304, 16.625953];
  const r = taxiRoute(ESOW, apron, parseClearance('A B RWY 19', ESOW))!;
  const used = r.refs.filter((x, i) => x && x !== r.refs[i - 1]);
  expect(used).toEqual(['A', 'B']);
  expect(r.endName).toBe('holding point RWY 19');
  expect(r.crosses).toEqual([]);
  const runway = ESOW.features.find(f => f.kind === 'runway')!.points as LatLon[];
  const end = r.points[r.points.length - 1];
  expect(toLine(end, runway)).toBeGreaterThan(40);
  expect(toLine(end, runway)).toBeLessThan(150);
});

it('after landing: off the runway to the apron, not counted as crossing the runway it\'s on', () => {
  const rw = ESOW.features.find(f => f.kind === 'runway')!.points as LatLon[];
  const onRunway: LatLon = [(rw[0][0] + rw[rw.length - 1][0]) / 2, (rw[0][1] + rw[rw.length - 1][1]) / 2];
  const r = taxiRoute(ESOW, onRunway, parseClearance('C apron', ESOW))!;
  expect(r.refs).toContain('C');
  expect(r.endName).toBe('the apron');
  expect(r.crosses).toEqual([]);
});

it('taxiways that don\'t meet on the map: no route', () => {
  expect(taxiRoute(ESOW, [59.588304, 16.625953], parseClearance('F G', ESOW))).toBeNull();
});

it('what comes next: the turn onto the next taxiway, and how far', () => {
  const r = taxiRoute(ESOW, [59.588304, 16.625953], parseClearance('A B RWY 19', ESOW))!;
  const at = taxiProgress(r, r.points[0]);
  expect(at.next?.ref).toBe('A');
  expect(at.toGoM).toBeCloseTo(r.lengthM, 0);
  // Along A: next is B.
  const k = r.refs.indexOf('A') + 1;
  expect(taxiProgress(r, r.points[k]).next?.ref).toBe('B');
});

it('seen from the cockpit: ahead below the horizon, the near part lower; behind left out', () => {
  const route = { points: [[59.0, 18.0], [59.001, 18.0], [59.002, 18.0]] as LatLon[], refs: ['A', 'A'], lengthM: 222, crosses: [], endName: '', holdGuessed: false };
  const [piece] = taxiSeen(route, { lat: 59.0, lon: 18.0, trackDeg: 0 });
  expect(piece.every(([x, y]) => Math.abs(x) < 0.01 && y < 0)).toBe(true);
  expect(piece[0][1]).toBeLessThan(piece[piece.length - 1][1]);
  expect(taxiSeen(route, { lat: 59.0, lon: 18.0, trackDeg: 180 })).toEqual([]);
});

it('just landed: along the taxiways off the runway to the first one named, not straight across the grass', () => {
  const runway = ESSB.features.find(f => f.kind === 'runway' && f.ref === '12/30')!.points as LatLon[];
  const f = ESSB.features.find(x => x.kind === 'taxiway' && taxiwayName(x.ref) === 'F')!.points as LatLon[];
  // F's end at the runway.
  const atRunway = [f[0], f[f.length - 1]].sort((a, b) => toLine(a, runway) - toLine(b, runway))[0];
  const r = taxiRoute(ESSB, atRunway, parseClearance('Y apron', ESSB))!;
  const used = r.refs.filter((x, i) => x && x !== r.refs[i - 1]);
  // Up F and Y4 to where Y meets the apron.
  expect(used.slice(0, 2)).toEqual(['F', 'Y4']);
  expect(r.endName).toBe('the apron');
});

it('stopped on the runway: along it to a taxiway off it, then the clearance, never across the grass', () => {
  const runway = ESSB.features.find(f => f.kind === 'runway' && f.ref === '12/30')!.points as LatLon[];
  const lines = ESSB.features.filter(f => (f.kind === 'taxiway' || f.kind === 'runway') && f.points.length >= 2).map(f => f.points as LatLon[]);
  for (const t of [0.3, 0.5, 0.7]) {
    const from: LatLon = [runway[0][0] + (runway[runway.length - 1][0] - runway[0][0]) * t, runway[0][1] + (runway[runway.length - 1][1] - runway[0][1]) * t];
    const r = taxiRoute(ESSB, from, parseClearance('Y apron', ESSB))!;
    expect(r.endName).toBe('the apron');
    // Each piece's middle is on a runway or taxiway.
    r.points.slice(1).forEach((b, i) => {
      const a = r.points[i];
      const mid: LatLon = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const off = Math.min(...lines.map(l => toLine(mid, l)));
      expect(off).toBeLessThan(15);
    });
    expect(r.crosses).toEqual([]);
  }
});

it('the demo\'s clearance after landing: the taxiways of the shortest way to the apron, which route there again', () => {
  const runway = ESSB.features.find(f => f.kind === 'runway' && f.ref === '12/30')!.points as LatLon[];
  const from: LatLon = [runway[0][0] + (runway[runway.length - 1][0] - runway[0][0]) * 0.6, runway[0][1] + (runway[runway.length - 1][1] - runway[0][1]) * 0.6];
  const text = demoClearance(ESSB, from)!;
  expect(text).toMatch(/^([A-Z0-9]+ )+APRON$/);
  const r = taxiRoute(ESSB, from, parseClearance(text, ESSB))!;
  expect(r.endName).toBe('the apron');
});

it('the demo\'s clearance on the apron: to the holding point of the runway in use', () => {
  const text = demoClearance(ESOW, [59.588304, 16.625953], { kind: 'runway', runway: '19' })!;
  expect(text).toMatch(/^([A-Z0-9]+ )+HP RWY 19$/);
  expect(taxiRoute(ESOW, [59.588304, 16.625953], parseClearance(text, ESOW))?.endName).toBe('holding point RWY 19');
});

it('the demo stands on the apron asked for, on a taxi line, and is cleared from there to the holding point', () => {
  const at = demoParking(ESOW, [59.601175, 16.638475], '4')!;
  const four = ESOW.features.find(f => f.kind === 'apron' && f.ref === '4')!;
  expect(Math.abs(at[0] - four.points[0][0])).toBeLessThan(0.005);
  const text = demoClearance(ESOW, at, { kind: 'runway', runway: '19' })!;
  expect(taxiRoute(ESOW, at, parseClearance(text, ESOW))?.endName).toBe('holding point RWY 19');
  expect(demoParking(ESOW, [59.601175, 16.638475])).not.toBeNull();
});

describe('named aprons (Västerås: apron 4 for GA, apron 2 by the flight museum)', () => {
  const layout = esow as AirportLayout;
  const apron = (ref: string) => layout.features.find(f => f.kind === 'apron' && f.ref === ref)!.points as LatLon[];
  const inside = (p: LatLon, ring: LatLon[]) => {
    let c = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [yi, xi] = ring[i], [yj, xj] = ring[j];
      if ((yi > p[0]) !== (yj > p[0]) && p[1] < ((xj - xi) * (p[0] - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const near = (p: LatLon, ring: LatLon[]) => inside(p, ring) || ring.some(q => Math.hypot((q[0] - p[0]) * 111000, (q[1] - p[1]) * 56000) < 60);

  it('reads "APRON 4" and "platta 2" as that apron, a lone "apron" as the nearest, and an unknown number as words', () => {
    expect(parseClearance('A B APRON 4', layout).to).toEqual({ kind: 'apron', ref: '4' });
    expect(parseClearance('via B, platta 2', layout)).toEqual({ via: ['B'], to: { kind: 'apron', ref: '2' }, unknown: [] });
    expect(parseClearance('B apron', layout).to).toEqual({ kind: 'apron' });
    expect(parseClearance('B apron 9', layout)).toMatchObject({ to: { kind: 'apron' }, unknown: ['9'] });
  });

  it('the apron named, not the nearest: to apron 2 or apron 4 from the runway', () => {
    // On RWY 01/19 near its middle, just landed: the taxiways there to each apron, and the route along them.
    const runway = layout.features.find(f => f.kind === 'runway')!.points as LatLon[];
    const mid: LatLon = [(runway[0][0] + runway[runway.length - 1][0]) / 2, (runway[0][1] + runway[runway.length - 1][1]) / 2];
    for (const ref of ['2', '4']) {
      const text = demoClearance(layout, mid, { kind: 'apron', ref });
      expect(text).toMatch(new RegExp(` APRON ${ref}$`));
      const r = taxiRoute(layout, mid, parseClearance(text!, layout));
      expect(r!.endName).toBe(`apron ${ref}`);
      expect(near(r!.points[r!.points.length - 1], apron(ref))).toBe(true);
    }
  });

  it('chips with the known aprons first, labelled; after landing at Västerås apron 4 is suggested', () => {
    const chips = apronChoices('ESOW', layout);
    expect(chips.slice(0, 2)).toEqual([{ ref: '4', label: 'GA' }, { ref: '2', label: 'flight museum' }]);
    expect(chips.map(c => c.ref).sort()).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(arrivalApron('ESOW', layout)).toBe('APRON 4');
    expect(arrivalApron('ESSB', essb as AirportLayout)).toBe('APRON');
    expect(arrivalApron('ESOW', null)).toBe('APRON');
  });
});

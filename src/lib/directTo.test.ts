import { directRoute, searchDto, type DtoPoint } from './directTo';

// West to east along 59.5° N: A, B, C, D, 20 NM or so apart.
const wp = (code: string, lon: number) => ({ code, lat: 59.5, lon });
const route = [wp('A', 16.0), wp('B', 16.6), wp('C', 17.2), wp('D', 17.8)];
const labels = ['A', 'B', 'C', 'D'];
const here = { lat: 59.5, lon: 16.3 }; // on the first leg: B next
const pt = (code: string, lat: number, lon: number, kind: DtoPoint['kind'] = 'vrp', name = ''): DtoPoint => ({ kind, code, name, lat, lon });

it('one of the route\'s waypoints: straight there, then on from it', () => {
  const r = directRoute(route, labels, here, { ...pt('C', 59.5, 17.2, 'route'), index: 2 }, 1);
  expect(r.labels).toEqual(['D→', 'C', 'D']);
  expect(r.route[0]).toMatchObject(here);
});

it('a point beside a leg further on: there, then back at that leg\'s end (the waypoints before it skipped)', () => {
  const r = directRoute(route, labels, here, pt('LAKE', 59.55, 17.0), 1);
  expect(r.labels).toEqual(['D→', 'LAKE', 'C', 'D']);
});

it('a point off to the side of the leg being flown: there, then on to the waypoint that was next', () => {
  const r = directRoute(route, labels, here, pt('MAST', 59.6, 16.4), 1);
  expect(r.labels).toEqual(['D→', 'MAST', 'B', 'C', 'D']);
});

it('the destination itself, or with no route: just there', () => {
  expect(directRoute(route, labels, here, pt('D', 59.5, 17.8, 'airport'), 1).labels).toEqual(['D→', 'D']);
  expect(directRoute([], [], here, pt('ESSB', 59.35, 17.94, 'airport'), 0).labels).toEqual(['D→', 'ESSB']);
});

it('search: codes and the starts of names first, the nearest first; nothing typed, the route ahead', () => {
  const points = [
    pt('ARL', 59.6, 17.9, 'navaid', 'Arlanda VOR'), pt('ESSA', 59.65, 17.92, 'airport', 'Stockholm Arlanda'),
    pt('ESSB', 59.35, 17.94, 'airport', 'Stockholm Bromma'), pt('BARLA', 60.0, 15.0, 'fix'), pt('Östra Ängby', 59.34, 17.9),
  ];
  expect(searchDto('arl', points, here).map(p => p.code)).toEqual(['ARL', 'ESSA', 'BARLA']);
  expect(searchDto('arl', [...points, pt('EBCI', 50.46, 4.45, 'airport', 'Brussels South Charleroi')], here).map(p => p.code)).not.toContain('EBCI');
  expect(searchDto('ess', points, { lat: 59.3, lon: 18.0 }).map(p => p.code)).toEqual(['ESSB', 'ESSA']);
  expect(searchDto('ostra', points, here).map(p => p.code)).toEqual(['Östra Ängby']);
  const ahead = [{ ...pt('B', 59.5, 16.6, 'route'), index: 1 }];
  expect(searchDto('  ', points, here, ahead)).toEqual(ahead);
});

it('a point near the field, beside the final: there, then out to where the final starts, not straight to the threshold', () => {
  // ... C, then a 3 NM final from the east onto D's threshold.
  const withFinal = [wp('A', 16.0), wp('B', 16.6), wp('F', 17.9), wp('D', 17.8)];
  const finalLabels = ['A', 'B', 'Final 27 (as cleared)', 'RWY 27'];
  const r = directRoute(withFinal, finalLabels, here, pt('LAKE', 59.53, 17.85), 1);
  expect(r.labels).toEqual(['D→', 'LAKE', 'Final 27 (as cleared)', 'RWY 27']);
  // As navigation labels it ("ESSB Final"): the same.
  expect(directRoute(withFinal, ['A', 'B', 'D Final', 'D RWY 27'], here, pt('LAKE', 59.53, 17.85), 1).labels).toEqual(['D→', 'LAKE', 'D Final', 'D RWY 27']);
  // A point on the final itself: on to the threshold from there.
  expect(directRoute(withFinal, finalLabels, here, pt('ONFINAL', 59.5, 17.86), 1).labels).toEqual(['D→', 'ONFINAL', 'RWY 27']);
});

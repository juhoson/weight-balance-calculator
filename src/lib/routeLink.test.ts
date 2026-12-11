import { parseRouteLink, routeLink } from './routeLink';

const route = { from: 'ESOW', via: ['5930N01700E', 'ESKN'], to: 'ESMQ', auto: false };
const altitudes = { cruiseAltitudeFt: 4500, altitudeChanges: [{ fromNm: 9.04, toNm: 41, ft: 2000, note: 'Under STOCKHOLM TMA, east' }] };

it('a route, its altitudes and a name go into a link and come back out', () => {
  const link = routeLink(route, altitudes, 'Kalmar trip')!;
  expect(link).toBe('http://localhost/?r=ESOW-5930N01700E-ESKN-ESMQ&ft=4500&ch=9%2C41%2C2000%2CUnder+STOCKHOLM+TMA%2C+east&n=Kalmar+trip');
  expect(parseRouteLink(link)).toEqual({
    route,
    altitudes: { cruiseAltitudeFt: 4500, altitudeChanges: [{ fromNm: 9, toNm: 41, ft: 2000, note: 'Under STOCKHOLM TMA, east' }] },
    name: 'Kalmar trip',
  });
});

it('just the route: no altitudes, no name', () => {
  const link = routeLink({ from: 'esow', via: [], to: 'ESSB', auto: true })!;
  expect(link).toBe('http://localhost/?r=ESOW-ESSB');
  expect(parseRouteLink(link)).toEqual({
    route: { from: 'ESOW', via: [], to: 'ESSB', auto: false }, altitudes: { cruiseAltitudeFt: null, altitudeChanges: [] }, name: null,
  });
});

it('no link without a departure and an arrival', () => {
  expect(routeLink({ from: 'ESOW', via: [], to: '', auto: false })).toBeNull();
});

it('what isn\'t a route is left out: other queries, bad codes, altitudes out of range, too many points', () => {
  expect(parseRouteLink('?route=tok')).toBeNull();
  expect(parseRouteLink('?r=ESOW')).toBeNull();
  expect(parseRouteLink('?r=ESOW-javascript:alert(1)')).toBeNull();
  expect(parseRouteLink(`?r=${Array(21).fill('ESOW').join('-')}`)).toBeNull();
  const odd = parseRouteLink('?r=ESOW-ESSB&ft=99999&ch=1,2,3000')!;
  expect(odd.altitudes).toEqual({ cruiseAltitudeFt: null, altitudeChanges: [] });
  expect(parseRouteLink('?r=ESOW-ESSB&ft=3500&ch=5,2,3000&ch=x&ch=1,4,2000')!.altitudes.altitudeChanges).toEqual([{ fromNm: 1, toNm: 4, ft: 2000 }]);
});

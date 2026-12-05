import { clubFromUrl, urlWithoutClub } from './clubLink';

it('reads the club code, lower case, and drops it from the address', () => {
  expect(clubFromUrl('?club=VFK')).toBe('vfk');
  expect(clubFromUrl('?club=%20')).toBeNull();
  expect(clubFromUrl('')).toBeNull();
  expect(urlWithoutClub('https://www.flightplanningtool.com/plan/?club=hff&route=abc#x')).toBe('/plan/?route=abc#x');
});

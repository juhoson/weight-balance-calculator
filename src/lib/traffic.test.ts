import { isOwnRegistration, newOwnship, nextOwnship, OWN_SEEN, relativeAltText, trafficNear, withoutOwnship } from './traffic';
import type { Traffic } from '../api/backend';

const t = (over: Partial<Traffic>): Traffic => ({
  hex: 'abc123', callsign: null, registration: 'SE-XYZ', type: 'C172', lat: 60, lon: 15, altFt: 2000, altFromPressure: false,
  onGround: false, gsKt: 100, trackDeg: 0, vsFpm: 0, seenS: 1, ...over,
});
const own = { lat: 60, lon: 15, altFt: 2000, trackDeg: 0, speedKt: 100, vsFpm: 0 };

it('places traffic by clock position and height, and warns of a head-on at the same height', () => {
  // 3 NM ahead, coming the other way at the same height.
  const [headOn] = trafficNear(own, [t({ lat: 60.05, trackDeg: 180 })]);
  expect(headOn.clock).toBe(12);
  expect(headOn.nm).toBeCloseTo(3, 1);
  expect(headOn.conflict).toBe(true);
  expect(headOn.cpa?.s).toBeCloseTo(54, 0); // 3 NM closing at 200 kt
  // Same, 2,000 ft above: shown, no warning.
  expect(trafficNear(own, [t({ lat: 60.05, trackDeg: 180, altFt: 4000 })])[0].conflict).toBe(false);
  // Off to the right going the same way: 3 o'clock, no warning.
  const beside = trafficNear(own, [t({ lon: 15.1 })])[0];
  expect(beside.clock).toBe(3);
  expect(beside.conflict).toBe(false);
});

it('leaves out aircraft on the ground and out of range, nearest first', () => {
  const list = trafficNear(own, [t({ hex: 'far', lat: 60.5 }), t({ hex: 'ground', onGround: true, lat: 60.01 }), t({ hex: 'b', lat: 60.1 }), t({ hex: 'a', lat: 60.02 })]);
  expect(list.map(x => x.hex)).toEqual(['a', 'b']);
});

it('writes the height difference as traffic displays do', () => {
  expect(relativeAltText({ dAltFt: 400, vsFpm: 800 })).toBe('+04↑');
  expect(relativeAltText({ dAltFt: -1200, vsFpm: -100 })).toBe('-12');
  expect(relativeAltText({ dAltFt: null, vsFpm: null })).toBe('');
});

describe('our own aircraft in the feed', () => {
  // ESSX to ESOW, 12 Dec 2026: SE-KMI's own transponder, 0.0 NM "at 6 o'clock" all the way.
  const own = { lat: 59.60, lon: 16.55, altFt: 1000, trackDeg: 90, speedKt: 95 };
  const kmi = { hex: '4aa1b2', callsign: 'SEKMI', registration: 'SE-KMI', type: 'P28A', lat: 59.6002, lon: 16.5495, altFt: 1100,
    altFromPressure: true, onGround: false, gsKt: 93, trackDeg: 88, vsFpm: 0, seenS: 2 };
  const other = { ...kmi, hex: '4aa9ff', callsign: 'SEMFY', registration: 'SE-MFY', lat: 59.62, lon: 16.60, trackDeg: 270 };

  it('known by the registration planned with, in its registration or callsign', () => {
    expect(isOwnRegistration(kmi, 'SE-KMI')).toBe(true);
    expect(isOwnRegistration({ ...kmi, registration: null }, 'se-kmi')).toBe(true);
    expect(isOwnRegistration(kmi, 'SE-MFY')).toBe(false);
    expect(isOwnRegistration(kmi, null)).toBe(false);
    const s = nextOwnship(newOwnship(), own, [kmi, other], 'SE-KMI');
    expect(s.hex).toBe('4aa1b2');
    expect(withoutOwnship([kmi, other], s, 'SE-KMI').map(t => t.registration)).toEqual(['SE-MFY']);
  });

  it('without a registration: the one flying with us, three updates running, and from then on', () => {
    let s = newOwnship();
    for (let i = 0; i < OWN_SEEN - 1; i++) {
      s = nextOwnship(s, own, [kmi, other]);
      expect(s.hex).toBeNull();
    }
    s = nextOwnship(s, own, [kmi, other]);
    expect(s.hex).toBe('4aa1b2');
    // Later, further off (an old position): still us.
    expect(withoutOwnship([{ ...kmi, lat: 59.607 }, other], s).map(t => t.hex)).toEqual(['4aa9ff']);
  });

  it('another aircraft close by is not us: another track, or once only', () => {
    let s = newOwnship();
    const crossing = { ...kmi, registration: 'SE-XYZ', callsign: null, hex: 'abc123', trackDeg: 180 };
    for (let i = 0; i < 5; i++) s = nextOwnship(s, own, [crossing]);
    expect(s.hex).toBeNull();
    s = nextOwnship(newOwnship(), own, [kmi]);
    s = nextOwnship(s, own, []);
    s = nextOwnship(s, own, [kmi]);
    expect(s.hex).toBeNull();
  });
});

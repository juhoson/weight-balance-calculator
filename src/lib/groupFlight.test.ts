import { act, renderHook } from '@testing-library/react';
import { activeGroup, ageText, newGroupPairing, nextGroupPairing, othersNear, relativeHundreds, setActiveGroup, useActiveGroup, withTrafficPositions } from './groupFlight';
import type { GroupMember, Traffic } from '../api/backend';

const member = (callSign: string, lat: number | null, altFt: number | null, ageS = 5, me = false): GroupMember => ({
  callSign, me, lat, lon: lat == null ? null : 16.5, altFt, trackDeg: 90, gsKt: 95,
  positionAt: lat == null ? null : new Date(Date.UTC(2026, 11, 11, 10, 0, 0) - ageS * 1000).toISOString(),
});

it('the others with a position, nearest first, with the height difference and age; not us', () => {
  const now = Date.UTC(2026, 11, 11, 10, 0, 0);
  const near = othersNear({ lat: 59.6, lon: 16.5, altFt: 3000 },
    [member('ME', 59.6, 3000, 1, true), member('SE-FAR', 59.9, 4500, 120), member('SE-NEAR', 59.65, 2800), member('SE-NONE', null, null)], now);
  expect(near.map(m => m.callSign)).toEqual(['SE-NEAR', 'SE-FAR']);
  expect(near[0].nm).toBeCloseTo(3, 0);
  expect(near[0].dAltFt).toBe(-200);
  expect(near[1].ageS).toBe(120);
});

it('heights in hundreds, as traffic; age only once it is old', () => {
  expect(relativeHundreds(540)).toBe('+5');
  expect(relativeHundreds(-1240)).toBe('−12');
  expect(relativeHundreds(20)).toBe('±0');
  expect(relativeHundreds(null)).toBe('');
  expect(ageText(30)).toBe('');
  expect(ageText(150)).toBe('3 min old');
  expect(ageText(4000)).toBe('over an hour old');
});

it('the group this device is in is kept, and let go once it has ended', () => {
  const { result } = renderHook(() => useActiveGroup());
  expect(result.current).toBeNull();
  const g = { code: 'ABCDEFGH23', name: 'Kalmar', callSign: 'SE-ABC', expiresAt: new Date(Date.now() + 3600_000).toISOString() };
  act(() => setActiveGroup(g));
  expect(result.current).toEqual(g);
  expect(activeGroup()).toEqual(g);
  act(() => setActiveGroup({ ...g, expiresAt: new Date(Date.now() - 1000).toISOString() }));
  expect(activeGroup()).toBeNull();
  act(() => setActiveGroup(null));
  expect(result.current).toBeNull();
});

describe('the others in the ADS-B feed', () => {
  const now = Date.parse('2026-12-12T08:20:00Z');
  const at = (s: number) => new Date(now - s * 1000).toISOString();
  const member = (over: Partial<GroupMember>): GroupMember => ({ callSign: 'SE-KMI', me: false, lat: 59.60, lon: 16.60, altFt: 1000,
    trackDeg: 90, gsKt: 100, positionAt: at(8), ...over });
  const tr = (over: Partial<Traffic>): Traffic => ({ hex: 'aaa111', callsign: null, registration: null, type: 'P28A', lat: 59.60, lon: 16.6035,
    altFt: 1050, altFromPressure: true, onGround: false, gsKt: 100, trackDeg: 92, vsFpm: 0, seenS: 1, ...over });
  const us = { lat: 59.60, lon: 16.50 };

  it('pairs by call sign at once, and shows the newer position', () => {
    const m = member({});
    const s = nextGroupPairing(newGroupPairing(), [m], [tr({ registration: 'SE-KMI', lat: 59.7 })], us, now);
    expect(s.pairs).toEqual({ 'SE-KMI': 'aaa111' });
    const [shown] = withTrafficPositions([m], { 'SE-KMI': tr({ lat: 59.61 }) }, now);
    expect(shown.lat).toBe(59.61); // 1 s old against 8 s
    expect(withTrafficPositions([m], { 'SE-KMI': tr({ lat: 59.61, seenS: 20 }) }, now)[0].lat).toBe(59.60);
  });

  it('pairs by where they are, twice running, and not with another plane or our own transponder', () => {
    const m = member({ callSign: 'Red 2' });
    let s = nextGroupPairing(newGroupPairing(), [m], [tr({})], us, now);
    expect(s.pairs).toEqual({});
    s = nextGroupPairing(s, [m], [tr({})], us, now);
    expect(s.pairs).toEqual({ 'Red 2': 'aaa111' });
    // Two near them: not telling which.
    let t = nextGroupPairing(newGroupPairing(), [m], [tr({}), tr({ hex: 'bbb222', lat: 59.6005 })], us, now);
    t = nextGroupPairing(t, [m], [tr({}), tr({ hex: 'bbb222', lat: 59.6005 })], us, now);
    expect(t.pairs).toEqual({});
    // 2,000 ft higher, or the other way: not them.
    t = nextGroupPairing(newGroupPairing(), [m], [tr({ altFt: 3000 })], us, now);
    t = nextGroupPairing(t, [m], [tr({ altFt: 3000 })], us, now);
    expect(t.pairs).toEqual({});
    // In close formation, our own transponder (nearer us) isn't them.
    const wing = member({ callSign: 'Red 2', lon: 16.5030 });
    const ours = tr({ hex: 'ccc333', lon: 16.5005 });
    t = nextGroupPairing(newGroupPairing(), [wing], [ours], us, now);
    t = nextGroupPairing(t, [wing], [ours], us, now);
    expect(t.pairs).toEqual({});
  });
});

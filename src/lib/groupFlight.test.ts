import { act, renderHook } from '@testing-library/react';
import { activeGroup, ageText, othersNear, relativeHundreds, setActiveGroup, useActiveGroup } from './groupFlight';
import type { GroupMember } from '../api/backend';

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

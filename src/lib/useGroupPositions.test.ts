import { act, renderHook } from '@testing-library/react';
import { ApiError, fetchGroupFlight, sendGroupPosition } from '../api/backend';
import { activeGroup, GROUP_POLL_MS, setActiveGroup } from './groupFlight';
import { type GroupFix, useGroupPositions } from './useGroupPositions';

jest.mock('../api/backend', () => ({
  ...jest.requireActual('../api/backend'),
  fetchGroupFlight: jest.fn(),
  sendGroupPosition: jest.fn(),
}));
const send = sendGroupPosition as jest.MockedFunction<typeof sendGroupPosition>;
const fetchGroup = fetchGroupFlight as jest.MockedFunction<typeof fetchGroupFlight>;

const group = { code: 'ABCDEFGH23', name: null, callSign: 'SE-ABC', expiresAt: new Date(Date.now() + 3600_000).toISOString() };
const answer = { code: group.code, name: null, createdBy: 'Lead', expiresAt: group.expiresAt, memberCount: 2, member: true,
  members: [{ callSign: 'SE-XYZ', me: false, lat: 59.5, lon: 16.4, altFt: 3000, trackDeg: 10, gsKt: 90, positionAt: new Date().toISOString() }] };

beforeEach(() => { jest.useFakeTimers(); send.mockReset(); fetchGroup.mockReset(); setActiveGroup(group); });
afterEach(() => { jest.useRealTimers(); setActiveGroup(null); });

it('sends our position every few seconds and gets the others back', async () => {
  send.mockResolvedValue(answer);
  const fix = { current: { lat: 59.6, lon: 16.5, altFt: 3200, trackDeg: 120, speedKt: 95, at: 1000 } as GroupFix | null };
  const { result } = renderHook(() => useGroupPositions(group, fix, true, true));
  await act(async () => { await Promise.resolve(); });
  expect(send).toHaveBeenCalledWith('ABCDEFGH23', { lat: 59.6, lon: 16.5, altFt: 3200, trackDeg: 120, gsKt: 95, at: 1000 });
  expect(result.current.members).toEqual(answer.members);
  fix.current = { ...fix.current!, lat: 59.7, at: 11000 };
  await act(async () => { jest.advanceTimersByTime(GROUP_POLL_MS); await Promise.resolve(); });
  expect(send).toHaveBeenLastCalledWith('ABCDEFGH23', expect.objectContaining({ lat: 59.7, at: 11000 }));
  expect(fetchGroup).not.toHaveBeenCalled();
});

it('only looks when there is nothing to send (the demo); a lost connection keeps the last; an ended group is let go', async () => {
  fetchGroup.mockResolvedValueOnce(answer).mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockRejectedValueOnce(new ApiError(404, 'This group flight has ended or the link is wrong.', null));
  const { result } = renderHook(() => useGroupPositions(group, { current: null }, false, true));
  await act(async () => { await Promise.resolve(); });
  expect(send).not.toHaveBeenCalled();
  expect(result.current.members).toEqual(answer.members);
  await act(async () => { jest.advanceTimersByTime(GROUP_POLL_MS); await Promise.resolve(); });
  expect(result.current).toEqual({ members: answer.members, failed: true });
  await act(async () => { jest.advanceTimersByTime(GROUP_POLL_MS); await Promise.resolve(); });
  expect(activeGroup()).toBeNull();
});

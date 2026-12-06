import { act, renderHook, waitFor } from '@testing-library/react';
import { useGroundNear } from './useGroundNear';
import { groundUnder } from './heightAboveGround';

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => {
    const n = (new URL(url).searchParams.get('latitude') ?? '').split(',').length;
    return { ok: true, status: 200, json: async () => ({ elevation: Array(n).fill(30) }) };
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});

test('fetches the ground around the aircraft, fine enough for a height, and again only once it has moved on', async () => {
  const { result, rerender } = renderHook(({ at }) => useGroundNear(at), { initialProps: { at: { lat: 59.6, lon: 16.7 } } });
  await waitFor(() => expect(result.current).not.toBeNull(), { timeout: 4000 });
  const calls = fetchMock.mock.calls.length;
  expect(calls).toBe(2); // 169 points, 100 a call
  // 1 NM off any route: the ground is known here, 30 m.
  expect(groundUnder({ lat: 59.61, lon: 16.71 }, null, null, result.current)).toBeCloseTo(30 * 3.28084, 0);
  rerender({ at: { lat: 59.61, lon: 16.7 } }); // 0.6 NM on: the same patch
  await act(async () => { await new Promise(r => setTimeout(r, 50)); });
  expect(fetchMock.mock.calls.length).toBe(calls);
  rerender({ at: { lat: 59.65, lon: 16.7 } }); // 3 NM on: a new one
  await waitFor(() => expect(fetchMock.mock.calls.length).toBe(calls + 2), { timeout: 4000 });
});

test('nothing without a position', () => {
  const { result } = renderHook(() => useGroundNear(null));
  expect(result.current).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});

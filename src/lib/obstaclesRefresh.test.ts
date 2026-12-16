import { loadObstacles, refreshObstacles, resetObstacles } from './obstacles';

beforeEach(() => {
  resetObstacles();
  (global as { fetch?: unknown }).fetch = undefined;
});

const file = (effective: string, checked: string, n = 1200) => ({
  source: `AIP Sweden ENR 5.4 (${effective})`, sourceUrl: 'x', effective, checked, columns: [],
  obstacles: Array.from({ length: n }, (_, i) => [59 + i / 10000, 16, 600, 400, 'ANTENNA', `MAST ${i}`, true]),
});

test('a newer dataset from the server replaces the built-in one; the same, an older or a broken one does not', async () => {
  const built = await loadObstacles();
  const have = `${built.dates.effective}/${built.dates.checked}`;
  const fetch = jest.fn()
    .mockResolvedValueOnce({ status: 204, ok: true })
    .mockResolvedValueOnce({ status: 200, ok: true, json: async () => file('2000-01-01', '2000-01-01') })
    .mockResolvedValueOnce({ status: 200, ok: true, json: async () => file('2999-01-01', '2999-01-01', 5) })
    .mockResolvedValueOnce({ status: 200, ok: true, json: async () => file('2999-01-01', '2999-01-29') });
  (global as { fetch?: unknown }).fetch = fetch;
  expect(await refreshObstacles()).toBe(false);
  expect(fetch.mock.calls[0][0]).toBe(`/api/map/sweden-obstacles?have=${encodeURIComponent(have)}`);
  expect(await refreshObstacles()).toBe(false);
  expect(await refreshObstacles()).toBe(false);
  expect((await loadObstacles()).dates.effective).toBe(built.dates.effective);
  expect(await refreshObstacles()).toBe(true);
  const now = await loadObstacles();
  expect(now.dates).toMatchObject({ effective: '2999-01-01', checked: '2999-01-29' });
  expect(now.obstacles).toHaveLength(1200);
  expect(now.obstacles[0]).toEqual({ lat: 59, lon: 16, topFt: 600, heightFt: 400, type: 'ANTENNA', name: 'MAST 0', lit: true });
});

test('offline: the built-in dataset stays', async () => {
  (global as { fetch?: unknown }).fetch = jest.fn().mockRejectedValue(new Error('offline'));
  expect(await refreshObstacles()).toBe(false);
  expect((await loadObstacles()).obstacles.length).toBeGreaterThan(1000);
});

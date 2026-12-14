import { ApiError, fetchAirspacesAlong } from '../api/backend';
import { fetchAirspacesRetrying } from './useAirspaces';

jest.mock('../api/backend', () => ({ ...jest.requireActual('../api/backend'), fetchAirspacesAlong: jest.fn() }));
const fetchMock = fetchAirspacesAlong as jest.Mock;
const points = [{ lat: 40.64, lon: -73.78 }, { lat: 40.69, lon: -74.17 }];

/** Lets the promises settle, moves the clock on, and lets them settle again. */
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
async function tick(ms: number) { await flush(); jest.advanceTimersByTime(ms); await flush(); }

beforeEach(() => { jest.useFakeTimers(); fetchMock.mockReset(); });
afterEach(() => jest.useRealTimers());

it('a country still being fetched (502, timed out): tried again after each wait until it comes', async () => {
  fetchMock.mockRejectedValueOnce(new ApiError(502, 'x', null)).mockRejectedValueOnce(new ApiError(0, 'x', null)).mockResolvedValueOnce([{ id: 'b' }]);
  const got = fetchAirspacesRetrying(points, () => true, [20, 40]);
  await tick(20_000);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  await tick(40_000);
  await expect(got).resolves.toEqual([{ id: 'b' }]);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it('no key (503) is not tried again; nor once no longer wanted; the last error after the last wait', async () => {
  fetchMock.mockRejectedValue(new ApiError(503, 'off', null));
  await expect(fetchAirspacesRetrying(points, () => true, [20])).rejects.toMatchObject({ status: 503 });
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fetchMock.mockReset().mockRejectedValue(new ApiError(502, 'x', null));
  let wanted = true;
  const gone = fetchAirspacesRetrying(points, () => wanted, [20, 20]);
  const caught = gone.catch(e => e);
  wanted = false;
  await tick(20_000);
  expect((await caught).status).toBe(502);
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fetchMock.mockReset().mockRejectedValue(new ApiError(502, 'x', null));
  const last = fetchAirspacesRetrying(points, () => true, [20]).catch(e => e);
  await tick(20_000);
  expect((await last).status).toBe(502);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

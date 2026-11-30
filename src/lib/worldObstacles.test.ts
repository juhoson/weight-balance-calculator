import { act, renderHook, waitFor } from '@testing-library/react';
import { ApiError, fetchObstacleCell } from '../api/backend';
import { heightText, loadObstacles, obstacleAhead, obstaclePopup, obstacleText } from './obstacles';
import { cellsAlong, cellsIn, loadCell, obstaclesBy, resetObstacleCells, useObstacles } from './worldObstacles';

jest.mock('../api/backend', () => ({ ...jest.requireActual('../api/backend'), fetchObstacleCell: jest.fn() }));
jest.mock('./obstacles', () => ({ ...jest.requireActual('./obstacles'), loadObstacles: jest.fn() }));

const fetchCell = fetchObstacleCell as jest.Mock;
const aip = { lat: 59, lon: 15, topFt: 900, heightFt: 500, type: 'ANTENNA', name: 'AIP', lit: true };
const oslo = [{ lat: 59.5, lon: 10.9 }];

beforeEach(() => {
  resetObstacleCells();
  fetchCell.mockReset().mockResolvedValue([[59.6, 10.8, 1500, 985, 'WINDMILL', '1', 'ASSUMED']]);
  (loadObstacles as jest.Mock).mockReset().mockResolvedValue({ obstacles: [aip], dates: { effective: '', checked: '', source: '' } });
});
afterEach(() => jest.useRealTimers());

test('the cells in a box and along a route, across the date line too', () => {
  expect(cellsIn(59.2, 10.5, 59.8, 12.1)).toEqual(['59/10', '59/12']);
  expect(cellsIn(0.1, 179.5, 0.2, 180.5)).toEqual(['0/178', '0/-180']);
  expect(cellsIn(-0.5, -0.5, 0.5, 0.5)).toEqual(['-1/-2', '-1/0', '0/-2', '0/0']);
  expect(cellsAlong([], 5)).toEqual([]);
  expect(cellsAlong(oslo, 5)).toEqual(['59/10']);
  const long = cellsAlong([{ lat: 59.5, lon: 10.9 }, { lat: 59.5, lon: 17 }], 5);
  expect(long).toEqual(['59/10', '59/12', '59/14', '59/16']);
});

test('a cell is asked for again while the server loads it, and once when it has it', async () => {
  jest.useFakeTimers();
  fetchCell.mockRejectedValueOnce(new ApiError(503, 'loading', null));
  const first = loadCell('59/10');
  // The refusal arrives, then the wait passes.
  await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); });
  expect(fetchCell).toHaveBeenCalledTimes(1);
  act(() => { jest.advanceTimersByTime(10_000); });
  expect((await first)[0]).toMatchObject({ topFt: 1500, basis: 'ASSUMED' });
  await loadCell('59/10');
  expect(fetchCell).toHaveBeenCalledTimes(2);
});

test('for planning: what is there by the deadline, and whether it is all', async () => {
  expect(await obstaclesBy(oslo, 5, Date.now() + 1000)).toMatchObject({ complete: true, obstacles: [{ name: 'AIP' }, { name: '1' }] });
  resetObstacleCells();
  fetchCell.mockReturnValue(new Promise(() => undefined));
  expect(await obstaclesBy(oslo, 5, Date.now() + 20)).toMatchObject({ complete: false, obstacles: [{ name: 'AIP' }] });
  resetObstacleCells();
  fetchCell.mockRejectedValue(new ApiError(502, 'down', null));
  expect((await obstaclesBy(oslo, 5, Date.now() + 1000)).complete).toBe(false);
});

test('the hook gives Sweden\'s while the others load, and says when they could not be', async () => {
  let fail: (e: Error) => void = () => undefined;
  fetchCell.mockReturnValue(new Promise((_, reject) => { fail = reject; }));
  const { result } = renderHook(() => useObstacles(oslo, 5));
  await waitFor(() => expect(result.current.data?.obstacles).toHaveLength(1));
  expect(result.current).toMatchObject({ loading: true, failed: false });
  fail(new ApiError(502, 'down', null));
  await waitFor(() => expect(result.current).toMatchObject({ loading: false, failed: true }));
});

test('an unknown or estimated height is never shown as certain, and a known one ahead comes first', () => {
  const unknown = { ...aip, name: '', basis: 'ASSUMED' as const, heightFt: 985, topFt: 1500, type: 'WINDMILL' };
  expect(heightText(unknown)).toBe('height unknown, taken as 985 ft AGL');
  expect(obstacleText(unknown)).toBe('Wind turbine, height unknown, up to 1,500 ft MSL');
  expect(obstaclePopup(unknown)).toContain('Unofficial: openAIP');
  expect(heightText({ ...unknown, basis: 'ESTIMATED' })).toContain('≈ 985 ft AGL');
  const at = { lat: 59, lon: 14.95 };
  const near = { ...unknown, lon: 14.97 }, known = { ...aip, lon: 14.99 };
  expect(obstacleAhead([near, known], at, 90, 1000)?.name).toBe('AIP');
  expect(obstacleAhead([near], at, 90, 1000)?.basis).toBe('ASSUMED');
});

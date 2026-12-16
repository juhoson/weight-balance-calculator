import { isLocalData, localData, onLocalData, refreshLocalData, resetLocalData, takeLocalData } from './localData';
import { circuitAltitude } from './arrival';
import { noiseAirspaces } from './noiseAreas';
import { localReportingPointsOf } from './localReportingPoints';

const ESSX = { lat: 59.578, lon: 16.503 };
const ESSB = { lat: 59.3544, lon: 17.9417 };

/** The built-in data with a change, as the server would send it. */
const changed = (version: string) => {
  const d = JSON.parse(JSON.stringify(localData()));
  d.version = version;
  d.noiseAreas.areas.forEach((a: { airport: string; upperFt: number }) => { if (a.airport === 'ESSX') a.upperFt = 800; });
  d.circuits.ESSX.altitudeFt = 800;
  d.reportingPoints.ESSX = [{ name: 'NEW POINT', lat: 59.6, lon: 16.4, compulsory: true, mandatory: true }];
  return d;
};

beforeEach(() => {
  resetLocalData();
  (global as { fetch?: unknown }).fetch = undefined;
});

test('the built-in copy has Västerås and Johannisberg', () => {
  expect(isLocalData(localData())).toBe(true);
  expect(localData().version).toMatch(/^\d{4}-\d{2}-\d{2}\.\d+$/);
  expect(circuitAltitude({ code: 'ESSX', elevationFt: 20 }).ft).toBe(700);
});

test('newer data from the server is used everywhere and kept on the device; older or broken data is not', () => {
  const seen = jest.fn();
  const stop = onLocalData(seen);
  expect(takeLocalData(changed('2000-01-01.1'))).toBe(false);
  expect(takeLocalData({ version: '2999-01-01.1' })).toBe(false);
  expect(takeLocalData(changed('2999-01-01.1'))).toBe(true);
  expect(seen).toHaveBeenCalledTimes(1);
  stop();

  expect(circuitAltitude({ code: 'ESSX', elevationFt: 20 }).ft).toBe(800);
  expect(noiseAirspaces([ESSX, ESSB]).filter(a => a.name.endsWith('ESSX)')).every(a => a.upper.ft === 800)).toBe(true);
  expect(localReportingPointsOf(['ESSX']).map(p => p.name)).toEqual(['NEW POINT']);
  expect(JSON.parse(localStorage.getItem('localData.v1') ?? 'null').version).toBe('2999-01-01.1');
  // "2999-01-01.10" is after ".9".
  expect(takeLocalData(changed('2999-01-01.10'))).toBe(true);
  expect(takeLocalData(changed('2999-01-01.9'))).toBe(false);
});

test('asks the server with the version it has: nothing new (204), something new, or offline', async () => {
  const version = localData().version;
  const fetch = jest.fn().mockResolvedValueOnce({ status: 204, ok: true })
    .mockResolvedValueOnce({ status: 200, ok: true, json: async () => changed('2999-01-01.1') })
    .mockRejectedValueOnce(new Error('offline'));
  (global as { fetch?: unknown }).fetch = fetch;
  expect(await refreshLocalData()).toBe(false);
  expect(fetch.mock.calls[0][0]).toBe(`/api/map/local-data?have=${encodeURIComponent(version)}`);
  expect(await refreshLocalData()).toBe(true);
  expect(localData().version).toBe('2999-01-01.1');
  expect(await refreshLocalData()).toBe(false);
  expect(localData().version).toBe('2999-01-01.1');
});

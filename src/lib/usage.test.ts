import { countUse, usageForTests } from './usage';

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 204, text: async () => '', headers: new Headers() });
  global.fetch = fetchMock as unknown as typeof fetch;
  usageForTests(true);
});
afterAll(() => usageForTests(false));

const sent = () => fetchMock.mock.calls.map(([url, init]) => [String(url).replace(/^.*(\/api\/usage)$/, '$1'), JSON.parse(init.body)]);

test('the planner and a calculation once a load, every navigation flight, with the platform', async () => {
  countUse('planner');
  countUse('planner');
  countUse('calculation');
  countUse('calculation');
  countUse('navigation');
  countUse('navigation');
  await new Promise(r => setTimeout(r, 0));
  expect(sent()).toEqual([
    ['/api/usage', { event: 'planner', platform: 'web' }],
    ['/api/usage', { event: 'calculation', platform: 'web' }],
    ['/api/usage', { event: 'navigation', platform: 'web' }],
    ['/api/usage', { event: 'navigation', platform: 'web' }],
  ]);
});

test('a failure is just not counted', async () => {
  fetchMock.mockRejectedValue(new Error('offline'));
  expect(() => countUse('planner')).not.toThrow();
  await new Promise(r => setTimeout(r, 0));
});

test('not counted in other tests', () => {
  usageForTests(false);
  countUse('navigation');
  expect(fetchMock).not.toHaveBeenCalled();
});

import { AFTER_CLOSE_MS, BEFORE_MS, EmergencyUploader, newFlightId, type EmergencyApi } from './emergencyUpload';
import type { EmergencyEvent, EmergencyPoint } from '../api/backend';

const FLIGHT = '11111111-2222-4333-8444-555555555555';
let t = 1_800_000_000_000;
const now = () => t;
const fix = (at: number, altFt = 1500): EmergencyPoint => ({ lat: 59.45, lon: 16.9, altFt, speedKt: 70, trackDeg: 90, vsFpm: -500, accuracyM: 5, at });

class MemoryStorage {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
}

function fakeApi() {
  const sent: Array<{ points: EmergencyPoint[]; events: EmergencyEvent[] }> = [];
  let failWith: number | 'offline' | null = null;
  const fail = () => {
    if (failWith === 'offline') return Promise.reject(new TypeError('Failed to fetch'));
    if (failWith != null) return Promise.reject(Object.assign(new Error('refused'), { status: failWith }));
    return null;
  };
  const api: EmergencyApi = {
    start: jest.fn(async () => { await (fail() ?? Promise.resolve()); return { id: 7 }; }),
    send: jest.fn(async (_id: number, points: EmergencyPoint[], events: EmergencyEvent[]) => {
      await (fail() ?? Promise.resolve());
      sent.push({ points: [...points], events: [...events] });
      return { pointCount: 0 };
    }),
    end: jest.fn(async () => ({})),
  };
  return { api, sent, setFail: (f: typeof failWith) => { failWith = f; } };
}

const settle = () => new Promise(r => setTimeout(r, 0));

let storage: MemoryStorage;
beforeEach(() => {
  t = 1_800_000_000_000;
  storage = new MemoryStorage();
});

function uploader(api: EmergencyApi) {
  const u = new EmergencyUploader({ flightId: FLIGHT, registration: 'SE-ABC', api, now, storage });
  u.setAllowed(true);
  return u;
}

it('sends nothing until the emergency page opens, then the five minutes before it and every fix after', async () => {
  const { api, sent } = fakeApi();
  const u = uploader(api);
  for (let s = 0; s <= 600; s++) { t = 1_800_000_000_000 + s * 1000; u.record(fix(t)); u.tick(); }
  await settle();
  expect(api.start).not.toHaveBeenCalled();

  u.open();
  await settle();
  expect(api.start).toHaveBeenCalledWith(FLIGHT, 'SE-ABC');
  const first = sent[0];
  expect(first.points[0].at).toBe(t - BEFORE_MS);
  expect(first.points[first.points.length - 1].at).toBe(t);
  expect(first.events.map(e => e.kind)).toEqual(['EMERGENCY_OPENED']);

  t += 1000; u.record(fix(t)); u.event('DIRECT_TO', 'ESOW Västerås');
  u.tick(); await settle();
  expect(sent).toHaveLength(1); // not yet: a batch every 5 s
  t += 5000; u.record(fix(t)); u.tick(); await settle();
  expect(sent[1].points.map(p => p.at)).toEqual([t - 5000, t]);
  expect(sent[1].events.map(e => e.kind)).toEqual(['DIRECT_TO']);
  expect(u.state().status).toBe('sending');
  expect(u.state().sentAt).toBe(t);
});

it('keeps sharing ten minutes after the page closes, then stops queueing', async () => {
  const { api, sent } = fakeApi();
  const u = uploader(api);
  u.record(fix(t)); u.open(); await settle();
  u.close();
  t += AFTER_CLOSE_MS - 1000; u.record(fix(t)); u.event('WARNING', 'terrain'); u.tick(); await settle();
  expect(sent.flatMap(b => b.points).some(p => p.at === t)).toBe(true);
  expect(sent.flatMap(b => b.events).map(e => e.kind)).toEqual(['EMERGENCY_OPENED', 'EMERGENCY_CLOSED', 'WARNING']);
  t += 2000; u.record(fix(t)); u.event('WARNING', 'ditching'); t += 10_000; u.tick(); await settle();
  expect(sent.flatMap(b => b.points).some(p => p.at === t - 10_000)).toBe(false);
  expect(u.state().queued).toBe(0);
});

it('without a connection keeps everything on the device, tries again with pauses, and sends it all when back', async () => {
  const { api, sent, setFail } = fakeApi();
  setFail('offline');
  const u = uploader(api);
  u.record(fix(t)); u.open(); await settle();
  expect(u.state().status).toBe('waiting');
  for (let s = 1; s <= 30; s++) { t += 1000; u.record(fix(t)); u.tick(); await settle(); }
  // A first try, then after 5 s, 10 s and 20 s: not every tick.
  expect((api.start as jest.Mock).mock.calls.length).toBeLessThanOrEqual(4);
  expect(storage.getItem('nav.emergencyTrack.v1')).toContain('"at":' + t);

  // The app reloaded (same flight): carries on from what it kept.
  const again = new EmergencyUploader({ flightId: FLIGHT, registration: null, api, now, storage });
  again.setAllowed(true);
  setFail(null);
  t += 30_000; again.tick(); await settle();
  const points = sent.flatMap(b => b.points);
  expect(points).toHaveLength(31);
  expect(new Set(points.map(p => p.at)).size).toBe(31);
  expect(again.state()).toEqual({ status: 'sending', sentAt: t, queued: 0 });
});

it('a 401 (a token refresh lost to a server restart) is tried again, not taken as the end', async () => {
  const { api, sent, setFail } = fakeApi();
  setFail(401);
  const u = uploader(api);
  u.record(fix(t)); u.open(); await settle();
  expect(u.state().status).not.toBe('stopped');
  setFail(null);
  t += 6000; u.record(fix(t)); u.tick(); await settle();
  expect(sent.flatMap(b => b.points)).toHaveLength(2);
});

it('stops for good when the server refuses (no consent there), and a bad batch only drops that batch', async () => {
  const a = fakeApi();
  a.setFail(403);
  const u = uploader(a.api);
  u.record(fix(t)); u.open(); await settle();
  expect(u.state().status).toBe('stopped');
  t += 60_000; u.record(fix(t)); u.tick(); await settle();
  expect(a.api.start).toHaveBeenCalledTimes(1);

  storage = new MemoryStorage();
  const b = fakeApi();
  const v = uploader(b.api);
  v.record(fix(t)); v.open(); await settle();
  b.setFail(400);
  t += 6000; v.record(fix(t)); v.tick(); await settle();
  b.setFail(null);
  t += 6000; v.record(fix(t)); v.tick(); await settle();
  expect(v.state().status).toBe('sending');
  expect(b.sent.flatMap(x => x.points).map(p => p.at)).toEqual([t - 12_000, t]);
});

it('not allowed (consent, the setting, signed out): nothing recorded is sent, and turning it off drops what was waiting', async () => {
  const { api, setFail } = fakeApi();
  const u = new EmergencyUploader({ flightId: FLIGHT, registration: null, api, now, storage });
  u.record(fix(t)); u.open(); u.tick(); await settle();
  expect(api.start).not.toHaveBeenCalled();
  expect(u.state().status).toBe('off');

  setFail('offline');
  u.setAllowed(true); u.open(); await settle();
  expect(u.state().queued).toBeGreaterThan(0);
  u.setAllowed(false);
  expect(u.state()).toEqual({ status: 'off', sentAt: null, queued: 0 });
});

it('the end of the flight sends what is left, ends the track and keeps nothing on the device', async () => {
  const { api, sent } = fakeApi();
  const u = uploader(api);
  u.record(fix(t)); u.open(); await settle();
  t += 2000; u.record(fix(t));
  await u.end();
  expect(sent.flatMap(b => b.events).map(e => e.kind)).toContain('FLIGHT_ENDED');
  expect(sent.flatMap(b => b.points).map(p => p.at)).toContain(t);
  expect(api.end).toHaveBeenCalledWith(7);
  expect(storage.getItem('nav.emergencyTrack.v1')).toBeNull();
  expect(u.state().status).toBe('stopped');

  // A flight that never opened the page: nothing to end.
  const other = fakeApi();
  const w = uploader(other.api);
  w.record(fix(t));
  await w.end();
  expect(other.api.start).not.toHaveBeenCalled();
  expect(other.api.end).not.toHaveBeenCalled();
});

it('makes flight ids the server accepts', () => {
  expect(newFlightId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

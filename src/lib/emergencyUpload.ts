/**
 * The emergency track: while the pilot has the emergency page open during a GPS flight, every GPS fix
 * (from five minutes before it opened) and what the pilot does there go to our server, so the flight's
 * last minutes can be found after an accident even if the phone can't. With consent (the navigation
 * terms from version 2) and the setting on; nothing to tap, never in the way.
 *
 * Sent every few seconds; without a connection kept on this device (surviving a reload) and sent when
 * one comes back. A fix is stored once on the server however often it's sent, so a lost answer is
 * simply sent again.
 */
import type { EmergencyEvent, EmergencyPoint } from '../api/backend';

/** How far back the track starts when the page opens. */
export const BEFORE_MS = 5 * 60_000;
/** After the page closes, still sent this long: an emergency doesn't end when a page does. */
export const AFTER_CLOSE_MS = 10 * 60_000;
/** A batch at most this often. */
export const SEND_EVERY_MS = 5000;
/** Waits between tries after a failure: longer each time, up to the last. */
const RETRY_MS = [5000, 10_000, 20_000, 30_000];
/** The server's limits for one batch. */
const BATCH_POINTS = 600;
const BATCH_EVENTS = 100;
/** Hours offline at one fix a second: past it the oldest go, not the first five minutes. */
const MAX_QUEUED = 20_000;
const STORAGE_KEY = 'nav.emergencyTrack.v1';

export interface EmergencyApi {
  start(clientFlightId: string, registration: string | null): Promise<{ id: number }>;
  send(id: number, points: EmergencyPoint[], events: EmergencyEvent[]): Promise<unknown>;
  end(id: number): Promise<unknown>;
}

/**
 * off: not allowed (no consent, the setting off, or not signed in); idle: allowed, not sharing;
 * sending: sharing, the last batch went through (or is going); waiting: kept here, to be sent when
 * the server can be reached; stopped: the server refused (or the flight ended).
 */
export type EmergencyStatus = 'off' | 'idle' | 'sending' | 'waiting' | 'stopped';

export interface EmergencyState {
  status: EmergencyStatus;
  /** When a batch last went through (ms), if one has. */
  sentAt: number | null;
  /** Fixes and events kept here, not yet sent. */
  queued: number;
}

interface Stored {
  flightId: string;
  registration: string | null;
  trackId: number | null;
  /** The page open (null), or sharing until then (ms), or not sharing (0). */
  until: number | null;
  points: EmergencyPoint[];
  events: EmergencyEvent[];
  recent: EmergencyPoint[];
  sentAt: number | null;
  stopped: boolean;
}

/**
 * An HTTP status the server refused with for good (not a connection problem): sending stops. Not 401:
 * one comes when a token refresh fails as the server restarts (a deploy) and the batch goes out without
 * one; signed out for real, the uploader is turned off (setAllowed) anyway.
 */
const FINAL = new Set([403, 404, 409]);

export interface UploaderOptions {
  flightId: string;
  registration: string | null;
  api: EmergencyApi;
  now?: () => number;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  onChange?: (state: EmergencyState) => void;
}

export class EmergencyUploader {
  private s: Stored;
  private allowed = false;
  private busy = false;
  private failures = 0;
  private nextTry = 0;
  private lastSend = 0;
  private dirty = false;
  private readonly api: EmergencyApi;
  private readonly now: () => number;
  private readonly storage: UploaderOptions['storage'];
  private readonly onChange?: (state: EmergencyState) => void;

  constructor(o: UploaderOptions) {
    this.api = o.api;
    this.now = o.now ?? Date.now;
    this.storage = o.storage === undefined ? (typeof localStorage === 'undefined' ? null : localStorage) : o.storage;
    this.onChange = o.onChange;
    const kept = this.load();
    // The same flight (the page reloaded): carries on where it was, unsent fixes and all.
    this.s = kept && kept.flightId === o.flightId ? { ...kept, registration: kept.registration ?? o.registration }
      : { flightId: o.flightId, registration: o.registration, trackId: null, until: 0, points: [], events: [], recent: [], sentAt: null, stopped: false };
  }

  /** Consent, the setting and being signed in; turned off, nothing more is sent and what's kept here goes. */
  setAllowed(allowed: boolean): void {
    if (allowed === this.allowed) return;
    this.allowed = allowed;
    if (!allowed) {
      this.s.points = [];
      this.s.events = [];
      this.s.until = 0;
      this.save();
    }
    this.changed();
  }

  /** Every GPS fix of the flight: the last minutes kept, and while sharing, queued to send. */
  record(p: EmergencyPoint): void {
    const cut = p.at - BEFORE_MS;
    if (this.s.recent.length && this.s.recent[this.s.recent.length - 1].at >= p.at) return;
    this.s.recent.push(p);
    while (this.s.recent.length && this.s.recent[0].at < cut) this.s.recent.shift();
    if (this.sharing()) {
      this.s.points.push(p);
      this.trimQueue();
    }
    this.dirty = true;
  }

  /** The emergency page opened: sharing starts (with the minutes before), or carries on. */
  open(): void {
    if (!this.allowed || this.s.stopped) return;
    const wasSharing = this.sharing();
    this.s.until = null;
    if (!wasSharing) {
      // The minutes before, the ones not already queued (sent before is fine: stored once).
      const last = this.s.points.length ? this.s.points[this.s.points.length - 1].at : -Infinity;
      this.s.points.push(...this.s.recent.filter(p => p.at > last));
      this.trimQueue();
    }
    this.queueEvent('EMERGENCY_OPENED');
    this.nextTry = 0;
    this.lastSend = 0;
    this.save();
    void this.flush();
  }

  /** The page closed: shared another ten minutes. */
  close(): void {
    if (this.s.until !== null) return;
    this.queueEvent('EMERGENCY_CLOSED');
    this.s.until = this.now() + AFTER_CLOSE_MS;
    this.save();
  }

  /** Something the pilot did or saw; kept only while sharing. */
  event(kind: string, detail?: string | null): void {
    if (!this.sharing()) return;
    this.queueEvent(kind, detail);
    this.dirty = true;
  }

  /** Called every second or so: sends a batch when one is due, and keeps the queue on this device. */
  tick(): void {
    const t = this.now();
    if (this.dirty) { this.save(); this.dirty = false; }
    if (!this.allowed || this.s.stopped || this.busy) return;
    if (this.queued() === 0 || t < this.nextTry || t - this.lastSend < SEND_EVERY_MS) return;
    void this.flush();
  }

  /** The flight ended: what's left is sent, the track closed, and nothing kept here. */
  async end(): Promise<void> {
    if (this.s.trackId !== null || this.sharing()) {
      this.queueEvent('FLIGHT_ENDED');
      this.s.until = 0;
      if (this.allowed && !this.s.stopped) {
        await this.flush();
        if (this.queued() === 0 && this.s.trackId !== null) {
          try { await this.api.end(this.s.trackId); } catch { /* the server ends it on its own after 90 days */ }
        }
      }
    }
    // The pilot ended the flight, so it went well: anything not sent (no connection) isn't needed.
    this.clear();
    this.s.stopped = true;
    this.changed();
  }

  state(): EmergencyState {
    const status: EmergencyStatus = !this.allowed ? 'off'
      : this.s.stopped ? 'stopped'
        : this.failures > 0 ? 'waiting'
          : this.sharing() || this.queued() > 0 ? 'sending' : 'idle';
    return { status, sentAt: this.s.sentAt, queued: this.queued() };
  }

  // ---

  private sharing(): boolean {
    return this.allowed && !this.s.stopped && (this.s.until === null || this.now() < this.s.until);
  }

  private queued(): number {
    return this.s.points.length + this.s.events.length;
  }

  private queueEvent(kind: string, detail?: string | null): void {
    this.s.events.push({ at: this.now(), kind, detail: detail ?? null });
    if (this.s.events.length > MAX_QUEUED / 10) this.s.events.splice(1, 1);
    this.changed();
  }

  /** Past the limit the oldest go, but not the first five minutes (how it began). */
  private trimQueue(): void {
    const over = this.s.points.length - MAX_QUEUED;
    if (over <= 0) return;
    const first = this.s.points[0].at;
    const keep = this.s.points.findIndex(p => p.at > first + BEFORE_MS);
    this.s.points.splice(keep < 0 ? 0 : keep, over);
  }

  private async flush(): Promise<void> {
    if (this.busy || !this.allowed || this.s.stopped) return;
    this.busy = true;
    this.lastSend = this.now();
    let batch = { points: 0, events: 0 };
    try {
      if (this.s.trackId === null) {
        this.s.trackId = (await this.api.start(this.s.flightId, this.s.registration)).id;
        this.save();
      }
      while (this.queued() > 0) {
        const points = this.s.points.slice(0, BATCH_POINTS);
        const events = this.s.events.slice(0, BATCH_EVENTS);
        batch = { points: points.length, events: events.length };
        await this.api.send(this.s.trackId, points, events);
        this.s.points.splice(0, points.length);
        this.s.events.splice(0, events.length);
        this.s.sentAt = this.now();
        this.save();
      }
      this.failures = 0;
      this.nextTry = 0;
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 400 && batch.points + batch.events > 0) {
        // That batch can't be stored (a bad fix): it goes, the rest is sent.
        this.s.points.splice(0, batch.points);
        this.s.events.splice(0, batch.events);
        this.failures = 0;
      } else if (status != null && FINAL.has(status)) {
        // Refused for good (no consent on the server, the track ended or gone): stop, keep nothing.
        this.s.stopped = true;
        this.s.points = [];
        this.s.events = [];
        this.failures = 0;
      } else {
        this.nextTry = this.now() + RETRY_MS[Math.min(this.failures, RETRY_MS.length - 1)];
        this.failures++;
      }
      this.save();
    } finally {
      this.busy = false;
      this.changed();
    }
  }

  private changed(): void {
    this.onChange?.(this.state());
  }

  private load(): Stored | null {
    try {
      const raw = this.storage?.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) as Stored : null;
    } catch {
      return null;
    }
  }

  private save(): void {
    try { this.storage?.setItem(STORAGE_KEY, JSON.stringify(this.s)); } catch { /* full or private: still in memory */ }
  }

  private clear(): void {
    try { this.storage?.removeItem(STORAGE_KEY); } catch { /* private mode */ }
  }
}

/** A new flight's id (a UUID), for the server to know the same flight when the app starts it again. */
export function newFlightId(): string {
  const c = typeof crypto !== 'undefined' ? crypto : null;
  if (c?.randomUUID) return c.randomUUID();
  const b = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(b); else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const FLIGHT_KEY = 'nav.flightId';

/** The current GPS flight's id: kept while it carries on (a reload), a new one for a new flight. */
export function flightIdFor(carryingOn: boolean): string {
  try {
    const kept = localStorage.getItem(FLIGHT_KEY);
    if (carryingOn && kept) return kept;
    const id = newFlightId();
    localStorage.setItem(FLIGHT_KEY, id);
    return id;
  } catch {
    return newFlightId();
  }
}

export function clearFlightId(): void {
  try { localStorage.removeItem(FLIGHT_KEY); } catch { /* private mode */ }
}

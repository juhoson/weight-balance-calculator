/**
 * Counts use of the planner and navigation on our own server, for the site admins' statistics (the
 * apps too, which Umami doesn't see). Sends only what was used and on which platform; the server keeps
 * no address and nothing on the device identifies it (see the backend's UsageService).
 */
import { postUsage } from '../api/backend';
import { nativePlatform } from './native';

/** The planner opened; a weight and balance worked out; a GPS flight started (never the demo). */
export type UsageEvent = 'planner' | 'calculation' | 'navigation';

/** Counted once a page load (an app start); navigation every flight. */
const ONCE_A_LOAD: ReadonlySet<UsageEvent> = new Set<UsageEvent>(['planner', 'calculation']);
const counted = new Set<UsageEvent>();

export function countUse(event: UsageEvent): void {
  if (process.env.NODE_ENV === 'test' && !testing) return;
  if (ONCE_A_LOAD.has(event)) {
    if (counted.has(event)) return;
    counted.add(event);
  }
  // Statistics must never get in the way: a failure is just not counted.
  postUsage(event, nativePlatform()).catch(() => undefined);
}

let testing = false;
/** Tests of this module: counts in tests, and forgets what was counted. */
export function usageForTests(on: boolean): void {
  testing = on;
  counted.clear();
}

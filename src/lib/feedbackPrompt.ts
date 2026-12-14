/**
 * When the debrief asks for feedback on the app: after the first 3 flights, then every 5th, unless the
 * pilot turned it off; it can always be opened from the debrief's link. Counted on this device.
 */
const KEY = 'navFeedback.v1';

interface State { flights: number; off: boolean }

const read = (): State => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<State> | null;
    return { flights: typeof s?.flights === 'number' ? s.flights : 0, off: s?.off === true };
  } catch {
    return { flights: 0, off: false };
  }
};
const write = (s: State) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } };

/** Asked after this flight (the nth, counted from 1)? */
export const asksAfter = (n: number) => n <= 3 || n % 5 === 0;

/** One more flight ended: whether to ask after it. */
export function flightEnded(): boolean {
  const s = read();
  const next = { ...s, flights: s.flights + 1 };
  write(next);
  return !s.off && asksAfter(next.flights);
}

export function stopAsking(): void { write({ ...read(), off: true }); }

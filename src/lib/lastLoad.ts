/**
 * The people and baggage of the last flight planned on this device: the pilot's own weight comes back
 * by itself (it's nearly always the same pilot), the rest with one tap. Kept on the device only.
 */
import type { CalculatorInputs } from '../components/WeightBalanceCalculator';

export const LOAD_FIELDS = [
  'pilotWeight', 'frontPassengerWeight', 'rearLeftPassengerWeight', 'rearRightPassengerWeight', 'backPassengerWeight',
  'baggageWeight', 'baggage2Weight',
] as const;
export type LoadField = typeof LOAD_FIELDS[number];
export type Load = Record<LoadField, number>;
/** With the seat layout it was entered for: passengers only come back to the same layout. */
export interface SavedLoad { load: Load; layout: string }

const KEY = 'lastLoad.v1';
const PASSENGERS: LoadField[] = ['frontPassengerWeight', 'rearLeftPassengerWeight', 'rearRightPassengerWeight', 'backPassengerWeight'];

export const loadOf = (inputs: CalculatorInputs): Load =>
  Object.fromEntries(LOAD_FIELDS.map(f => [f, Number(inputs[f]) || 0])) as Load;

export const sameLoad = (a: Load, b: Load) => LOAD_FIELDS.every(f => a[f] === b[f]);

export function loadLastLoad(): SavedLoad | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as SavedLoad | null;
    if (!v || typeof v.layout !== 'string' || !v.load) return null;
    const load = Object.fromEntries(LOAD_FIELDS.map(f => {
      const n = Number(v.load[f]);
      return [f, Number.isFinite(n) && n >= 0 && n < 1000 ? n : 0];
    })) as Load;
    return { load, layout: v.layout };
  } catch {
    return null;
  }
}

export function saveLastLoad(saved: SavedLoad): void {
  try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* not remembered; fine */ }
}

/** "2 passengers, 15 kg baggage": what the one tap brings back; null when there's nothing but the pilot. */
export function loadSummary(load: Load): string | null {
  const people = PASSENGERS.filter(f => load[f] > 0).length;
  const baggage = load.baggageWeight + load.baggage2Weight;
  const parts = [
    ...(people > 0 ? [`${people} passenger${people === 1 ? '' : 's'}`] : []),
    ...(baggage > 0 ? [`${Math.round(baggage)} kg baggage`] : []),
  ];
  return parts.length ? parts.join(', ') : null;
}

/** Nothing entered yet besides the pilot. */
export const onlyPilot = (load: Load) => LOAD_FIELDS.every(f => f === 'pilotWeight' || load[f] === 0);

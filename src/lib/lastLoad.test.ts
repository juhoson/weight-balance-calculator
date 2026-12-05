import { loadLastLoad, loadOf, loadSummary, onlyPilot, saveLastLoad } from './lastLoad';
import type { CalculatorInputs } from '../components/WeightBalanceCalculator';

const inputs = (o: Partial<CalculatorInputs> = {}): CalculatorInputs => ({
  pilotWeight: 80, frontPassengerWeight: 0, rearLeftPassengerWeight: 0, rearRightPassengerWeight: 0, backPassengerWeight: 0,
  baggageWeight: 0, baggage2Weight: 0, fuelAmount: 100, fuel2Amount: 0, fuelUnit: 'liters', flightTime: 60, powerSetting: '75%', ...o,
});

beforeEach(() => localStorage.clear());

test('kept on the device and read back; nonsense left out', () => {
  expect(loadLastLoad()).toBeNull();
  saveLastLoad({ load: loadOf(inputs({ frontPassengerWeight: 70, baggageWeight: 12 })), layout: 'standard' });
  expect(loadLastLoad()).toEqual({ layout: 'standard', load: expect.objectContaining({ pilotWeight: 80, frontPassengerWeight: 70, baggageWeight: 12 }) });
  localStorage.setItem('lastLoad.v1', JSON.stringify({ layout: 'standard', load: { pilotWeight: -5, baggageWeight: 'x' } }));
  expect(loadLastLoad()?.load).toEqual(expect.objectContaining({ pilotWeight: 0, baggageWeight: 0 }));
});

test('what the one tap brings back, in words; nothing to offer with only the pilot', () => {
  expect(loadSummary(loadOf(inputs({ frontPassengerWeight: 70, rearLeftPassengerWeight: 60, baggageWeight: 10, baggage2Weight: 5 }))))
    .toBe('2 passengers, 15 kg baggage');
  expect(loadSummary(loadOf(inputs({ frontPassengerWeight: 70 })))).toBe('1 passenger');
  expect(loadSummary(loadOf(inputs()))).toBeNull();
  expect(onlyPilot(loadOf(inputs()))).toBe(true);
  expect(onlyPilot(loadOf(inputs({ baggageWeight: 1 })))).toBe(false);
});

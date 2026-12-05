import { callDue, civilDusk, daylightWarning, feedsFromBothTanks, floorAhead, fuelState, isAfterSunset, pumpForTankSwitch, sunElevationDeg, tankSwitchDue } from './flightWarnings';
import type { AirspaceView } from '../types/route';

const sq = [[16, 59], [17, 59], [17, 60], [16, 60], [16, 59]] as Array<[number, number]>;
const a = (id: string, type: string, icaoClass: string | null, lowerFt: number, datum: 'MSL' | 'GND' | 'STD' = 'MSL'): AirspaceView => ({
  id, name: id, type, icaoClass, activation: null, frequencies: [], polygon: sq,
  lower: { ft: lowerFt, datum, label: `${lowerFt} ft` }, upper: { ft: 9500, datum: 'MSL', label: 'FL95' },
});

test('climbing into the floor of controlled airspace above: within 300 ft or a minute of climb', () => {
  const tma = a('TMA', 'TMA', 'C', 1500);
  expect(floorAhead([tma], 1250, 500)).toMatchObject({ gapFt: 250 });
  expect(floorAhead([tma], 1000, 700)).toMatchObject({ gapFt: 500 }); // a minute at 700 ft/min
  expect(floorAhead([tma], 1000, 300)).toBeNull(); // 500 ft away at 300 ft/min
  expect(floorAhead([tma], 1250, 0)).toBeNull(); // level
  expect(floorAhead([a('G', 'GLIDING', null, 1500)], 1250, 500)).toBeNull(); // nothing to ask
  expect(floorAhead([a('AGL', 'TMA', 'C', 1500, 'GND')], 1250, 500)).toBeNull(); // above the ground: not comparable
});

test('a call is due 3 minutes before controlled airspace', () => {
  expect(callDue({ inNm: 4 }, 100)).toBeCloseTo(2.4, 1);
  expect(callDue({ inNm: 6 }, 100)).toBeNull();
  expect(callDue(null, 100)).toBeNull();
});

test('fuel: what is left now, until the reserve, and at the destination', () => {
  const plan = { liters: 120, litersPerHour: 30, reserveLiters: 22, taxiLiters: 4 };
  const t0 = Date.UTC(2026, 10, 28, 10, 0);
  expect(fuelState(plan, null, t0, 50, 100)).toBeNull();
  const s = fuelState(plan, t0, t0 + 2 * 3_600_000, 50, 100);
  expect(s?.remainingL).toBeCloseTo(56, 5); // 120 - 4 - 60
  expect(s?.minutesToReserve).toBeCloseTo(68, 5); // 34 L at 30 L/h
  expect(s?.atDestinationL).toBeCloseTo(41, 5); // 30 min more: 15 L
  const late = fuelState(plan, t0, t0 + 3.2 * 3_600_000, 50, 100);
  expect(late?.minutesToReserve).toBeLessThan(15);
  expect(late?.atDestinationL).toBeLessThan(plan.reserveLiters);
});

test('the end of civil twilight in Stockholm: early in winter, late in summer', () => {
  const winter = civilDusk(new Date(Date.UTC(2026, 11, 21, 12)), 59.35, 17.94);
  expect(winter?.getUTCHours()).toBe(14); // about 14:30Z (15:30 local) at the solstice
  const summer = civilDusk(new Date(Date.UTC(2026, 5, 21, 12)), 59.35, 17.94);
  expect(summer?.getUTCHours()).toBeGreaterThanOrEqual(21); // after 23 local
  expect(civilDusk(new Date(Date.UTC(2026, 5, 21, 12)), 69.0, 18.9)).toBeNull(); // Tromsø: midnight sun
});

test('daylight: warned when landing after dusk, or 30 minutes before it', () => {
  const where = { lat: 59.35, lon: 17.94 };
  const dusk = civilDusk(new Date(Date.UTC(2026, 11, 21, 12)), where.lat, where.lon) as Date;
  const before = (min: number) => dusk.getTime() - min * 60_000;
  expect(daylightWarning(before(120), before(60), where)).toBeNull();
  expect(daylightWarning(before(120), before(-10), where)?.kind).toBe('late');
  expect(daylightWarning(before(20), before(10), where)?.kind).toBe('soon');
});

test('tank switching: every 30 minutes on a flight of an hour or more; not for high-wing Cessnas', () => {
  const t0 = Date.UTC(2026, 10, 28, 10, 0);
  const min = (m: number) => t0 + m * 60_000;
  expect(tankSwitchDue(null, null, min(40), 60)).toBe(false); // not airborne
  expect(tankSwitchDue(t0, null, min(29), 60)).toBe(false);
  expect(tankSwitchDue(t0, null, min(30), 60)).toBe(true);
  expect(tankSwitchDue(t0, null, min(35), 10)).toBe(false); // a 45-minute flight
  expect(tankSwitchDue(t0, min(31), min(50), 40)).toBe(false); // switched 19 min ago
  expect(tankSwitchDue(t0, min(31), min(61), 40)).toBe(true);
  expect(['C172S', 'C152', 'R182', 'C182T', 'C172RG'].every(feedsFromBothTanks)).toBe(true);
  expect(['PA28-161', 'DA40NG', 'SR22', 'AA-5B', 'PA-18'].some(feedsFromBothTanks)).toBe(false);
});

test('the DA40 switches tanks with the fuel pump on', () => {
  expect(['DA40NG', 'DA40D', 'DA-40'].every(pumpForTankSwitch)).toBe(true);
  expect(['PA28-161', 'C172S', 'DA20'].some(pumpForTankSwitch)).toBe(false);
});

describe('the sun', () => {
  // Stockholm (59.33 N, 18.07 E) on 21 June: high at noon, set at midnight; on 21 December: set by 15:00 UTC.
  test('high at midsummer noon, below the horizon at midwinter afternoon and at night', () => {
    expect(sunElevationDeg(new Date('2026-06-21T11:00:00Z'), 59.33, 18.07)).toBeGreaterThan(50);
    expect(sunElevationDeg(new Date('2026-06-21T11:00:00Z'), 59.33, 18.07)).toBeLessThan(56);
    expect(isAfterSunset(new Date('2026-06-21T11:00:00Z'), 59.33, 18.07)).toBe(false);
    expect(isAfterSunset(new Date('2026-12-21T15:00:00Z'), 59.33, 18.07)).toBe(true);
    expect(isAfterSunset(new Date('2026-12-21T10:30:00Z'), 59.33, 18.07)).toBe(false);
    expect(isAfterSunset(new Date('2026-12-21T23:00:00Z'), 59.33, 18.07)).toBe(true);
  });
});

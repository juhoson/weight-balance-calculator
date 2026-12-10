import { departureClimb, type DepartureClimb, departureClimbLabel, TAKEOFF_ROLL_NM, takeoffRunway } from './departure';
import type { AirportInfo, Metar } from '../types/route';

// Runway 12/30, the route heading south.
const dep: AirportInfo = {
  code: 'ESSX', name: 'Test', type: 'small_airport', lat: 59.6, lon: 16.6, elevationFt: 100, country: 'SE', municipality: '',
  runways: [{ le: '12', he: '30', lengthFt: 3000, surface: 'ASP', leHeadingTrue: 120, heHeadingTrue: 300, headingEstimated: false }],
};
const south = { lat: 59.1, lon: 16.6 };
const metar = (windDirTrue: number, windKt: number) => ({ windDirTrue, windKt, gustKt: null } as unknown as Metar);
const summer = new Date('2026-07-01T12:00:00Z');

it('climbs out on the runway into the wind to 700 ft before turning on course', () => {
  const d = departureClimb(dep, metar(290, 12), south, { fpm: 700, kt: 79 }, summer) as DepartureClimb;
  expect(d).toMatchObject({ runway: '30', headingDeg: 300, by: 'wind' });
  expect(d.nm).toBeCloseTo(1.32, 2); // 1 min at 79 kt
  expect(d.lat).toBeGreaterThan(dep.lat); // north-west of the field
  expect(d.lon).toBeLessThan(dep.lon);
  expect(departureClimbLabel(d)).toBe('RWY 30 to 700 ft');
});

it('without a wind, takes the runway most along the course', () => {
  expect(departureClimb(dep, null, south, null, summer)).toMatchObject({ runway: '12', by: 'course' });
});

it('needs no climb-out when the course is along the runway, or the runways have no headings', () => {
  expect(departureClimb(dep, null, { lat: 59.4, lon: 17.13 }, null, summer)).toBeNull(); // ~120°
  expect(departureClimb({ ...dep, runways: [] }, metar(290, 12), south, null, summer)).toBeNull();
});

it('chooses a takeoff runway even when the course is along it, with its length', () => {
  expect(takeoffRunway(dep, null, { lat: 59.4, lon: 17.13 }, summer)).toEqual({ runway: '12', headingDeg: 120, lengthFt: 3000, at: null, by: 'course' });
  expect(takeoffRunway(dep, metar(290, 12), south, summer)).toMatchObject({ runway: '30', by: 'wind' });
  expect(takeoffRunway({ ...dep, runways: [] }, null, south, summer)).toBeNull();
});

it('from the runway threshold, climbs out along the runway after the takeoff roll', () => {
  // The threshold of 30: 1 NM south-east of the reference point, as at a field with it off the runway.
  const threshold = { lat: dep.lat - 0.5 / 60, lon: dep.lon + (0.866 / 60) / Math.cos((dep.lat * Math.PI) / 180) };
  const d = departureClimb(dep, metar(290, 12), south, { fpm: 700, kt: 79 }, summer, threshold) as DepartureClimb;
  const fromRef = departureClimb(dep, metar(290, 12), south, { fpm: 700, kt: 79 }, summer) as DepartureClimb;
  expect(d.nm).toBeCloseTo(fromRef.nm, 5);
  const dist = Math.hypot((d.lat - threshold.lat) * 60, (d.lon - threshold.lon) * 60 * Math.cos((dep.lat * Math.PI) / 180));
  expect(dist).toBeCloseTo(d.nm + TAKEOFF_ROLL_NM, 2);
  const bearing = (Math.atan2((d.lon - threshold.lon) * Math.cos((dep.lat * Math.PI) / 180), d.lat - threshold.lat) * 180 / Math.PI + 360) % 360;
  expect(bearing).toBeCloseTo(300, 0);
});

it('knows where the takeoff runway starts when the runway data does', () => {
  const withEnds: AirportInfo = { ...dep, runways: [{ ...dep.runways[0], leLat: 59.59, leLon: 16.58, heLat: 59.61, heLon: 16.62 }] };
  expect(takeoffRunway(withEnds, metar(290, 12), south, summer)).toMatchObject({ runway: '30', at: { lat: 59.61, lon: 16.62 } });
  expect(takeoffRunway(withEnds, null, south, summer)).toMatchObject({ runway: '12', at: { lat: 59.59, lon: 16.58 } });
});

it('takes off on the runway the taxi clearance gives, whatever the wind; one the field lacks is ignored', () => {
  // Wind for 30, cleared to holding point RWY 12.
  expect(takeoffRunway(dep, metar(290, 12), south, summer, '12')).toMatchObject({ runway: '12', headingDeg: 120, by: 'cleared' });
  expect(takeoffRunway(dep, metar(290, 12), south, summer, '19')).toMatchObject({ runway: '30', by: 'wind' });
  // The climb-out is along the cleared runway too.
  expect(departureClimb(dep, metar(290, 12), south, null, summer, null, '12')).toMatchObject({ runway: '12', headingDeg: 120 });
});

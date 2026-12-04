import { Cover, type CoverAt } from './landcover';
import { DITCHING_CHECKLIST, iceSeason, landingSpots } from './landingSpots';
import type { GlideInput } from './glide';

// Flat ground at 0 ft; the aircraft at 2,000 ft over 59.5N 17E, gliding 1:9 at 70 kt.
const at = { lat: 59.5, lon: 17.0 };
const k = Math.cos((59.5 * Math.PI) / 180);
/** East and north of the aircraft, NM. */
const en = (p: { lat: number; lon: number }) => [(p.lon - at.lon) * 60 * k, (p.lat - at.lat) * 60];
const glide = (wind: GlideInput['wind'] = null, altFt = 2000): GlideInput => ({ at, altFt, ratio: 9, tasKt: 70, wind, terrain: null, groundFt: 0 });
/** Wind from a direction at a speed, as lib/openMeteo has it. */
const from = (deg: number, kt: number) => ({ u: -kt * Math.sin((deg * Math.PI) / 180), v: -kt * Math.cos((deg * Math.PI) / 180), tempC: null });

// Forest everywhere, a field 1.5 NM east (1,000 m north-south by 300 m east-west), a lake 1 NM west (1.2 km across).
const world: CoverAt = p => {
  const [e, n] = en(p);
  if (e > 1.4 && e < 1.4 + 300 / 1852 && Math.abs(n) < 500 / 1852) return Cover.FIELD;
  if (Math.hypot(e + 1, n) < 600 / 1852) return Cover.LAKE;
  return Cover.FOREST;
};
const winter = new Date(2027, 1, 20), summer = new Date(2027, 6, 1);

it('finds the field and lands along it, into the wind', () => {
  const [best] = landingSpots(glide(from(180, 10)), world, summer);
  expect(best.kind).toBe('field');
  expect(best.headingDeg).toBe(180); // north to south, into a southerly wind
  expect(best.lengthM).toBeGreaterThanOrEqual(900);
  expect(best.headwindKt).toBeCloseTo(10, 5);
  expect(en(best.at)[0]).toBeGreaterThan(1.4);
  expect(best.arrivalAglFt).toBeGreaterThan(500);
  expect(best.nm).toBeCloseTo(1.5, 0);
});

it('with the wind across the field: the run lands within 60° of it, or not on the narrow way', () => {
  const spots = landingSpots(glide(from(90, 12)), world, summer);
  const field = spots.find(s => s.kind === 'field');
  // 300 m across in the wind's direction is too short: along it, with 60° off the wind at most.
  if (field) expect([30, 150]).toContain(Math.round(field.headingDeg));
});

it('a frozen lake in the ice season, open water only as the last resort', () => {
  const kinds = (d: Date) => landingSpots(glide(), world, d).map(s => s.kind);
  expect(kinds(winter)).toContain('ice');
  expect(kinds(summer)).not.toContain('water'); // the field is there
  const lakeOnly: CoverAt = p => (world(p) === Cover.LAKE ? Cover.LAKE : Cover.FOREST);
  expect(landingSpots(glide(), lakeOnly, summer).map(s => s.kind)).toEqual(['water']);
  expect(landingSpots(glide(), lakeOnly, winter)[0].kind).toBe('ice');
});

it('nothing beyond the glide or without height to set up', () => {
  expect(landingSpots(glide(null, 400), world, summer)).toEqual([]);
  expect(landingSpots(glide(null, 2000), () => Cover.FOREST, summer)).toEqual([]);
});

it('knows the ice season by latitude and date', () => {
  expect(iceSeason(59.6, new Date(2027, 1, 15))).toBe(true); // Västerås, February
  expect(iceSeason(59.6, new Date(2027, 3, 20))).toBe(false); // ... late April
  expect(iceSeason(65.6, new Date(2027, 3, 20))).toBe(true); // Luleå, late April
  expect(iceSeason(55.6, new Date(2027, 1, 15))).toBe(false); // Malmö
  expect(iceSeason(62, new Date(2027, 6, 1))).toBe(false);
});

it('the ditching checklist keeps the gear up and the aircraft flying', () => {
  expect(DITCHING_CHECKLIST.find(i => i.item === 'Retractable gear')!.action).toBe('UP');
  expect(DITCHING_CHECKLIST.some(i => /keep it flying/.test(i.action))).toBe(true);
});

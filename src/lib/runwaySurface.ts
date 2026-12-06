/**
 * OurAirports' runway surfaces are free-text codes ("ASP", "TURF-G", "GRE", "ASPH-TURF"): a word for a pilot,
 * or null when the code says nothing (UNK, X, a lone letter we can't read).
 */
const WORDS: [RegExp, string][] = [
  [/^(ASP|ASPH|ASPHALT|BIT|BITUMEN|TARMAC|MACADAM)$/, 'asphalt'],
  [/^(CON|CONC|CONCRETE|C)$/, 'concrete'],
  [/^(PEM|PAVED|PAV)$/, 'paved'],
  [/^(TURF|GRS|GRASS|GRE|G|SOD|GRASSED.*)$/, 'grass'],
  [/^(GVL|GRVL|GRAVEL|GRV)$/, 'gravel'],
  [/^(DIRT|EARTH|CLAY|SAND|SOIL|LATERITE)$/, 'dirt'],
  [/^(WATER|WAT)$/, 'water'],
  [/^(SNOW)$/, 'snow'],
  [/^(ICE)$/, 'ice'],
];

const UNKNOWN = /^(UNK|UNKNOWN|X|N|S|L|B|U)$/;

/** A runway surface in words: "asphalt", "grass", "asphalt/grass"; null if unknown. */
export function surfaceWords(code: string | null | undefined): string | null {
  const raw = (code ?? '').trim().toUpperCase();
  if (!raw || UNKNOWN.test(raw)) return null;
  // The first part is the surface; a single letter after it is its condition (G good, F fair, P poor, E excellent).
  const parts = raw.split(/[-/,]+|\s+(?=\S)/).filter((p, i) => p && !(i > 0 && p.length === 1));
  const words = parts.map(p => WORDS.find(([re]) => re.test(p))?.[1] ?? null);
  if (words.every(w => w == null)) return raw.length <= 3 ? null : raw.toLowerCase();
  return Array.from(new Set(words.filter((w): w is string => w != null))).join('/');
}

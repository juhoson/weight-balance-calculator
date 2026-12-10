import { Cover, COVER_CELLS, COVER_ZOOM, coverGrid, coverLookup, type CoverTile, decodeTile, groundLines, tileKey, tilesAround } from './landcover';

// A minimal vector tile encoder, for the reader to read back.
const varint = (n: number, out: number[]) => { while (n > 127) { out.push((n & 127) | 128); n = Math.floor(n / 128); } out.push(n); };
const key = (n: number, wire: number, out: number[]) => varint(n * 8 + wire, out);
const bytes = (n: number, body: number[], out: number[]) => { key(n, 2, out); varint(body.length, out); out.push(...body); };
const str = (s: string) => Array.from(s).map(c => c.charCodeAt(0));
const zz = (n: number) => (n < 0 ? -2 * n - 1 : 2 * n);
/** A closed ring (polygon) or a line as MoveTo, LineTo, (ClosePath). */
function geom(points: Array<[number, number]>, close: boolean): number[] {
  const out: number[] = [];
  let x = 0, y = 0;
  points.forEach(([px, py], i) => {
    if (i === 0) out.push(1 + 8 * 1);
    if (i === 1) out.push(2 + 8 * (points.length - 1));
    out.push(zz(px - x), zz(py - y));
    x = px; y = py;
  });
  if (close) out.push(7 + 8);
  return out;
}
const packed = (n: number, values: number[], out: number[]) => { const b: number[] = []; values.forEach(v => varint(v, b)); bytes(n, b, out); };
function layer(name: string, feats: Array<{ kind: string; type: number; pts: Array<[number, number]> }>): number[] {
  const kinds = Array.from(new Set(feats.map(f => f.kind)));
  const l: number[] = [];
  bytes(1, str(name), l);
  feats.forEach(f => {
    const fb: number[] = [];
    packed(2, [0, kinds.indexOf(f.kind)], fb);
    key(3, 0, fb); varint(f.type, fb);
    packed(4, geom(f.pts, f.type === 3), fb);
    bytes(2, fb, l);
  });
  bytes(3, str('kind'), l);
  kinds.forEach(k => { const v: number[] = []; bytes(1, str(k), v); bytes(4, v, l); });
  key(5, 0, l); varint(4096, l);
  key(15, 0, l); varint(2, l);
  return l;
}
const square = (x0: number, y0: number, x1: number, y1: number): Array<[number, number]> => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
function tile(): Uint8Array {
  const out: number[] = [];
  // Land on the left three quarters, sea on the right.
  bytes(3, layer('earth', [{ kind: 'earth', type: 3, pts: square(0, 0, 3072, 4096) }]), out);
  bytes(3, layer('landuse', [
    { kind: 'farmland', type: 3, pts: square(0, 0, 2048, 2048) },
    { kind: 'forest', type: 3, pts: square(0, 2048, 2048, 4096) },
    { kind: 'residential', type: 3, pts: square(2048, 0, 3072, 1024) },
    { kind: 'nature_reserve', type: 3, pts: square(0, 0, 4096, 4096) },
  ]), out);
  bytes(3, layer('water', [{ kind: 'water', type: 3, pts: square(2048, 2048, 3072, 3072) }]), out);
  bytes(3, layer('roads', [{ kind: 'major_road', type: 2, pts: [[1024, 0], [1024, 2048]] }]), out);
  return new Uint8Array(out);
}

it('reads a vector tile\'s layers, kinds and geometry', () => {
  const layers = decodeTile(tile());
  expect(layers.map(l => l.name)).toEqual(['earth', 'landuse', 'water', 'roads']);
  const landuse = layers[1];
  expect(landuse.extent).toBe(4096);
  expect(landuse.features.map(f => f.kind)).toEqual(['farmland', 'forest', 'residential', 'nature_reserve']);
  expect(landuse.features[0].geometry[0]).toEqual([[0, 0], [2048, 0], [2048, 2048], [0, 2048], [0, 0]]);
  expect(layers[3].features[0]).toMatchObject({ type: 2, geometry: [[[1024, 0], [1024, 2048]]] });
});

it('turns the tile into cells of field, forest, lake, sea, built-up and road', () => {
  const g = coverGrid(decodeTile(tile()));
  const at = (col: number, row: number) => g[row * COVER_CELLS + col];
  expect(at(10, 10)).toBe(Cover.FIELD); // the nature reserve over it changes nothing
  expect(at(10, 200)).toBe(Cover.FOREST);
  expect(at(150, 30)).toBe(Cover.BUILT);
  expect(at(150, 150)).toBe(Cover.LAKE);
  expect(at(240, 100)).toBe(Cover.SEA);
  expect(at(150, 220)).toBe(Cover.LAND);
  expect(at(64, 50)).toBe(Cover.ROAD);
  expect(at(70, 50)).toBe(Cover.FIELD);
});

it('finds the cell under a point in the tiles loaded', () => {
  const p = { lat: 59.6, lon: 16.6 };
  const [t] = tilesAround(p, 0.01);
  expect(t.z).toBe(COVER_ZOOM);
  const grid = new Uint8Array(COVER_CELLS * COVER_CELLS).fill(Cover.FOREST);
  const tiles = new Map<string, CoverTile | null>([[tileKey(t.z, t.x, t.y), { ...t, grid }]]);
  expect(coverLookup(tiles)(p)).toBe(Cover.FOREST);
  expect(coverLookup(tiles)({ lat: 61, lon: 16.6 })).toBeNull();
  expect(tilesAround(p, 10).length).toBeGreaterThan(4);
});

it('roads, railways and rivers come out of a tile as lines in degrees; footways and lakes do not', () => {
  const layers = [
    { name: 'roads', extent: 4096, features: [
      { type: 2, kind: 'highway', geometry: [[[0, 2048], [4096, 2048]]] as Array<Array<[number, number]>> },
      { type: 2, kind: 'rail', geometry: [[[2048, 0], [2048, 4096]]] as Array<Array<[number, number]>> },
      { type: 2, kind: 'path', geometry: [[[0, 0], [10, 10]]] as Array<Array<[number, number]>> },
    ] },
    { name: 'water', extent: 4096, features: [
      { type: 2, kind: 'river', geometry: [[[0, 0], [4096, 4096]]] as Array<Array<[number, number]>> },
      { type: 3, kind: 'lake', geometry: [[[0, 0], [100, 0], [100, 100], [0, 0]]] as Array<Array<[number, number]>> },
    ] },
  ];
  const lines = groundLines(layers, 11, 1121, 594);
  expect(lines.map(l => l.kind)).toEqual(['highway', 'rail', 'river']);
  const [lat, lon] = lines[0].points[0];
  expect(lon).toBeCloseTo(-180 + (1121 / 2048) * 360, 5);
  // Halfway down the tile: between its north and south edges.
  const latOf = (ty: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / 2048))) * 180) / Math.PI;
  expect(lat).toBeCloseTo(latOf(594.5), 5);
  // West to east along the middle of the tile.
  expect(lines[0].points[1][1]).toBeGreaterThan(lon);
});

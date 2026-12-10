/**
 * What the ground is (field, forest, lake, sea, built-up), from the base map's own vector tiles
 * (Protomaps, from OpenStreetMap): the same tiles the map draws and the navigation mode keeps for
 * offline along the route, so it works without a connection where the map does. Each tile is
 * turned into a grid of cells about 40 m across, for the horizon's ground and the emergency's
 * landing spots. OpenStreetMap's land use only: no power lines, fences, ditches or crops.
 */
import React from 'react';
import { BASEMAP_TILE_URL } from '../api/backend';

type At = { lat: number; lon: number };

export const Cover = {
  /** Land the map says nothing about. */
  LAND: 0,
  SEA: 1,
  LAKE: 2,
  FIELD: 3,
  FOREST: 4,
  BUILT: 5,
  ROAD: 6,
  WETLAND: 7,
  RUNWAY: 8,
} as const;
export type Cover = typeof Cover[keyof typeof Cover];

/** The zoom the tiles are read at: the base map's deepest (its data stops there). */
export const COVER_ZOOM = 11;
/** Cells across a tile. */
export const COVER_CELLS = 256;

// ---- A minimal Mapbox Vector Tile reader (protobuf): just layers, features, their kind and geometry.

class Reader {
  pos = 0;
  constructor(readonly buf: Uint8Array, readonly end = buf.length) {}
  varint(): number {
    let result = 0, shift = 0, b: number;
    do {
      b = this.buf[this.pos++];
      result += (b & 0x7f) * 2 ** shift;
      shift += 7;
    } while (b & 0x80);
    return result;
  }
  /** The next field: its number and wire type, or null at the end. */
  field(): { n: number; wire: number } | null {
    if (this.pos >= this.end) return null;
    const key = this.varint();
    return { n: Math.floor(key / 8), wire: key & 7 };
  }
  bytes(): Reader {
    const len = this.varint();
    const r = new Reader(this.buf, this.pos + len);
    r.pos = this.pos;
    this.pos += len;
    return r;
  }
  string(): string {
    const r = this.bytes();
    // UTF-8 by hand (TextDecoder isn't everywhere the tests run); the kinds are plain ASCII anyway.
    let s = '';
    for (let i = r.pos; i < r.end;) {
      const b = this.buf[i++];
      let c = b;
      if (b >= 0xf0) { c = ((b & 7) << 18) | ((this.buf[i++] & 63) << 12) | ((this.buf[i++] & 63) << 6) | (this.buf[i++] & 63); }
      else if (b >= 0xe0) { c = ((b & 15) << 12) | ((this.buf[i++] & 63) << 6) | (this.buf[i++] & 63); }
      else if (b >= 0xc0) { c = ((b & 31) << 6) | (this.buf[i++] & 63); }
      s += String.fromCodePoint(c);
    }
    return s;
  }
  packed(): number[] {
    const r = this.bytes(), out: number[] = [];
    while (r.pos < r.end) out.push(r.varint());
    return out;
  }
  skip(wire: number): void {
    if (wire === 0) this.varint();
    else if (wire === 1) this.pos += 8;
    else if (wire === 2) this.pos += this.varint();
    else if (wire === 5) this.pos += 4;
    else throw new Error(`unknown wire type ${wire}`);
  }
}

/** 1 point, 2 line, 3 polygon; rings (or lines) in tile units (0..extent). */
export interface TileFeature {
  type: number;
  kind: string | null;
  geometry: Array<Array<[number, number]>>;
}

export interface TileLayer {
  name: string;
  extent: number;
  features: TileFeature[];
}

function decodeGeometry(cmds: number[]): Array<Array<[number, number]>> {
  const out: Array<Array<[number, number]>> = [];
  let x = 0, y = 0, i = 0, line: Array<[number, number]> | null = null;
  const zz = (n: number) => (n % 2 === 1 ? -(n + 1) / 2 : n / 2);
  while (i < cmds.length) {
    const c = cmds[i++], id = c & 7, count = Math.floor(c / 8);
    if (id === 7) { if (line && line.length) line.push([line[0][0], line[0][1]]); continue; }
    for (let k = 0; k < count && i + 1 < cmds.length + 1; k++) {
      x += zz(cmds[i++]);
      y += zz(cmds[i++]);
      if (id === 1) { line = [[x, y]]; out.push(line); } else if (line) line.push([x, y]);
    }
  }
  return out;
}

/** The layers of a vector tile, each feature with its `kind` and geometry. */
export function decodeTile(data: Uint8Array): TileLayer[] {
  const layers: TileLayer[] = [];
  const tile = new Reader(data);
  for (let f = tile.field(); f; f = tile.field()) {
    if (f.n !== 3 || f.wire !== 2) { tile.skip(f.wire); continue; }
    const l = tile.bytes();
    let name = '', extent = 4096;
    const keys: string[] = [], values: Array<string | number | boolean | null> = [];
    const raw: Array<{ tags: number[]; type: number; geom: number[] }> = [];
    for (let g = l.field(); g; g = l.field()) {
      if (g.n === 1 && g.wire === 2) name = l.string();
      else if (g.n === 3 && g.wire === 2) keys.push(l.string());
      else if (g.n === 5 && g.wire === 0) extent = l.varint();
      else if (g.n === 4 && g.wire === 2) {
        const v = l.bytes();
        let value: string | number | boolean | null = null;
        for (let h = v.field(); h; h = v.field()) {
          if (h.n === 1 && h.wire === 2) value = v.string();
          else if (h.wire === 0) value = v.varint();
          else v.skip(h.wire);
        }
        values.push(value);
      } else if (g.n === 2 && g.wire === 2) {
        const fr = l.bytes();
        const feat = { tags: [] as number[], type: 0, geom: [] as number[] };
        for (let h = fr.field(); h; h = fr.field()) {
          if (h.n === 2 && h.wire === 2) feat.tags = fr.packed();
          else if (h.n === 3 && h.wire === 0) feat.type = fr.varint();
          else if (h.n === 4 && h.wire === 2) feat.geom = fr.packed();
          else fr.skip(h.wire);
        }
        raw.push(feat);
      } else l.skip(g.wire);
    }
    const kindKey = keys.indexOf('kind');
    layers.push({
      name, extent,
      features: raw.map(r => {
        let kind: string | null = null;
        for (let t = 0; t + 1 < r.tags.length; t += 2) {
          if (r.tags[t] === kindKey) { const v = values[r.tags[t + 1]]; kind = typeof v === 'string' ? v : null; }
        }
        return { type: r.type, kind, geometry: decodeGeometry(r.geom) };
      }),
    });
  }
  return layers;
}

// ---- The tile as a grid of what the ground is.

const FIELD_KINDS = new Set(['farmland', 'meadow', 'grass', 'grassland', 'village_green', 'heath', 'aerodrome']);
const FOREST_KINDS = new Set(['forest', 'wood', 'scrub', 'orchard', 'vineyard', 'bare_rock', 'scree', 'glacier']);
const WETLAND_KINDS = new Set(['wetland', 'marsh', 'bog', 'swamp', 'mud']);
/** Overlays the map draws over everything else: they say nothing about the ground. */
const OVERLAY_KINDS = new Set(['nature_reserve', 'national_park', 'protected_area', 'military', 'beach', 'sand']);
const ROAD_KINDS = new Set(['highway', 'major_road', 'medium_road', 'rail']);

/** Fills the cells whose centres are inside the polygon (its rings, even-odd), in tile units. */
function fillPolygon(grid: Uint8Array, rings: Array<Array<[number, number]>>, scale: number, paint: (old: number) => number) {
  let minY = Infinity, maxY = -Infinity;
  for (const r of rings) for (const [, y] of r) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
  const r0 = Math.max(0, Math.ceil(minY / scale - 0.5)), r1 = Math.min(COVER_CELLS - 1, Math.floor(maxY / scale - 0.5));
  const xs: number[] = [];
  for (let row = r0; row <= r1; row++) {
    const cy = (row + 0.5) * scale;
    xs.length = 0;
    for (const ring of rings) {
      for (let i = 0; i + 1 < ring.length; i++) {
        const [x1, y1] = ring[i], [x2, y2] = ring[i + 1];
        if ((y1 <= cy) !== (y2 <= cy)) xs.push(x1 + ((cy - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const c0 = Math.max(0, Math.ceil(xs[i] / scale - 0.5)), c1 = Math.min(COVER_CELLS - 1, Math.floor(xs[i + 1] / scale - 0.5));
      for (let col = c0; col <= c1; col++) { const k = row * COVER_CELLS + col; grid[k] = paint(grid[k]); }
    }
  }
}

/** Marks the cells a line passes through. */
function strokeLine(grid: Uint8Array, line: Array<[number, number]>, scale: number, paint: (old: number) => number) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [x1, y1] = line[i], [x2, y2] = line[i + 1];
    const steps = Math.max(1, Math.ceil((Math.hypot(x2 - x1, y2 - y1) / scale) * 2));
    for (let s = 0; s <= steps; s++) {
      const col = Math.floor((x1 + ((x2 - x1) * s) / steps) / scale), row = Math.floor((y1 + ((y2 - y1) * s) / steps) / scale);
      if (col < 0 || row < 0 || col >= COVER_CELLS || row >= COVER_CELLS) continue;
      const k = row * COVER_CELLS + col;
      grid[k] = paint(grid[k]);
    }
  }
}

/** The kind of ground in each cell, row by row from the tile's north-west corner. */
export function coverGrid(layers: TileLayer[]): Uint8Array {
  const grid = new Uint8Array(COVER_CELLS * COVER_CELLS);
  const layer = (name: string) => layers.find(l => l.name === name);
  const polygons = (name: string) => (layer(name)?.features ?? []).filter(f => f.type === 3);
  const scaleOf = (name: string) => (layer(name)?.extent ?? 4096) / COVER_CELLS;
  // Sea where the land (the "earth") isn't.
  const earth = polygons('earth');
  grid.fill(Cover.SEA);
  earth.forEach(f => fillPolygon(grid, f.geometry, scaleOf('earth'), () => Cover.LAND));
  const landuse = polygons('landuse');
  const pass = (kinds: (k: string) => boolean, to: Cover) => landuse.filter(f => f.kind && kinds(f.kind))
    .forEach(f => fillPolygon(grid, f.geometry, scaleOf('landuse'), old => (old === Cover.SEA ? old : to)));
  pass(k => FIELD_KINDS.has(k), Cover.FIELD);
  pass(k => FOREST_KINDS.has(k), Cover.FOREST);
  pass(k => WETLAND_KINDS.has(k), Cover.WETLAND);
  // Anything else the map has a kind for (homes, industry, parks, sports grounds, cemeteries, ...) is built-up.
  pass(k => !FIELD_KINDS.has(k) && !FOREST_KINDS.has(k) && !WETLAND_KINDS.has(k) && !OVERLAY_KINDS.has(k) && k !== 'runway', Cover.BUILT);
  polygons('buildings').forEach(f => fillPolygon(grid, f.geometry, scaleOf('buildings'), () => Cover.BUILT));
  polygons('water').forEach(f => fillPolygon(grid, f.geometry, scaleOf('water'), old => (old === Cover.SEA ? Cover.SEA : Cover.LAKE)));
  pass(k => k === 'runway', Cover.RUNWAY);
  // Roads and railways cut fields (with wires and ditches along them).
  (layer('roads')?.features ?? []).filter(f => f.type === 2 && f.kind && ROAD_KINDS.has(f.kind))
    .forEach(f => f.geometry.forEach(line => strokeLine(grid, line, scaleOf('roads'),
      old => (old === Cover.FIELD || old === Cover.LAND ? Cover.ROAD : old))));
  return grid;
}

// ---- Lines on the ground: roads, railways and rivers, for the horizon (seen from the air at a distance).

export type GroundLineKind = 'highway' | 'road' | 'rail' | 'river';
export interface GroundLine {
  kind: GroundLineKind;
  /** [lat, lon] along it. */
  points: Array<[number, number]>;
}
const LINE_KIND: Record<string, GroundLineKind> = {
  highway: 'highway', major_road: 'road', medium_road: 'road', rail: 'rail', river: 'river', canal: 'river',
};

/** A tile's roads, railways and rivers as lines, in degrees. */
export function groundLines(layers: TileLayer[], z: number, x: number, y: number): GroundLine[] {
  const out: GroundLine[] = [];
  const n = 2 ** z;
  for (const name of ['roads', 'water']) {
    const l = layers.find(t => t.name === name);
    if (!l) continue;
    for (const f of l.features) {
      const kind = f.type === 2 && f.kind ? LINE_KIND[f.kind] : undefined;
      if (!kind) continue;
      for (const line of f.geometry) {
        if (line.length < 2) continue;
        out.push({
          kind,
          points: line.map(([px, py]) => {
            const lon = ((x + px / l.extent) / n) * 360 - 180;
            const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + py / l.extent)) / n))) * 180) / Math.PI;
            return [lat, lon] as [number, number];
          }),
        });
      }
    }
  }
  return out;
}

// ---- Tiles by position, loaded as needed and kept.

export interface CoverTile { z: number; x: number; y: number; grid: Uint8Array; lines?: GroundLine[] }

const n2 = (z: number) => 2 ** z;
const tileXf = (lon: number, z: number) => ((lon + 180) / 360) * n2(z);
const tileYf = (lat: number, z: number) => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n2(z);
};

export const tileKey = (z: number, x: number, y: number) => `${z}/${x}/${y}`;

/** The tiles a set of tiles needs for a circle round a point. */
export function tilesAround(p: At, radiusNm: number, z = COVER_ZOOM): Array<{ z: number; x: number; y: number }> {
  const dLat = radiusNm / 60, dLon = radiusNm / (60 * Math.cos((p.lat * Math.PI) / 180));
  const x0 = Math.floor(tileXf(p.lon - dLon, z)), x1 = Math.floor(tileXf(p.lon + dLon, z));
  const y0 = Math.floor(tileYf(p.lat + dLat, z)), y1 = Math.floor(tileYf(p.lat - dLat, z));
  const out: Array<{ z: number; x: number; y: number }> = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) out.push({ z, x, y });
  return out;
}

/** What the ground is at a point, from the tiles loaded; null where none is. With the tiles' roads, railways and rivers. */
export type CoverAt = ((p: At) => Cover | null) & { lines?: GroundLine[] };

export function coverLookup(tiles: Map<string, CoverTile | null>, z = COVER_ZOOM): CoverAt {
  const lookup: CoverAt = p => {
    const fx = tileXf(p.lon, z), fy = tileYf(p.lat, z);
    const t = tiles.get(tileKey(z, Math.floor(fx), Math.floor(fy)));
    if (!t) return null;
    const col = Math.min(COVER_CELLS - 1, Math.floor((fx - t.x) * COVER_CELLS));
    const row = Math.min(COVER_CELLS - 1, Math.floor((fy - t.y) * COVER_CELLS));
    return t.grid[row * COVER_CELLS + col] as Cover;
  };
  lookup.lines = Array.from(tiles.values()).flatMap(t => t?.lines ?? []);
  return lookup;
}

/** One tile's ground, from the network or the offline cache: null where the base map has no tile; throws when it can't be had. */
export async function fetchCoverTile(z: number, x: number, y: number, signal?: AbortSignal): Promise<CoverTile | null> {
  const url = BASEMAP_TILE_URL.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(y));
  const res = await fetch(url, { signal });
  // 204: no tile there (outside the base map), so nothing known.
  if (res.status === 204) return null;
  if (!res.ok) throw new Error(`base map tile ${z}/${x}/${y}: ${res.status}`);
  let data = new Uint8Array(await res.arrayBuffer());
  // A gzipped body the browser didn't undo (served from a cache without its header).
  if (data[0] === 0x1f && data[1] === 0x8b && typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'));
    data = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  const layers = decodeTile(data);
  return { z, x, y, grid: coverGrid(layers), lines: groundLines(layers, z, x, y) };
}

/** Kept at most: about 3 MB of cells. */
const MAX_TILES = 48;

/**
 * What the ground is within `radiusNm` of a point, the tiles loaded as the point moves into new ones
 * (and the ones far behind let go). Null until a tile is in; a tile that couldn't be had is asked
 * again when the tiles wanted next change.
 */
export function useCover(center: At | null, radiusNm: number): CoverAt | null {
  const tiles = React.useRef(new Map<string, CoverTile | null>());
  const pending = React.useRef(new Set<string>());
  const [version, setVersion] = React.useState(0);
  const sig = center && radiusNm > 0 ? tilesAround(center, radiusNm).map(t => tileKey(t.z, t.x, t.y)).join(',') : '';
  React.useEffect(() => {
    if (!sig) return undefined;
    const keys = sig.split(',');
    if (tiles.current.size > MAX_TILES) {
      Array.from(tiles.current.keys()).filter(k => !keys.includes(k)).forEach(k => tiles.current.delete(k));
    }
    let live = true;
    const todo = keys.filter(k => !tiles.current.has(k) && !pending.current.has(k));
    (async () => {
      for (const k of todo) {
        if (!live) return;
        const [z, x, y] = k.split('/').map(Number);
        pending.current.add(k);
        try {
          tiles.current.set(k, await fetchCoverTile(z, x, y));
          if (live) setVersion(v => v + 1);
        } catch {
          // Offline without it, or the server busy: asked again later.
        } finally {
          pending.current.delete(k);
        }
      }
    })();
    return () => { live = false; };
  }, [sig]);
  return React.useMemo(() => (version > 0 ? coverLookup(new Map(tiles.current)) : null), [version]);
}

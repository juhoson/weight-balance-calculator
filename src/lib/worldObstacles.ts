/**
 * The obstacles anywhere: Sweden's from its AIP (lib/obstacles.ts), the others from openAIP through
 * the server, a cell of the map at a time. A cell is all there or not at all, so one that isn't
 * loaded never looks like one without obstacles: whoever uses them is told (loading, failed).
 */
import React from 'react';
import { ApiError, fetchObstacleCell } from '../api/backend';
import { positionAlong, routeLengthNm } from './navigation';
import { loadObstacles, type Obstacle } from './obstacles';

type At = { lat: number; lon: number };
type AipData = Awaited<ReturnType<typeof loadObstacles>>;

/** A cell's size, degrees (the server's). */
const CELL_LAT = 1;
const CELL_LON = 2;
/** The server loads a country in up to a few minutes the first time: asked again this often, this many times. */
const RETRY_MS = 10_000;
const MAX_TRIES = 36;
/** Cells that couldn't be had are asked for again after this. */
const AGAIN_MS = 60_000;
/** The route is followed in steps of this. */
const STEP_NM = 5;

const wait = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); });

/** The cells ("south/west") in a box. */
export function cellsIn(south: number, west: number, north: number, east: number): string[] {
  const out: string[] = [];
  for (let s = Math.max(-90, Math.floor(south)); s <= Math.min(89, Math.floor(north)); s += CELL_LAT) {
    for (let w = Math.floor(west / CELL_LON) * CELL_LON; w <= east; w += CELL_LON) {
      out.push(`${s}/${((((w + 180) % 360) + 360) % 360) - 180}`);
    }
  }
  return out;
}

/** The cells within `nm` of a route, or of a point. */
export function cellsAlong(route: At[], nm: number): string[] {
  const length = route.length > 1 ? routeLengthNm(route) : 0;
  const steps = Math.ceil(length / STEP_NM);
  const points = length > 0 ? Array.from({ length: steps + 1 }, (_, i) => positionAlong(route, (length * i) / steps)) : route.slice(0, 1);
  const cells = new Set<string>();
  points.forEach(p => {
    const lat = (nm + STEP_NM / 2) / 60;
    const lon = lat / Math.max(0.05, Math.cos((Math.min(89, Math.abs(p.lat) + lat) * Math.PI) / 180));
    cellsIn(p.lat - lat, p.lon - lon, p.lat + lat, p.lon + lon).forEach(c => cells.add(c));
  });
  return Array.from(cells).sort();
}

const loaded = new Map<string, Promise<Obstacle[]>>();

/** Test hook. */
export function resetObstacleCells(): void {
  loaded.clear();
}

async function fetchCell(cell: string): Promise<Obstacle[]> {
  const [south, west] = cell.split('/').map(Number);
  for (let tries = 1; ; tries++) {
    try {
      const list = await fetchObstacleCell(south, west);
      if (!Array.isArray(list)) throw new Error('No obstacle list');
      return list.map(([lat, lon, topFt, heightFt, type, name, basis]) => ({
        lat, lon, topFt, heightFt, type, name, lit: false, basis: basis as Obstacle['basis'],
      }));
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 503 || tries >= MAX_TRIES) throw e;
      await wait(RETRY_MS);
    }
  }
}

/** A cell's obstacles outside Sweden, once it's all there; one that fails is asked for again next time. */
export function loadCell(cell: string): Promise<Obstacle[]> {
  let p = loaded.get(cell);
  if (!p) {
    p = fetchCell(cell);
    loaded.set(cell, p);
    p.catch(() => loaded.delete(cell));
  }
  return p;
}

/** The obstacles within `nm` of a route that are there by the deadline, and whether that's all of them. */
export async function obstaclesBy(route: At[], nm: number, deadline: number): Promise<{ obstacles: Obstacle[]; complete: boolean }> {
  const late = wait(Math.max(0, deadline - Date.now())).then(() => null);
  const lists = await Promise.all([
    loadObstacles().then(d => d.obstacles, () => null),
    ...cellsAlong(route, nm).map(c => Promise.race([loadCell(c).catch(() => null), late])),
  ]);
  return { obstacles: lists.flatMap(l => l ?? []), complete: lists.every(l => l !== null) };
}

export interface WorldObstacles {
  /** What has loaded so far; null before the AIP's have. */
  data: { obstacles: Obstacle[]; dates: AipData['dates'] } | null;
  loading: boolean;
  /** Some couldn't be had (asked for again every minute). */
  failed: boolean;
}

/** The obstacles within `nm` of a route or point, as they load. */
export function useObstacles(route: At[], nm: number): WorldObstacles {
  const [aip, setAip] = React.useState<AipData | 'failed' | null>(null);
  React.useEffect(() => {
    let live = true;
    loadObstacles().then(d => { if (live) setAip(d); }, () => { if (live) setAip('failed'); });
    return () => { live = false; };
  }, []);
  const key = React.useMemo(() => cellsAlong(route, nm).join(' '), [route, nm]);
  const [cells, setCells] = React.useState<{ key: string; lists: Record<string, Obstacle[] | 'failed'> }>({ key: '', lists: {} });
  React.useEffect(() => {
    setCells({ key, lists: {} });
    if (!key) return undefined;
    let live = true;
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    const load = (cell: string) => {
      const put = (list: Obstacle[] | 'failed') => {
        if (live) setCells(c => (c.key === key ? { key, lists: { ...c.lists, [cell]: list } } : c));
      };
      loadCell(cell).then(put, () => {
        put('failed');
        if (live) timers.push(setTimeout(() => load(cell), AGAIN_MS));
      });
    };
    key.split(' ').forEach(load);
    return () => { live = false; timers.forEach(clearTimeout); };
  }, [key]);
  return React.useMemo(() => {
    const wanted = key ? key.split(' ') : [];
    const got = cells.key === key ? wanted.map(c => cells.lists[c]) : wanted.map(() => undefined);
    return {
      data: aip && aip !== 'failed'
        ? { dates: aip.dates, obstacles: [...aip.obstacles, ...got.flatMap(l => (Array.isArray(l) ? l : []))] } : null,
      loading: aip === null || got.some(l => l === undefined),
      failed: aip === 'failed' || got.some(l => l === 'failed'),
    };
  }, [aip, cells, key]);
}

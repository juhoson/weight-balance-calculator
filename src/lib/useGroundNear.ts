import React from 'react';
import { fetchTerrain, terrainGridFor, type TerrainGrid } from './glide';
import { distanceNm } from './openMeteo';

type At = { lat: number; lon: number };

/** The patch around the aircraft: this far each way, samples this far apart (169 points, two calls). */
export const PATCH_NM = 3;
export const PATCH_SPACING_NM = 0.5;
/** Fetched again this far from the last patch's centre, before the aircraft nears its edge. */
export const REFETCH_NM = 1.5;
/** After a failed fetch (offline), not again on every fix. */
const RETRY_MS = 30_000;

/**
 * The ground close around a position (Open-Meteo, 90 m DEM), fine enough for the height above ground
 * off the route line, where the route's grid is too coarse. Null until fetched, and with no position.
 */
export function useGroundNear(at: At | null): TerrainGrid | null {
  const [patch, setPatch] = React.useState<{ grid: TerrainGrid; centre: At } | null>(null);
  const busy = React.useRef(false);
  const failedAt = React.useRef(0);
  const lat = at?.lat, lon = at?.lon;
  React.useEffect(() => {
    if (lat == null || lon == null || busy.current || Date.now() - failedAt.current < RETRY_MS) return;
    if (patch && distanceNm(patch.centre.lat, patch.centre.lon, lat, lon) < REFETCH_NM) return;
    const spec = terrainGridFor([{ lat, lon }], PATCH_NM, PATCH_SPACING_NM);
    if (!spec) return;
    busy.current = true;
    fetchTerrain(spec)
      .then(grid => setPatch({ grid, centre: { lat, lon } }), () => { failedAt.current = Date.now(); })
      .finally(() => { busy.current = false; });
  }, [lat, lon, patch]);
  return at ? patch?.grid ?? null : null;
}

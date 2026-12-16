import { LOCAL_DATA_REFRESH_MS, refreshLocalData } from './localData';
import { refreshObstacles } from './obstacles';

/**
 * Keeps the data the app carries current from the server (local data: noise areas, fields' ways in and
 * out, circuits; Sweden's obstacles): at start and every few hours while open. Each answer is a 204
 * unless the server has something newer, so this costs next to nothing.
 */
export function keepDataCurrent(): void {
  const refresh = () => { void refreshLocalData(); void refreshObstacles(); };
  refresh();
  setInterval(refresh, LOCAL_DATA_REFRESH_MS);
}

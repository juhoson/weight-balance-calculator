import React from 'react';
import { Cloud, CloudAlert, CloudDownload, Loader2 } from 'lucide-react';
import { fetchMapStatus, type MapStatus } from '../../api/backend';
import { basemapCovers, canKeepOffline, countKept, keepOffline, offlineUrls, type OfflineProgress } from '../../lib/offlineMap';

type At = { lat: number; lon: number };

/**
 * While planning: whether the route's map (base map and airspace, as navigation mode keeps it) is on
 * this device for flying without a connection, and a button to save it now, e.g. at home on wifi.
 */
const OfflineMapStatus: React.FC<{ points: At[] }> = ({ points }) => {
  const [status, setStatus] = React.useState<MapStatus | null>(null);
  React.useEffect(() => {
    let live = true;
    Promise.resolve().then(() => fetchMapStatus()).then(s => { if (live) setStatus(s ?? null); }, () => undefined);
    return () => { live = false; };
  }, []);
  const key = points.map(p => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join(';');
  const urls = React.useMemo(() => offlineUrls(points, status), [key, status]);
  const [kept, setKept] = React.useState<number | null>(null);
  const [saving, setSaving] = React.useState<OfflineProgress | null>(null);
  const abort = React.useRef<AbortController | null>(null);

  React.useEffect(() => {
    abort.current?.abort();
    setSaving(null);
    setKept(null);
    if (!urls.length) return;
    let live = true;
    countKept(urls).then(n => { if (live) setKept(n); }, () => undefined);
    return () => { live = false; };
  }, [urls]);
  React.useEffect(() => () => abort.current?.abort(), []);

  if (!canKeepOffline()) return null;
  if (!urls.length) return null;

  const save = async () => {
    const ctrl = new AbortController();
    abort.current = ctrl;
    setSaving({ done: 0, total: urls.length, failed: 0 });
    const done = await keepOffline(urls, setSaving, ctrl.signal).catch(() => null);
    if (ctrl.signal.aborted) return;
    setSaving(done);
    setKept(await countKept(urls).catch(() => 0));
  };

  const pct = (n: number) => Math.round((n / urls.length) * 100);
  const onlineBase = !!status?.basemap && !basemapCovers(status, points);
  const all = kept === urls.length;
  const busy = !!saving && saving.done < saving.total;

  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-testid="offline-map" role="status" aria-live="polite">
      {kept == null ? (
        <><Loader2 className="h-4 w-4 animate-spin text-muted-foreground"/><span className="text-muted-foreground">Checking the map on this device…</span></>
      ) : busy ? (
        <><CloudDownload className="h-4 w-4 text-sky-600"/><span>Saving the map for offline… {Math.round((saving.done / saving.total) * 100)}%</span></>
      ) : all ? (
        <><Cloud className="h-4 w-4 text-emerald-600"/>
          <span className="font-medium text-emerald-700 dark:text-emerald-400">Map for this route saved for offline</span>
          {onlineBase && <span className="text-muted-foreground">(airspace only: the base map needs a connection here)</span>}</>
      ) : (
        <>
          {saving?.failed ? <CloudAlert className="h-4 w-4 text-amber-600"/> : <CloudDownload className="h-4 w-4 text-muted-foreground"/>}
          <span>
            {kept === 0 ? 'Map not saved for offline' : `Map ${pct(kept)}% saved for offline`}
            {saving?.failed ? `: ${saving.failed} tiles could not be saved` : ''}
          </span>
          <button type="button" onClick={save} className="rounded-md border border-input px-2 py-0.5 text-xs font-semibold hover:bg-muted">
            {saving?.failed ? 'Try again' : 'Save now'}
          </button>
          <span className="w-full text-xs text-muted-foreground">
            Navigation mode saves it too when it starts, but that needs a connection: save it now if you&apos;ll have none.
          </span>
        </>
      )}
    </div>
  );
};

export default OfflineMapStatus;

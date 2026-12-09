import React from 'react';
import { searchAirports } from '../../api/backend';
import { DTO_KIND_NAME, searchDto, type DtoPoint } from '../../lib/directTo';
import { bearingDistance, pad3 } from '../../lib/navigation';

interface Props {
  /** What can be flown to without a connection: the airfields, VRPs, fixes and navaids loaded. */
  points: DtoPoint[];
  /** The route's waypoints still ahead: listed with nothing typed. */
  routeAhead: DtoPoint[];
  here: { lat: number; lon: number } | null;
  /** The direct-to flown now, if any: it can be cancelled here. */
  active: DtoPoint | null;
  onPick: (p: DtoPoint) => void;
  onCancel: () => void;
}

const nmText = (nm: number) => (nm < 10 ? nm.toFixed(1) : String(Math.round(nm)));

/** The search for a point to fly direct to; any airport too, by asking the server (when there is a connection). */
const DirectToSearch: React.FC<Props> = ({ points, routeAhead, here, active, onPick, onCancel }) => {
  const [query, setQuery] = React.useState('');
  const [airports, setAirports] = React.useState<DtoPoint[]>([]);
  React.useEffect(() => {
    const q = query.trim();
    if (q.length < 2) { setAirports([]); return undefined; }
    let live = true;
    const id = window.setTimeout(() => {
      searchAirports(q).then(list => {
        if (live) {
          setAirports(list.map(a => ({
            kind: 'airport', code: a.code, name: [a.name, a.municipality].filter(Boolean).join(', '), lat: a.lat, lon: a.lon, elevationFt: a.elevationFt,
          })));
        }
      }, () => undefined);
    }, 250);
    return () => { live = false; window.clearTimeout(id); };
  }, [query]);
  const found = React.useMemo(() => searchDto(query, [...points, ...airports], here, routeAhead), [query, points, airports, here, routeAhead]);

  return (
    <div className="space-y-2 text-sm" data-testid="direct-to">
      {active && (
        <div className="flex items-center gap-2 rounded-md bg-fuchsia-950 px-2 py-1.5">
          <span className="flex-1">Flying direct to <strong>{active.code}</strong>, then on along the route.</span>
          <button type="button" className="rounded-md bg-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-600" onClick={onCancel}>
            Cancel direct-to
          </button>
        </div>
      )}
      <input type="search" autoFocus value={query} onChange={e => setQuery(e.target.value)} aria-label="Search for a point"
        placeholder="Airport, VRP, IFR fix or navaid"
        className="w-full rounded-md border border-slate-600 bg-slate-900 px-3 py-2 text-base text-slate-100 placeholder:text-slate-500"/>
      {!query.trim() && routeAhead.length > 0 && <p className="text-xs text-slate-400">The route ahead:</p>}
      <ul className="divide-y divide-slate-700">
        {found.map(p => {
          const to = here ? bearingDistance(here, p) : null;
          return (
            <li key={`${p.kind}:${p.code}:${p.lat.toFixed(3)},${p.lon.toFixed(3)}`}>
              <button type="button" className="flex w-full items-center gap-2 py-2 text-left hover:bg-slate-800" onClick={() => onPick(p)}>
                <span className="w-16 shrink-0 rounded bg-slate-800 px-1 py-0.5 text-center text-[10px] uppercase tracking-wide text-slate-300">{DTO_KIND_NAME[p.kind]}</span>
                <span className="flex-1">
                  <strong>{p.code}</strong>{p.name && p.name !== p.code && <span className="text-slate-300"> {p.name}</span>}
                </span>
                {to && <span className="shrink-0 text-xs tabular-nums text-slate-300">{nmText(to.nm)} NM · {pad3(to.deg)}°T</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {query.trim() && found.length === 0 && <p className="text-slate-400">Nothing found{query.trim().length < 2 ? ': type a little more' : ''}.</p>}
      <p className="text-xs text-slate-400">
        Straight from here to the point, then on along the route: back on it at the end of the leg the point is beside
        (a waypoint on the route: on from it). Check the airspace on the way and get any clearance first.
      </p>
    </div>
  );
};

export default DirectToSearch;

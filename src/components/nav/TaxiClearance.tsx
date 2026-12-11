import React from 'react';
import type { AirportLayout } from '../../lib/airportLayout';
import type { RunwayWindCheck } from '../../lib/wind';
import { apronChoices, fieldNames, HERE_M, parseClearance, taxiRoute, type LatLon, type TaxiClearance as Clearance, type TaxiRoute } from '../../lib/taxiRoute';

interface Props {
  code: string;
  layout: AirportLayout;
  from: LatLon;
  /** The clearance shown now, if any: its words to start from, and it can be cleared. */
  current: string | null;
  /** Where to, when nothing is typed yet: the runway to take off from, or the apron after landing. */
  suggested: string;
  onShow: (text: string, route: TaxiRoute) => void;
  onClear: () => void;
  /** The METAR's wind on a runway here, when worth saying (a tailwind, a strong crosswind). */
  windCheck?: (runway: string) => RunwayWindCheck | null;
}

const m = (v: number) => (v < 1000 ? `${Math.round(v / 10) * 10} m` : `${(v / 1000).toFixed(1)} km`);

/** What the clearance is read as, in words. */
export function clearanceText(c: Clearance, route: TaxiRoute | null): string {
  const to = route?.endName ?? (c.to?.kind === 'runway' ? `holding point RWY ${c.to.runway}` : c.to?.kind === 'hold' ? `holding point ${c.to.name}` : c.to?.ref ? `apron ${c.to.ref}` : c.to ? 'the apron' : null);
  return [...c.via, ...(to ? [to] : [])].join(' → ');
}

/** Type in the taxi clearance (or tap the taxiways in order): its route is found on the field's map and shown before it's used. */
const TaxiClearance: React.FC<Props> = ({ code, layout, from, current, suggested, onShow, onClear, windCheck }) => {
  const [text, setText] = React.useState(current ?? '');
  const names = React.useMemo(() => fieldNames(layout), [layout]);
  // No taxiways at all on the map (a grass strip): said so, rather than that they don't join up.
  const noTaxiways = !layout.features.some(f => f.kind === 'taxiway');
  const clearance = React.useMemo(() => parseClearance(text ? text : '', layout), [text, layout]);
  const withTo = React.useMemo(() => (clearance.to || !text.trim() ? clearance : parseClearance(`${text} ${suggested}`, layout)), [clearance, text, suggested, layout]);
  const route = React.useMemo(() => (withTo.via.length || withTo.to ? taxiRoute(layout, from, withTo) : null), [layout, from, withTo]);
  const add = (word: string) => setText(t => `${t.trim()} ${word}`.trim());
  const chip = 'rounded-md bg-slate-800 px-2.5 py-1.5 text-sm font-semibold tabular-nums hover:bg-slate-700';
  const runwayEnds = names.runways.map(r => `RWY ${r}`);
  const aprons = React.useMemo(() => apronChoices(code, layout), [code, layout]);
  return (
    <div className="space-y-3 text-sm" data-testid="taxi-clearance">
      <p className="text-slate-300">At <strong>{code}</strong>: the taxi clearance as given, e.g. <span className="font-mono">A E C holding point RWY 01</span>.</p>
      <div className="flex gap-2">
        <input type="text" autoFocus value={text} onChange={e => setText(e.target.value)} aria-label="Taxi clearance" autoCapitalize="characters"
          placeholder="Taxiways in order, then where to"
          className="min-w-0 flex-1 rounded-md border border-slate-600 bg-slate-900 px-3 py-2 font-mono text-base uppercase text-slate-100 placeholder:normal-case placeholder:text-slate-500"/>
        {text && <button type="button" className="rounded-md px-3 text-slate-300 hover:bg-slate-800" onClick={() => setText('')}>Clear</button>}
      </div>
      <div>
        <p className="mb-1 text-xs text-slate-400">Taxiways (tap in order)</p>
        <div className="flex flex-wrap gap-1.5">
          {names.taxiways.map(t => <button key={t} type="button" className={chip} onClick={() => add(t)}>{t}</button>)}
          {names.taxiways.length === 0 && <span className="text-xs text-slate-400">None named on the map here.</span>}
        </div>
      </div>
      <div>
        <p className="mb-1 text-xs text-slate-400">Where to</p>
        <div className="flex flex-wrap gap-1.5">
          {runwayEnds.map(r => <button key={r} type="button" className={chip} onClick={() => add(`HP ${r}`)}>HP {r}</button>)}
          {names.holds.map(h => <button key={h} type="button" className={chip} onClick={() => add(`HP ${h}`)}>HP {h}</button>)}
          {aprons.map(a => (
            <button key={a.ref} type="button" className={chip} onClick={() => add(`APRON ${a.ref}`)}>
              Apron {a.ref}{a.label && <span className="ml-1 font-normal text-slate-300">· {a.label}</span>}
            </button>
          ))}
          {aprons.length === 0 && <button type="button" className={chip} onClick={() => add('APRON')}>Apron</button>}
        </div>
      </div>

      {(withTo.via.length > 0 || withTo.to) && (
        <div className={`rounded-md px-3 py-2 ${route ? 'bg-fuchsia-950' : 'bg-amber-900/60'}`} data-testid="taxi-preview">
          <p className="font-semibold">{clearanceText(withTo, route)}{route ? (route.lengthM < HERE_M ? ' · you are there' : ` · ${m(route.lengthM)}`) : ''}</p>
          {!clearance.to && text.trim() && <p className="text-xs text-slate-300">No destination given: to {suggested.replace(/^HP /, 'holding point ').toLowerCase()}.</p>}
          {!route && (noTaxiways
            ? <p className="text-xs text-amber-100">No taxiways are mapped at {code}{withTo.to?.kind === 'apron' ? ', nor an apron or hangars' : ''}: taxi by the field&apos;s chart.</p>
            : <p className="text-xs text-amber-100">These taxiways don&apos;t join up on the map from here{withTo.to ? ' to there' : ''}: check the order, or the chart.</p>)}
          {route?.backtrack && <p className="text-xs text-slate-200" data-testid="taxi-backtrack">Along the runway to its end (backtrack): only with it clear. Announce it on the frequency, or get it from the tower.</p>}
          {route?.endName === 'the hangars' && <p className="text-xs text-slate-300">No apron on the map here: to the hangars.</p>}
          {route?.crosses.map(r => <p key={r} className="text-xs font-semibold text-amber-200">Crosses RWY {r}: hold short and get a clearance to cross.</p>)}
          {(() => {
            const rwy = route && /\bRWY (\d{2}[LRC]?)$/.exec(route.endName)?.[1];
            const check = rwy && windCheck ? windCheck(rwy) : null;
            return check && (
              <p className={`mt-1 rounded px-2 py-1 text-xs font-semibold ${check.level === 'warning' ? 'bg-red-700 text-white' : 'bg-amber-600/90 text-white'}`}
                role={check.level === 'warning' ? 'alert' : 'status'} data-testid="taxi-wind">
                RWY {rwy}: {check.text}
              </p>
            );
          })()}
          {route?.holdGuessed && <p className="text-xs text-slate-300">No holding position mapped there: the line stops about 75 m from the runway. Stop at the marking.</p>}
        </div>
      )}
      {clearance.unknown.length > 0 && (
        <p className="text-xs text-amber-200">Not on the map here: {clearance.unknown.join(', ')}.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!route} className="rounded-md bg-fuchsia-700 px-4 py-2 font-semibold text-white hover:bg-fuchsia-600 disabled:opacity-40"
          onClick={() => route && onShow(text.trim() || suggested, route)}>
          Show the route
        </button>
        {current != null && <button type="button" className="rounded-md bg-slate-700 px-4 py-2 font-semibold hover:bg-slate-600" onClick={onClear}>Remove it</button>}
      </div>
      <p className="text-xs text-slate-400">
        From OpenStreetMap: taxiways can be missing, misnamed or out of date. Follow the signs, the markings and ATC; check the aerodrome chart.
      </p>
    </div>
  );
};

export default TaxiClearance;

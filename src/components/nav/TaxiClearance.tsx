import React from 'react';
import type { AirportLayout } from '../../lib/airportLayout';
import type { RunwayWindCheck } from '../../lib/wind';
import {
  apronChoices, clearanceWords, fieldNames, HERE_M, parseClearance, placeTaxiway, reaches, suggestClearance, taxiRoute, taxiwaysByDistance,
  type LatLon, type TaxiClearance as Clearance, type TaxiRoute,
} from '../../lib/taxiRoute';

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
  /** Which way the aircraft is rolling (just landed), so the way off the runway is ahead, not behind. */
  trackDeg?: number | null;
}

/** The taxiways this near are marked with how far, m (the few nearest). */
const NEAR_M = 300, NEAR_COUNT = 3;

const m = (v: number) => (v < 1000 ? `${Math.round(v / 10) * 10} m` : `${(v / 1000).toFixed(1)} km`);

/** What the clearance is read as, in words. */
export function clearanceText(c: Clearance, route: TaxiRoute | null): string {
  const to = route?.endName ?? (c.to?.kind === 'runway' ? `holding point RWY ${c.to.runway}` : c.to?.kind === 'hold' ? `holding point ${c.to.name}` : c.to?.ref ? `apron ${c.to.ref}` : c.to ? 'the apron' : null);
  return [...c.via, ...(to ? [to] : [])].join(' → ');
}

/** Type in the taxi clearance (or tap the taxiways in order): its route is found on the field's map and shown before it's used. */
const TaxiClearance: React.FC<Props> = ({ code, layout, from, current, suggested, onShow, onClear, windCheck, trackDeg = null }) => {
  const [text, setText] = React.useState(current ?? '');
  const names = React.useMemo(() => fieldNames(layout), [layout]);
  // No taxiways at all on the map (a grass strip): said so, rather than that they don't join up.
  const noTaxiways = !layout.features.some(f => f.kind === 'taxiway');
  const clearance = React.useMemo(() => parseClearance(text ? text : '', layout), [text, layout]);
  // Nothing typed: the way to where it's likely to go (the takeoff runway, or the apron after landing), suggested.
  const withTo = React.useMemo(() => (clearance.to ? clearance : parseClearance(`${text} ${suggested}`, layout)), [clearance, text, suggested, layout]);
  const options = React.useMemo(() => ({ trackDeg }), [trackDeg]);
  // The way there along the taxiways given and on along others where they don't get there: the shortest,
  // as a clearance names it. With none given, it's the route.
  const suggestion = React.useMemo(() => (withTo.to ? suggestClearance(layout, from, withTo, options) : null), [layout, from, withTo, options]);
  const given = React.useMemo(() => (withTo.via.length || withTo.to ? taxiRoute(layout, from, withTo, options) : null), [layout, from, withTo, options]);
  const bySuggestion = withTo.via.length === 0 && !!suggestion;
  const route = bySuggestion ? suggestion.route : given;
  const suggestMore = !!suggestion && suggestion.added.length > 0;
  const near = React.useMemo(() => new Map(taxiwaysByDistance(layout, from).slice(0, NEAR_COUNT).filter(t => t.m <= NEAR_M).map(t => [t.name, t.m])),
    [layout, from]);
  /** A taxiway tapped: out of the clearance if it's in it, else in where it fits in the order. */
  const tapTaxiway = (t: string) => {
    const via = clearance.via.includes(t) ? clearance.via.filter(x => x !== t) : placeTaxiway(layout, from, withTo, t, options);
    setText(clearanceWords(via, clearance.to));
  };
  /** A destination tapped: in place of the one there was. */
  const tapDestination = (words: string) => setText(clearanceWords(clearance.via, parseClearance(words, layout).to));
  const useSuggestion = () => suggestion && setText(clearanceWords(suggestion.via, clearance.to ?? withTo.to));
  const chip = 'rounded-md bg-slate-800 px-2.5 py-1.5 text-sm font-semibold tabular-nums hover:bg-slate-700';
  const chipIn = 'rounded-md bg-fuchsia-700 px-2.5 py-1.5 text-sm font-semibold tabular-nums text-white hover:bg-fuchsia-600';
  const chipSuggested = 'rounded-md bg-slate-800 px-2.5 py-1.5 text-sm font-semibold tabular-nums ring-2 ring-inset ring-fuchsia-500 hover:bg-slate-700';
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
        <p className="mb-1 text-xs text-slate-400">Taxiways: tap to add (in where it fits), tap again to take out</p>
        <div className="flex flex-wrap gap-1.5">
          {names.taxiways.map(t => {
            const order = clearance.via.indexOf(t);
            const sug = order < 0 && !!suggestion?.added.includes(t);
            const m = near.get(t);
            return (
              <button key={t} type="button" className={order >= 0 ? chipIn : sug ? chipSuggested : chip} onClick={() => tapTaxiway(t)}
                aria-pressed={order >= 0} data-testid={`taxiway-${t}`}
                aria-label={`${t}${order >= 0 ? `, number ${order + 1} in the clearance` : sug ? ', suggested' : ''}${m != null ? `, ${Math.round(m)} m away` : ''}`}>
                {order >= 0 && <span className="mr-1 text-xs font-normal opacity-80">{order + 1}.</span>}
                {t}
                {m != null && <span className="ml-1 text-xs font-normal text-slate-300">{m < 10 ? 'here' : `${Math.round(m / 10) * 10} m`}</span>}
              </button>
            );
          })}
          {names.taxiways.length === 0 && <span className="text-xs text-slate-400">None named on the map here.</span>}
        </div>
      </div>
      <div>
        <p className="mb-1 text-xs text-slate-400">Where to</p>
        <div className="flex flex-wrap gap-1.5">
          {runwayEnds.map(r => <button key={r} type="button" className={chip} onClick={() => tapDestination(`HP ${r}`)}>HP {r}</button>)}
          {names.holds.map(h => <button key={h} type="button" className={chip} onClick={() => tapDestination(`HP ${h}`)}>HP {h}</button>)}
          {aprons.map(a => (
            <button key={a.ref} type="button" className={chip} onClick={() => tapDestination(`APRON ${a.ref}`)}>
              Apron {a.ref}{a.label && <span className="ml-1 font-normal text-slate-300">· {a.label}</span>}
            </button>
          ))}
          {aprons.length === 0 && <button type="button" className={chip} onClick={() => tapDestination('APRON')}>Apron</button>}
        </div>
      </div>

      {(withTo.via.length > 0 || withTo.to) && (
        <div className={`rounded-md px-3 py-2 ${route ? 'bg-fuchsia-950' : 'bg-amber-900/60'}`} data-testid="taxi-preview">
          <p className="font-semibold">{clearanceText(bySuggestion ? { ...withTo, via: suggestion.via } : withTo, route)}{route ? (route.lengthM < HERE_M ? ' · you are there' : ` · ${m(route.lengthM)}`) : ''}</p>
          {bySuggestion && suggestion.via.length > 0 && (
            <p className="text-xs text-slate-300" data-testid="taxi-suggested">
              {text.trim() ? 'No taxiways given' : 'Suggested'}: the shortest way from here, via {suggestion.via.join(' ')}. Check it against your clearance.
            </p>
          )}
          {!bySuggestion && suggestMore && suggestion && (
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs" data-testid="taxi-suggested">
              <span className="text-slate-200">
                {given && reaches(layout, given, withTo.to) ? 'Getting onto it' : `${withTo.via.join(' ')} alone ${given ? 'doesn\'t get' : 'doesn\'t join up'} there`}:
                {' '}<strong>{suggestion.via.join(' → ')}</strong>
              </span>
              <button type="button" className="rounded bg-fuchsia-800 px-2 py-0.5 font-semibold text-white hover:bg-fuchsia-700" onClick={useSuggestion}>
                Add {suggestion.added.join(' ')}
              </button>
            </div>
          )}
          {!clearance.to && text.trim() && <p className="text-xs text-slate-300">No destination given: to {suggested.replace(/^HP /, 'holding point ').toLowerCase()}.</p>}
          {!route && !suggestMore && (noTaxiways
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
          onClick={() => route && onShow(bySuggestion ? clearanceWords(suggestion.via, withTo.to) : text.trim() || suggested, route)}>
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

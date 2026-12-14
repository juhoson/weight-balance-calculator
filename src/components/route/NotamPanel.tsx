import React from 'react';
import { FileWarning, TriangleAlert } from 'lucide-react';
import Curtain from '../ui/Curtain';
import { inSwedishFir, notamsForRoute, notamTimes } from '../../lib/notams';
import type { Notam, NotamBulletin, RouteWeather } from '../../types/route';
import About from '../ui/About';

const Item: React.FC<{ n: Notam }> = ({ n }) => (
  <li className="border-t border-border pt-1.5 first:border-0 first:pt-0">
    <p className="text-xs">{n.text}</p>
    <p className="text-[11px] tabular-nums text-muted-foreground">{notamTimes(n)} · {n.id}</p>
  </li>
);

/**
 * The NOTAMs that concern the flight (LFV's Swedish VFR bulletin): the route's aerodromes', the
 * en-route ones near it, and temporary restricted, danger or prohibited areas, which are shown
 * outside the curtain (they are also in the airspace check and navigation mode).
 */
const NotamPanel: React.FC<{ bulletin: NotamBulletin | null; abroad?: NotamBulletin | null; trip: RouteWeather; from: number; to: number }> = ({ bulletin, abroad = null, trip, from, to }) => {
  const points = [trip.departure, ...(trip.waypoints ?? []), trip.arrival];
  const codes = points.filter(p => p.type !== 'point').map(p => p.code);
  const swedish = bulletin ? notamsForRoute(bulletin, codes, points, from, to) : { aerodromes: [], enRoute: [], areas: [] };
  const other = abroad ? notamsForRoute(abroad, codes, points, from, to, true) : { aerodromes: [], enRoute: [], areas: [] };
  const seen = new Set<string>();
  const once = (n: Notam) => (seen.has(n.id) ? false : (seen.add(n.id), true));
  const r = {
    aerodromes: codes.filter((c, i) => codes.indexOf(c) === i).map(code => {
      const list = [...swedish.aerodromes, ...other.aerodromes].filter(a => a.code === code);
      return { code, name: list.find(a => a.name)?.name ?? null, notams: list.flatMap(a => a.notams).filter(once) };
    }).filter(a => a.notams.length > 0),
    enRoute: [...swedish.enRoute, ...other.enRoute].filter(once),
    areas: swedish.areas,
  };
  const count = r.aerodromes.reduce((sum, a) => sum + a.notams.length, 0) + r.enRoute.length + r.areas.length;
  const issued = bulletin?.issuedAt ? new Date(bulletin.issuedAt) : null;
  const inSweden = inSwedishFir(points);
  // Sweden's bulletin for a route through Sweden; autorouter's elsewhere, when the server has it.
  if (count === 0 && !inSweden && !abroad) return null;
  const summary = [
    ...r.aerodromes.map(a => `${a.code} ${a.notams.length}`),
    r.enRoute.length ? `en route ${r.enRoute.length}` : null,
  ].filter(Boolean).join(' · ') || 'none for the route\'s aerodromes';

  return (
    <section aria-label="NOTAMs" className="min-w-0 space-y-2 rounded-lg border border-border p-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><FileWarning className="h-4 w-4"/> NOTAMs</h3>
      {r.areas.length > 0 && (
        <div role="alert" className="space-y-1 rounded-md border border-red-400 bg-red-50 p-2 text-sm text-red-900 dark:bg-red-950/40 dark:text-red-200">
          {r.areas.map(n => (
            <p key={n.id} className="flex gap-1.5">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0"/>
              <span>
                <strong>{n.area?.type === 'D' ? 'Temporary danger area' : n.area?.type === 'P' ? 'Temporary prohibited area' : 'Temporary restricted area'} {n.area?.name}</strong>
                {' '}{n.area?.lower.label}–{n.area?.upper.label}, {notamTimes(n)} ({n.id}). In the airspace check and navigation mode.
              </span>
            </p>
          ))}
        </div>
      )}
      {count - r.areas.length > 0 ? (
        <Curtain id="route.notams" title={`For the flight (${count - r.areas.length})`} summary={summary}>
          {r.aerodromes.map(a => (
            <div key={a.code}>
              <p className="text-xs font-semibold">{a.code}{a.name ? ` · ${a.name}` : ''}</p>
              <ul className="mt-1 space-y-1.5">{a.notams.map(n => <Item key={n.id} n={n}/>)}</ul>
            </div>
          ))}
          {r.enRoute.length > 0 && (
            <div>
              <p className="text-xs font-semibold">En route and warnings</p>
              <ul className="mt-1 space-y-1.5">{r.enRoute.map(n => <Item key={n.id} n={n}/>)}</ul>
            </div>
          )}
        </Curtain>
      ) : r.areas.length === 0 && <p className="text-sm text-muted-foreground">None for the route&apos;s aerodromes or along it in the bulletin.</p>}
      <About id="route.notams">
        {bulletin && inSweden && <p>
          From LFV&apos;s VFR bulletin for the Swedish FIR (ESAA FIR VFR 24hr){issued ? `, made ${issued.toISOString().slice(11, 16)}Z ${issued.getUTCDate()} ${issued.toLocaleString('en-GB', { month: 'short', timeZone: 'UTC' })}` : ''}:
          {' '}NOTAMs in force during the flight.{abroad ? '' : ' Aerodromes outside Sweden aren\'t in it.'}
        </p>}
        {abroad?.source.includes('FAA') && <p>
          Outside Sweden: the airports&apos; NOTAMs and those near the route, retrieved through the FAA&apos;s NOTAM Management
          Service and shown as received, not as official FAA information. Outside the US the FAA isn&apos;t the authoritative
          source, and some NOTAMs (the UK&apos;s N series, for one) aren&apos;t in it.
        </p>}
        {abroad?.source.includes('autorouter') && <p>
          {abroad.source.includes('FAA') ? 'European airports also' : 'Outside Sweden'}: the airports&apos; NOTAMs and their FIRs&apos;,
          from Eurocontrol EAD through autorouter.aero. NOTAMs not exchanged internationally can be missing.
        </p>}
        <p>Get the official briefing before flight.</p>
      </About>
    </section>
  );
};

export default NotamPanel;

import React from 'react';
import { fetchUsageStats } from '../../api/backend';
import type { UsageCount, UsageEvent, UsagePlatform, UsageStats } from '../../types/admin';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card';

const EVENTS: Array<{ key: UsageEvent; name: string; what: string }> = [
  { key: 'planner', name: 'Planner opened', what: 'The planner or the app opened' },
  { key: 'calculation', name: 'Weight and balance', what: 'An aircraft chosen or the load changed' },
  { key: 'navigation', name: 'Navigation flights', what: 'Started with GPS, the demo left out' },
];
const PLATFORMS: Array<{ key: UsagePlatform; name: string }> = [
  { key: 'web', name: 'Web' }, { key: 'ios', name: 'iOS' }, { key: 'android', name: 'Android' },
];
const PERIOD_NAMES: Record<number, string> = { 1: 'Today', 7: 'Last 7 days', 30: 'Last 30 days' };
const ZERO: UsageCount = { people: 0, uses: 0, signedIn: 0 };
const n = (v: number) => v.toLocaleString('en');

const dayLabel = (iso: string) => new Date(`${iso}T00:00:00Z`)
  .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthLabel = (ym: string) => new Date(`${ym}-01T00:00:00Z`)
  .toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** People a day for one event: bars from the baseline, the value on hover and in each bar's title. */
const DailyBars: React.FC<{ days: UsageStats['days']; event: UsageEvent }> = ({ days, event }) => {
  const [hover, setHover] = React.useState<number | null>(null);
  // Drawn at its real width, so the text stays its size on a phone and a wide screen alike.
  const box = React.useRef<HTMLDivElement>(null);
  const [W, setW] = React.useState(720);
  React.useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(([entry]) => { if (entry.contentRect.width > 0) setW(Math.round(entry.contentRect.width)); });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const H = 200, top = 12, bottom = 22, left = 32, right = 4;
  const values = days.map(d => d.events[event] ?? ZERO);
  const max = Math.max(1, ...values.map(v => v.people));
  // A round top for the axis: 1, 2, 5 × 10^k.
  const step = [1, 2, 5].map(m => m * 10 ** Math.floor(Math.log10(max))).find(s => s * 4 >= max) ?? 10 ** Math.ceil(Math.log10(max));
  const axisMax = Math.ceil(max / step) * step;
  const plotW = W - left - right, plotH = H - top - bottom;
  const slot = plotW / days.length, barW = Math.max(1, slot - 2);
  const y = (v: number) => top + plotH - (v / axisMax) * plotH;
  const ticks = Array.from({ length: Math.round(axisMax / step) + 1 }, (_, i) => i * step);
  const labelEvery = Math.ceil(days.length / Math.max(2, Math.floor(plotW / 70)));
  const shown = hover != null ? { d: days[hover], v: values[hover] } : null;
  return (
    <div className="relative" ref={box}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full" role="img"
        aria-label={`People a day, ${EVENTS.find(e => e.key === event)?.name}, last ${days.length} days`}
        onPointerLeave={() => setHover(null)}>
        {ticks.map(t => (
          <g key={t}>
            <line x1={left} x2={W - right} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1}/>
            <text x={left - 6} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">{n(t)}</text>
          </g>
        ))}
        {values.map((v, i) => {
          const x = left + i * slot + 1, h = Math.max(0, y(0) - y(v.people));
          return (
            <g key={days[i].day}>
              {/* The hit area: the whole column, wider than the bar. */}
              <rect x={left + i * slot} y={top} width={slot} height={plotH} fill="transparent"
                onPointerEnter={() => setHover(i)} data-testid="usage-day">
                <title>{`${dayLabel(days[i].day)}: ${n(v.people)} people, ${n(v.uses)} uses`}</title>
              </rect>
              {h > 0 && (
                <path pointerEvents="none" className={hover === i ? 'fill-primary' : 'fill-primary/75'}
                  d={`M${x},${y(0)}V${y(0) - h + Math.min(4, h, barW / 2)}q0,-${Math.min(4, h, barW / 2)} ${Math.min(4, barW / 2)},-${Math.min(4, h, barW / 2)}`
                    + `H${x + barW - Math.min(4, barW / 2)}q${Math.min(4, barW / 2)},0 ${Math.min(4, barW / 2)},${Math.min(4, h, barW / 2)}V${y(0)}Z`}/>
              )}
              {i % labelEvery === 0 && (
                <text x={x + barW / 2} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-[10px]">{dayLabel(days[i].day)}</text>
              )}
            </g>
          );
        })}
      </svg>
      {shown && (
        <div className="pointer-events-none absolute top-0 rounded-md border bg-popover px-2 py-1 text-xs shadow-sm"
          style={{ left: `${Math.min(80, ((hover as number) / days.length) * 100)}%` }}>
          <div className="font-medium">{dayLabel(shown.d.day)}</div>
          <div className="tabular-nums">{n(shown.v.people)} people · {n(shown.v.uses)} uses · {n(shown.v.signedIn)} signed in</div>
        </div>
      )}
    </div>
  );
};

/** The months from the first with anything counted (the ones before counting began are left out). */
const monthsCounted = (months: UsageStats['months']) => {
  const first = months.findIndex(m => Object.keys(m.events).length > 0);
  return first < 0 ? 1 : months.length - first;
};

/** Site admins: how much the planner and navigation are used, today, over 7 and 30 days, a day at a time and by month. */
const UsageStatsView: React.FC = () => {
  const [stats, setStats] = React.useState<UsageStats | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [event, setEvent] = React.useState<UsageEvent>('planner');
  const [range, setRange] = React.useState<30 | 90>(30);
  React.useEffect(() => {
    let live = true;
    fetchUsageStats().then(s => { if (live) setStats(s); }, e => { if (live) setError(e instanceof Error ? e.message : 'Could not load the statistics.'); });
    return () => { live = false; };
  }, []);
  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (!stats) return <p className="text-sm text-muted-foreground">Loading statistics…</p>;
  const tabClass = (on: boolean) => 'rounded-md px-3 py-1.5 text-sm font-medium transition-colors '
    + (on ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground');

  return (
    <div className="space-y-4">
      {stats.navigatingNow != null && (
        // For picking a quiet moment to deploy the server (a restart is a 15 s gap for whoever is flying).
        <p className={`rounded-md px-3 py-2 text-sm font-medium ${stats.navigatingNow > 0 ? 'bg-amber-100 text-amber-900 dark:bg-amber-950/50 dark:text-amber-100' : 'bg-muted'}`}
          data-testid="navigating-now">
          {stats.navigatingNow === 0 ? 'Nobody flying with the navigation now (last 10 minutes): a quiet moment to deploy the server.'
            : `${stats.navigatingNow} flying with the navigation now (last 10 minutes).`}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-3">
        {stats.periods.map(p => (
          <Card key={p.days} data-testid={`usage-period-${p.days}`}>
            <CardHeader className="pb-2"><CardTitle className="text-base">{PERIOD_NAMES[p.days] ?? `Last ${p.days} days`}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {EVENTS.map(e => {
                const c = p.events[e.key] ?? ZERO;
                const split = PLATFORMS.map(pl => ({ ...pl, c: p.platforms[e.key]?.[pl.key] })).filter(pl => pl.c && pl.c.people > 0);
                return (
                  <div key={e.key}>
                    <div className="text-xs text-muted-foreground">{e.name}</div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-2xl font-semibold tabular-nums">{n(c.people)}</span>
                      <span className="text-sm text-muted-foreground tabular-nums">people · {n(c.uses)} {e.key === 'navigation' ? 'flights' : 'uses'}</span>
                    </div>
                    {split.length > 0 && (
                      <div className="text-xs text-muted-foreground tabular-nums">
                        {split.map(pl => `${pl.name} ${n(pl.c?.people ?? 0)}`).join(' · ')}
                        {c.signedIn > 0 && ` · ${n(c.signedIn)} signed in`}
                      </div>
                    )}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">People a day</CardTitle>
            <div className="flex flex-wrap gap-2">
              <div role="tablist" aria-label="What" className="inline-flex gap-1 rounded-lg bg-muted p-1">
                {EVENTS.map(e => (
                  <button key={e.key} type="button" role="tab" aria-selected={event === e.key} className={tabClass(event === e.key)}
                    onClick={() => setEvent(e.key)}>{e.name}</button>
                ))}
              </div>
              <div role="tablist" aria-label="Days" className="inline-flex gap-1 rounded-lg bg-muted p-1">
                {([30, 90] as const).map(r => (
                  <button key={r} type="button" role="tab" aria-selected={range === r} className={tabClass(range === r)}
                    onClick={() => setRange(r)}>{r} days</button>
                ))}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <DailyBars days={stats.days.slice(-range)} event={event}/>
          <p className="mt-1 text-xs text-muted-foreground">{EVENTS.find(e => e.key === event)?.what}. UTC days.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">By month</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1 pr-4 font-medium">Month</th>
                {EVENTS.map(e => <th key={e.key} className="py-1 pr-4 text-right font-medium">{e.name}<br/>people / {e.key === 'navigation' ? 'flights' : 'uses'}</th>)}
              </tr>
            </thead>
            <tbody>
              {[...stats.months].reverse().slice(0, monthsCounted(stats.months)).map(m => (
                <tr key={m.month} className="border-t">
                  <td className="py-1 pr-4">{monthLabel(m.month)}</td>
                  {EVENTS.map(e => {
                    const c = m.events[e.key] ?? ZERO;
                    return <td key={e.key} className="py-1 pr-4 text-right">{n(c.people)} / {n(c.uses)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card data-testid="usage-sources">
        <CardHeader className="pb-2"><CardTitle className="text-base">QR codes and links</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          {(stats.sources ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No visits to flightplanningtool.com/app in the last 30 days.</p>
          ) : (
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-1 pr-4 font-medium">Source</th>
                  {[1, 7, 30].map(d => <th key={d} className="py-1 pr-4 text-right font-medium">{PERIOD_NAMES[d]}<br/>people / visits</th>)}
                  <th className="py-1 pr-4 text-right font-medium">30 days by platform<br/>people</th>
                </tr>
              </thead>
              <tbody>
                {[...(stats.sources ?? [])].sort((a, b) => (b.periods['30']?.people ?? 0) - (a.periods['30']?.people ?? 0)).map(src => (
                  <tr key={src.source} className="border-t">
                    <td className="py-1 pr-4">{src.source === 'untagged' ? <span className="text-muted-foreground">untagged</span> : src.source}</td>
                    {[1, 7, 30].map(d => {
                      const c = src.periods[String(d)] ?? ZERO;
                      return <td key={d} className="py-1 pr-4 text-right">{n(c.people)} / {n(c.uses)}</td>;
                    })}
                    <td className="py-1 pr-4 text-right text-xs text-muted-foreground">
                      {PLATFORMS.map(pl => ({ ...pl, c: src.platforms[pl.key] })).filter(pl => pl.c && pl.c.people > 0)
                        .map(pl => `${pl.name} ${n(pl.c?.people ?? 0)}`).join(' · ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-1 text-xs text-muted-foreground">
            Scans of flightplanningtool.com/app, which goes on to the App Store, Google Play or the homepage. Tag a link
            with ?src=name (letters, digits, dashes) to tell them apart: flightplanningtool.com/app?src=hff. Untagged: the
            QR codes and links without one, among them the posters printed before tagging.
          </p>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Counted on our own server, apps included. Signed-in people are counted once over any period;
        someone not signed in counts once a day (a key that changes every day, from which nothing about
        them can be recovered), so over 7 or 30 days they count again on each day they came.
      </p>
    </div>
  );
};

export default UsageStatsView;

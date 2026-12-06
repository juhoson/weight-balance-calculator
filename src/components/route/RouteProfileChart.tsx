import React from 'react';
import { X } from 'lucide-react';
import type { LegPlan, ProfilePlan, SegmentPlan } from '../../lib/enroute';
import { adviceFor, type AirspaceCheck } from '../../lib/airspace';
import { contactFrequencies, frequencyText } from '../../lib/frequencies';
import { SEVERITY_STYLE } from './AirspacePanel';
import { type AvoidHandler, canAvoid, holdFor } from '../../lib/avoidAirspace';
import AvoidAirspace from './AvoidAirspace';
import { isCruisingLevel } from '../../lib/suggestAltitude';
import { vfrLevel } from '../../lib/avoidAirspace';
import type { CloudLayer } from '../../lib/metarTaf';
import { type HeightPoint, lowestHeight, lowStretches } from '../../lib/heightAboveGround';
import type { TerrainPoint } from '../../lib/terrainProfile';
import { OBSTACLE_MARGIN_FT, obstacleText, type RouteObstacle } from '../../lib/obstacles';

interface RouteProfileChartProps {
  legs: LegPlan[];
  altitudeFt: number;
  /** Climb and descent; without it the cruise altitude is drawn all the way. */
  profile?: ProfilePlan | null;
  /** Airspace under the route, drawn as boxes from floor to ceiling. */
  airspaces?: AirspaceCheck[];
  /** Offers going under or over a tapped airspace. */
  avoid?: AvoidHandler;
  /** Makes each leg's altitude a handle to drag (or step with the arrow keys). */
  onLegAltitude?: (leg: number, ft: number) => void;
  /** The cloud the METARs along the route report, drawn where each station is (the model often misses low stratus). */
  reported?: ReportedCloud[];
  /** The arrival field's elevation: the path goes on from circuit height down to it. */
  arrivalFt?: number | null;
  /** The obstacles near the route, drawn where they are abeam it (red: too little clearance). */
  obstacles?: RouteObstacle[];
  /** The ground along the route (elevation model, every ~½ NM); without it, the forecast model's average per segment. */
  terrainProfile?: TerrainPoint[] | null;
  /** The height above ground along the path: the lowest is marked, and the path coloured where it's low. */
  heights?: HeightPoint[];
  /** Where the aircraft is (navigation mode): NM along the route and its altitude. */
  aircraft?: { nm: number; ft: number | null } | null;
  /** A strip without the legend or anything to tap, this tall (navigation mode). */
  compact?: { height: number };
}

/** A METAR's cloud at its place along the route. */
export interface ReportedCloud {
  /** Along the route, NM; to nmTo where the same station reports for several points (a field without its own). */
  nm: number;
  nmTo?: number;
  station: string;
  /** The station's elevation (cloud bases are above it), ft. */
  elevationFt: number;
  clouds: CloudLayer[];
}

/** How dark a reported layer is drawn, and how thick (ft; a METAR gives only the base). */
const REPORTED_STYLE: Record<CloudLayer['cover'], { opacity: number; depthFt: number }> = {
  FEW: { opacity: 0.25, depthFt: 300 }, SCT: { opacity: 0.45, depthFt: 500 }, BKN: { opacity: 0.65, depthFt: 800 },
  OVC: { opacity: 0.85, depthFt: 1000 }, VV: { opacity: 0.9, depthFt: 600 },
};

/** The highest altitude a leg can be dragged to. */
const LEG_MAX_FT = 18000;
const LEG_MIN_FT = 500;

const FULL_HEIGHT = 240;
const M = { top: 30, right: 10, bottom: 34, left: 40 };
const pad3 = (n: number) => String(Math.round(n) % 360).padStart(3, '0');
const utc = (d: Date) => `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}Z`;
const kft = (ft: number) => (ft === 0 ? '0' : `${ft / 1000}k`);

/**
 * A cloud's outline: a flat-ish base and a top of round puffs (about `puff` px across), so a band
 * reads as cloud and not as a box. The puffs are placed from a fixed grid, so neighbouring bands line up.
 */
export function cloudPath(x0: number, x1: number, yTop: number, yBase: number, puff = 14): string {
  const h = yBase - yTop;
  if (h <= 0 || x1 <= x0) return '';
  const r = Math.max(2, Math.min(puff / 2, h / 2));
  const n = Math.max(1, Math.round((x1 - x0) / (2 * r)));
  const w = (x1 - x0) / n;
  // Puffs rise a little higher in the middle of each one, alternating, to look less regular.
  let d = `M${x0.toFixed(1)},${yBase.toFixed(1)}L${x0.toFixed(1)},${(yTop + r).toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const lift = (Math.floor(x0 / w) + i) % 2 ? r * 0.35 : 0;
    const ex = x0 + (i + 1) * w;
    d += `Q${(ex - w / 2).toFixed(1)},${(yTop - r * 0.6 - lift).toFixed(1)} ${ex.toFixed(1)},${(yTop + r).toFixed(1)}`;
  }
  return `${d}L${x1.toFixed(1)},${yBase.toFixed(1)}Z`;
}

/** Width of an element, following resizes. */
function useWidth<T extends HTMLElement>(fallback: number): [React.RefObject<T | null>, number] {
  const ref = React.useRef<T>(null);
  const [width, setWidth] = React.useState(fallback);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.clientWidth > 0) setWidth(el.clientWidth);
    const observer = new ResizeObserver(entries => {
      const w = entries[0]?.contentRect.width;
      if (w) setWidth(w);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

/** What's open: a segment's weather, or the airspace boxes under a tap. */
type Active = { kind: 'segment'; i: number; hover?: boolean } | { kind: 'airspace'; ids: number[]; x: number; below: boolean };

/**
 * The route from the side: cloud by height along the way, the cruise altitude, the freezing level
 * and the (averaged) terrain, with the wind at the cruise altitude along the top. Tap a
 * segment, or hover the wind strip along the top, for its weather; tap an airspace box for its
 * limits and frequency. The nav log below has the same numbers as a table.
 */
type Rect = { x0: number; x1: number; y0: number; y1: number };
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

const RouteProfileChart: React.FC<RouteProfileChartProps> = ({ legs, altitudeFt, profile, airspaces = [], avoid, onLegAltitude, reported = [], arrivalFt = null, obstacles = [], terrainProfile = null, heights = [], aircraft = null, compact }) => {
  const HEIGHT = compact?.height ?? FULL_HEIGHT;
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const [ref, width] = useWidth<HTMLDivElement>(600);
  const [active, setActive] = React.useState<Active | null>(null);
  const [dragging, setDragging] = React.useState<{ leg: number; ft: number } | null>(null);
  React.useEffect(() => {
    if (active === null) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setActive(null); };
    const onDown = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setActive(null); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [active, ref]);
  const segments = legs.flatMap(l => l.segments);
  if (segments.length === 0) return null;

  const totalNm = segments.reduce((sum, s) => Math.max(sum, s.segment.startNm + s.segment.distanceNm), 0);
  const highest = Math.max(profile ? profile.topFt : altitudeFt, dragging?.ft ?? 0, aircraft?.ft ?? 0);
  const topFt = Math.min(20000, Math.max(6000, Math.ceil((highest + 3000) / 2000) * 2000));
  const plotW = Math.max(100, width - M.left - M.right);
  const plotH = HEIGHT - M.top - M.bottom;
  const x = (nm: number) => M.left + (nm / totalNm) * plotW;
  const y = (ft: number) => M.top + plotH - (Math.min(Math.max(ft, 0), topFt) / topFt) * plotH;
  const yTicks = Array.from({ length: topFt / 2000 + 1 }, (_, i) => i * 2000);

  // Wind arrows: as many as fit, at least ~36 px apart.
  const step = Math.max(1, Math.ceil(36 / (plotW / segments.length)));
  const freezing = segments.map(s => (s.freezingLevelFt === null ? null : {
    x: x(s.segment.startNm + s.segment.distanceNm / 2), y: y(s.freezingLevelFt),
  }));
  const freezingPath = freezing.reduce((d, p, i) => {
    if (!p) return d;
    return `${d}${i > 0 && freezing[i - 1] ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }, '');
  const terrain = segments.map(s => s.segment.groundFt ?? 0);
  // The real ground, stretched to the chart's length (the two measure the route a little differently).
  const groundEnd = terrainProfile && terrainProfile.length > 1 ? terrainProfile[terrainProfile.length - 1].nm : 0;
  const groundLine = terrainProfile && groundEnd > 0
    ? terrainProfile.map(t => `L${x((t.nm / groundEnd) * totalNm).toFixed(1)},${y(t.ft).toFixed(1)}`).join('') : null;
  const lowest = lowestHeight(heights, totalNm);
  const low = lowStretches(heights, totalNm);
  const boundaries = legs.map(l => l.segments[0]?.segment.startNm).filter((nm): nm is number => nm !== undefined);
  const codes = [...legs.map(l => l.leg.from), legs[legs.length - 1].leg.to];
  // Each leg's altitude (its middle), and whether it's a VFR cruising level for the leg's courses.
  const legLevels = legs.map((l, i) => {
    const segs = l.segments;
    if (segs.length === 0) return null;
    const mid = segs[Math.floor(segs.length / 2)];
    const ft = dragging?.leg === i ? dragging.ft : mid.altitudeFt;
    const level = segs.every(sg => isCruisingLevel(ft, sg.segment.groundFt, sg.magneticCourse));
    return {
      i, ft, level, mc: mid.magneticCourse, name: `${l.leg.from} → ${l.leg.to}`,
      x0: x(segs[0].segment.startNm), x1: x(segs[segs.length - 1].segment.startNm + segs[segs.length - 1].segment.distanceNm),
    };
  });
  const legMaxFt = Math.min(LEG_MAX_FT, topFt);
  const clampFt = (ft: number) => Math.min(legMaxFt, Math.max(LEG_MIN_FT, Math.round(ft / 500) * 500));
  const ftFromPointer = (e: React.PointerEvent<SVGElement>) => {
    const box = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
    if (!box || !Number.isFinite(e.clientY)) return null;
    return clampFt(((M.top + plotH - (e.clientY - box.top)) / plotH) * topFt);
  };
  const shown = active?.kind === 'segment' ? segments[active.i] : null;
  const activeSegment = active?.kind === 'segment' ? active.i : null;
  // Boxes that reach into the chart, widest first so narrow ones stay on top. Gliding sectors and
  // other information-only areas are left to the list: in grey they'd read as cloud.
  // Labels that say more than an airspace's name: reported cloud, the lowest height and obstacle tops.
  // Placed first; a name that would print over one of them is left out (the box still shows, and a tap names it).
  const TEXT_W = 5.5; // px per character at 9-10 px
  const taken: Rect[] = [];
  const cloudMarks = reported.flatMap((r, i) => {
    const half = Math.min(5, Math.max(1.5, totalNm * 0.12));
    const x0 = x(Math.max(0, r.nm - half)), x1 = x(Math.min(totalNm, (r.nmTo ?? r.nm) + half));
    return r.clouds.flatMap((c, j) => {
      if (c.baseFt == null) return [];
      const base = r.elevationFt + c.baseFt;
      if (base >= topFt) return [];
      const style = REPORTED_STYLE[c.cover];
      const label = `${c.cover}${String(Math.round(c.baseFt / 100)).padStart(3, '0')}${c.type ?? ''} ${r.station}`;
      const yTop = y(base + style.depthFt), yBase = y(base);
      const labelled = x1 - x0 > 40;
      if (labelled) taken.push({ x0: x0 + 3, x1: x0 + 3 + label.length * TEXT_W, y0: yTop - 15, y1: yTop - 4 });
      return [{ key: `r${i}-${j}`, x0, x1, yTop, yBase, style, label: labelled ? label : null }];
    });
  });
  const lowestLabel = lowest ? {
    x: Math.min(Math.max(x(lowest.nm), M.left + 34), M.left + plotW - 34),
    y: Math.min(y(lowest.pathFt) + 22, M.top + plotH - 4),
    text: `${(Math.floor(lowest.aglFt / 50) * 50).toLocaleString('en')} ft AGL`,
  } : null;
  if (lowestLabel) {
    const w = lowestLabel.text.length * TEXT_W;
    taken.push({ x0: lowestLabel.x - w / 2, x1: lowestLabel.x + w / 2, y0: lowestLabel.y - 10, y1: lowestLabel.y + 2 });
  }
  // Obstacle tops: only on the worst of a cluster (they're least clearance first), one per ~28 px, clear of the labels above.
  const obstacleMarks = (() => {
    const labelled: number[] = [];
    return obstacles.filter(o => o.alongNm >= 0 && o.alongNm <= totalNm && o.topFt - o.heightFt < topFt).map(o => {
      const ox = x(o.alongNm), warn = o.clearanceFt < OBSTACLE_MARGIN_FT, yTop = y(o.topFt);
      const text = Math.round(o.topFt).toLocaleString('en');
      const rect = { x0: ox - (text.length * TEXT_W) / 2, x1: ox + (text.length * TEXT_W) / 2, y0: yTop - 13, y1: yTop - 2 };
      const label = warn && !labelled.some(lx => Math.abs(lx - ox) < 28) && !taken.some(r => overlaps(r, rect));
      if (label) { labelled.push(ox); taken.push(rect); }
      return { o, ox, warn, yTop, yFoot: y(o.topFt - o.heightFt), label: label ? text : null };
    });
  })();
  const placedLabels: Rect[] = [...taken];
  const shownAirspaces = airspaces
    .filter(c => c.floorFt < topFt && c.ceilingFt > 0 && adviceFor(c.airspace).severity !== 'info')
    .sort((a, b) => (b.toNm - b.fromNm) - (a.toNm - a.fromNm));
  const boxes = shownAirspaces.map(c => {
    const x0 = x(c.fromNm);
    return { c, x0, x1: Math.max(x(c.toNm), x0 + 2), top: y(Math.min(c.ceilingFt, topFt)), bottom: y(Math.max(0, c.floorFt)) };
  });
  const openAirspace = active?.kind === 'airspace' ? active.ids : [];
  /** A tap on a box lists every box under the finger, narrowest first; without a position, just that one. */
  const tapAirspace = (e: React.PointerEvent<SVGRectElement>, idx: number) => {
    e.stopPropagation();
    const svg = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
    const px = svg && svg.width > 0 ? e.clientX - svg.left : null, py = svg && svg.width > 0 ? e.clientY - svg.top : null;
    const ids = px === null || py === null ? [idx]
      : boxes.map((b, i) => ({ b, i })).filter(({ b }) => px >= b.x0 && px <= b.x1 && py >= b.top - 1 && py <= b.bottom + 1).map(({ i }) => i).reverse();
    const list = ids.length ? ids : [idx];
    const same = active?.kind === 'airspace' && active.ids.join() === list.join();
    const b = boxes[list[0]];
    setActive(same ? null : { kind: 'airspace', ids: list, x: px ?? (b.x0 + b.x1) / 2, below: (b.top + b.bottom) / 2 < M.top + plotH / 2 });
  };

  return (
    <figure className="min-w-0 space-y-2">
      {!compact && <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-4 bg-primary"/>
          {profile
            ? profile.path.length > 4 ? `Flight path, cruise ${altitudeFt.toLocaleString('en')} ft with altitude changes`
              : profile.reachesCruise ? `Flight path, cruise ${altitudeFt.toLocaleString('en')} ft` : `Flight path, highest ≈ ${(Math.round(profile.topFt / 100) * 100).toLocaleString('en')} ft`
            : `Cruise ${altitudeFt.toLocaleString('en')} ft`}</span>
        <span className="flex items-center gap-1"><span className="inline-block h-3 w-4 rounded-full bg-gradient-to-b from-slate-300/60 to-slate-400 blur-[0.5px] dark:from-slate-300/50 dark:to-slate-300"/> Cloud, forecast (denser = more)</span>
        {reported.some(r => r.clouds.length) && (
          <span className="flex items-center gap-1"><span className="inline-block h-3 w-4 rounded-t-full border-b-2 border-slate-700 bg-slate-500/80 dark:border-slate-100 dark:bg-slate-300/80"/> Cloud reported (METAR, line at its base)</span>
        )}
        <span className="flex items-center gap-1"><span className="inline-block w-4 border-t-2 border-dashed border-sky-600 dark:border-sky-400"/> 0 °C level</span>
        <span className="flex items-center gap-1"><span className="inline-block h-3 w-4 rounded-sm bg-stone-400/60 dark:bg-stone-600/70"/> {groundLine ? 'Terrain along the route' : 'Terrain (model average)'}</span>
        {lowest && <span>AGL: lowest height above ground en route (path amber under 1,000 ft, red under 500)</span>}
        {obstacles.length > 0 && (
          <span className="flex items-center gap-1"><svg width="8" height="12" aria-hidden="true"><path d="M4,0 L1,4 L7,4 Z M4,3 V12" className="fill-stone-700 stroke-stone-700 dark:fill-stone-200 dark:stroke-stone-200" strokeWidth={1.5}/></svg>
            Obstacle within 5 NM{obstacles.some(o => o.clearanceFt < OBSTACLE_MARGIN_FT) ? ` (red: under ${OBSTACLE_MARGIN_FT} ft below the path)` : ''}</span>
        )}
        {onLegAltitude && <span>Drag a leg&apos;s altitude up or down to change it there (amber: not a VFR cruising level for its course)</span>}
        {shownAirspaces.length > 0 && (
          <span className="flex items-center gap-1"><span className="inline-block h-3 w-4 rounded-sm border border-blue-600 bg-blue-500/15 dark:border-blue-400"/> Airspace (tap for limits and frequency)</span>
        )}
      </figcaption>}
      <div ref={ref} className="relative w-full min-w-0 select-none" onPointerLeave={e => { if (e.pointerType === 'mouse') setActive(null); }}>
        <svg width="100%" height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} className="block" role="img"
          aria-label={`Route profile, ${Math.round(totalNm)} NM at ${altitudeFt} ft: cloud, freezing level, terrain and wind. Details in the nav log.`}>
          {/* Grid and height axis */}
          {yTicks.map(ft => (
            <g key={ft}>
              <line x1={M.left} x2={M.left + plotW} y1={y(ft)} y2={y(ft)} className="stroke-border" strokeWidth={1}/>
              <text x={M.left - 6} y={y(ft)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">{kft(ft)}</text>
            </g>
          ))}
          <text x={4} y={M.top - 16} className="fill-muted-foreground text-[10px]">ft</text>

          <defs>
            <clipPath id={`${uid}-plot`}><rect x={M.left} y={M.top} width={plotW} height={plotH}/></clipPath>
            {/* Soft, lumpy edges: a little noise moves the outline, a blur melts the segments into one another. */}
            <filter id={`${uid}-puff`} x="-5%" y="-20%" width="110%" height="140%">
              <feTurbulence type="fractalNoise" baseFrequency="0.035 0.09" numOctaves={2} seed={3} result="noise"/>
              <feDisplacementMap in="SourceGraphic" in2="noise" scale={4} xChannelSelector="R" yChannelSelector="G" result="moved"/>
              <feGaussianBlur in="moved" stdDeviation="0.8 2.5"/>
            </filter>
            {/* Lit from above: paler at the top, darker towards the base. */}
            <linearGradient id={`${uid}-cloud`} x1="0" y1="0" x2="0" y2="1" className="text-slate-400 dark:text-slate-300">
              <stop offset="0" stopColor="currentColor" stopOpacity={0.45}/>
              <stop offset="1" stopColor="currentColor" stopOpacity={1}/>
            </linearGradient>
            <linearGradient id={`${uid}-cloud-solid`} className="text-slate-400 dark:text-slate-300">
              <stop offset="0" stopColor="currentColor" stopOpacity={0.85}/>
            </linearGradient>
            <linearGradient id={`${uid}-reported`} x1="0" y1="0" x2="0" y2="1" className="text-slate-500 dark:text-slate-200">
              <stop offset="0" stopColor="currentColor" stopOpacity={0.55}/>
              <stop offset="1" stopColor="currentColor" stopOpacity={1}/>
            </linearGradient>
          </defs>

          {/* Cloud: each pressure level fills the band halfway to its neighbours. */}
          <g clipPath={`url(#${uid}-plot)`} aria-hidden="true">
            <g filter={`url(#${uid}-puff)`} fill={`url(#${uid}-cloud)`}>
              {segments.map((s, i) => {
                // A hair wider than the segment, so neighbours overlap and no seam shows.
                const x0 = x(s.segment.startNm) - 1, x1 = x(s.segment.startNm + s.segment.distanceNm) + 1;
                const layers = s.layers;
                return layers.map((l, j) => {
                  if (l.cloudCover < 10) return null;
                  const below = j === 0 ? s.segment.groundFt ?? 0 : (layers[j - 1].heightFt + l.heightFt) / 2;
                  const above = j === layers.length - 1
                    ? l.heightFt + (j > 0 ? (l.heightFt - layers[j - 1].heightFt) / 2 : 1000)
                    : (l.heightFt + layers[j + 1].heightFt) / 2;
                  if (below >= topFt) return null;
                  // Only the top of a cloud is puffy: a band with more cloud above it gets a flat top.
                  const next = layers[j + 1];
                  const capped = next && next.cloudCover >= 10;
                  const d = capped ? `M${x0},${y(below)}V${y(above)}H${x1}V${y(below)}Z` : cloudPath(x0, x1, y(above), y(below));
                  // Shaded (pale top) only at the cloud's top; inside it, one even tone so stacked bands don't stripe.
                  return <path key={`${i}-${j}`} d={d} fill={capped ? `url(#${uid}-cloud-solid)` : undefined} fillOpacity={0.15 + (l.cloudCover / 100) * 0.7}/>;
                });
              })}
            </g>
          </g>

          {/* Reported cloud: each METAR's layers around its station, its base above the station. A METAR
              gives only the base, so the base is a firm line and the top is soft. */}
          <g aria-hidden="true" clipPath={`url(#${uid}-plot)`}>
            {cloudMarks.map(m => (
              <g key={m.key}>
                <path d={cloudPath(m.x0, m.x1, m.yTop, Math.max(m.yBase, m.yTop + 2), 12)}
                  filter={`url(#${uid}-puff)`} fill={`url(#${uid}-reported)`} fillOpacity={m.style.opacity}/>
                <line x1={m.x0 + 2} x2={m.x1 - 2} y1={m.yBase} y2={m.yBase} className="stroke-slate-700 dark:stroke-slate-100"
                  strokeWidth={1.5} strokeOpacity={0.5 + m.style.opacity / 2} strokeLinecap="round"/>
                {m.label && (
                  <text x={m.x0 + 3} y={m.yTop - 6} className="fill-foreground text-[9px] font-semibold"
                    paintOrder="stroke" stroke="var(--background, white)" strokeWidth={3} strokeOpacity={0.7}>{m.label}</text>
                )}
              </g>
            ))}
          </g>

          {/* Airspace: floor to ceiling where the route is under its outline. */}
          <g aria-hidden="true">
            {boxes.map(({ c, x0, x1, top, bottom }, i) => {
              const style = SEVERITY_STYLE[adviceFor(c.airspace).severity].box;
              const open = openAirspace.includes(i);
              const label = c.airspace.name.length > 22 ? `${c.airspace.name.slice(0, 21)}…` : c.airspace.name;
              const labelW = label.length * 5.5 + 6;
              // One label per spot: skip a name that would overprint one already drawn.
              const rect = { x0, x1: x0 + labelW, y0: top + 1, y1: top + 14 };
              const fits = x1 - x0 > labelW && bottom - top > 14 && !placedLabels.some(r => overlaps(r, rect));
              if (fits) placedLabels.push(rect);
              return (
                <g key={`${c.airspace.id}-${i}`} className={style}>
                  <rect x={x0} width={x1 - x0} y={top} height={Math.max(1, bottom - top)} fillOpacity={open ? 0.3 : 0.1}
                    strokeWidth={open ? 2 : 1} strokeDasharray={c.status === 'inside' || open ? undefined : '3 3'}/>
                  {fits && (
                    <text x={x0 + 3} y={top + 11} className="fill-foreground stroke-none text-[9px]" fillOpacity={0.8}>{label}</text>
                  )}
                </g>
              );
            })}
          </g>

          {/* Terrain */}
          <path className="fill-stone-400/60 stroke-stone-500/70 dark:fill-stone-600/70 dark:stroke-stone-500" strokeWidth={groundLine ? 1 : 0} strokeLinejoin="round"
            d={groundLine ? `M${x(0)},${y(0)}${groundLine}L${x(totalNm)},${y(0)}Z` : `M${x(0)},${y(0)}${segments.map((s, i) => `L${x(s.segment.startNm)},${y(terrain[i])}L${x(s.segment.startNm + s.segment.distanceNm)},${y(terrain[i])}`).join('')}L${x(totalNm)},${y(0)}Z`}/>

          {/* Obstacles, from their foot to their top, where they are abeam the route. */}
          <g aria-hidden="true">
            {obstacleMarks.map(({ o, ox, warn, yTop, yFoot, label }, i) => {
              const cls = warn ? 'fill-red-600 stroke-red-600 dark:fill-red-400 dark:stroke-red-400' : 'fill-stone-700 stroke-stone-700 dark:fill-stone-200 dark:stroke-stone-200';
              return (
                <g key={i} className={cls} opacity={warn ? 1 : 0.75}>
                  <title>{`${obstacleText(o)}, ${o.offNm.toFixed(1)} NM off the route`}</title>
                  <line x1={ox} x2={ox} y1={yTop} y2={Math.max(yFoot, yTop + 3)} strokeWidth={warn ? 1.5 : 1}/>
                  <path d={`M${ox},${yTop - 1}l-2.5,4h5z`} strokeWidth={0.5}/>
                  {label && <text x={ox} y={yTop - 4} textAnchor="middle" className="stroke-none text-[9px] font-semibold">{label}</text>}
                </g>
              );
            })}
          </g>

          {/* Freezing level */}
          {freezingPath && <path d={freezingPath} fill="none" className="stroke-sky-600 dark:stroke-sky-400" strokeWidth={2} strokeDasharray="5 4"/>}

          {/* Flight path: climb to the top of climb, cruise, descend from the top of descent to circuit altitude. */}
          {profile ? (
            <g>
              <path fill="none" className="stroke-primary" strokeWidth={2} strokeLinejoin="round"
                d={profile.path.map((p, i) => `${i ? 'L' : 'M'}${x(p.nm)},${y(p.ft)}`).join('')}/>
              {/* From circuit height down to the field: the circuit and landing. */}
              {arrivalFt != null && profile.path.length > 0 && profile.path[profile.path.length - 1].ft > arrivalFt && (() => {
                const end = profile.path[profile.path.length - 1];
                return (
                  <g>
                    <path fill="none" className="stroke-primary" strokeWidth={2} strokeDasharray="4 3"
                      d={`M${x(end.nm)},${y(end.ft)}L${x(totalNm)},${y(arrivalFt)}`}/>
                    <line x1={x(totalNm) - 10} x2={x(totalNm)} y1={y(arrivalFt)} y2={y(arrivalFt)} className="stroke-foreground" strokeWidth={3}/>
                  </g>
                );
              })()}
              {(x(profile.todNm) - x(profile.tocNm) < 40
                // Too close to label apart (a short hop): one point.
                ? [{ nm: (profile.tocNm + profile.todNm) / 2, ft: profile.topFt, label: 'TOC/TOD', anchor: 'middle' as const, dx: 0 }]
                : [
                  { nm: profile.tocNm, ft: profile.path[1]?.ft ?? profile.topFt, label: 'TOC', anchor: 'start' as const, dx: 4 },
                  { nm: profile.todNm, ft: profile.path[profile.path.length - 2]?.ft ?? profile.topFt, label: 'TOD', anchor: 'end' as const, dx: -4 },
                ]
              ).map(m => (
                <g key={m.label}>
                  <circle cx={x(m.nm)} cy={y(m.ft)} r={3.5} className="fill-background stroke-primary" strokeWidth={2}/>
                  <text x={x(m.nm) + m.dx} y={y(m.ft) - 7} textAnchor={m.anchor} className="fill-foreground text-[10px] font-semibold">{m.label}</text>
                </g>
              ))}
            </g>
          ) : (
            <line x1={M.left} x2={M.left + plotW} y1={y(altitudeFt)} y2={y(altitudeFt)} className="stroke-primary" strokeWidth={2}/>
          )}

          {/* Too low over the ground: the path in amber (under 1,000 ft) or red (under 500); and the lowest height en route. */}
          <g aria-hidden="true" data-testid="profile-agl">
            {low.map(s => {
              const pts = heights.filter(p => p.nm >= s.fromNm && p.nm <= s.toNm);
              return <path key={s.fromNm} fill="none" strokeWidth={5} strokeLinecap="round" strokeOpacity={0.8}
                className={s.warn ? 'stroke-red-600 dark:stroke-red-400' : 'stroke-amber-500'}
                d={`M${x(s.fromNm)},${y(pts[0].pathFt)}${pts.map(p => `L${x(p.nm)},${y(p.pathFt)}`).join('')}`}/>;
            })}
            {lowest && (
              <>
                <line x1={x(lowest.nm)} x2={x(lowest.nm)} y1={y(lowest.pathFt)} y2={y(lowest.groundFt)} className="stroke-foreground" strokeWidth={1} strokeDasharray="2 2"/>
                <text x={lowestLabel?.x} y={lowestLabel?.y} textAnchor="middle"
                  className="fill-foreground text-[10px] font-semibold tabular-nums" paintOrder="stroke" stroke="var(--background, white)" strokeWidth={3} strokeOpacity={0.7}>
                  {lowestLabel?.text}
                </text>
              </>
            )}
          </g>

          {/* Waypoints */}
          {[...boundaries, totalNm].map((nm, i) => (
            <g key={i}>
              <line x1={x(nm)} x2={x(nm)} y1={M.top} y2={M.top + plotH} className="stroke-muted-foreground" strokeOpacity={0.5} strokeDasharray="2 3"/>
              <text x={x(nm)} y={HEIGHT - M.bottom + 14} textAnchor={i === 0 ? 'start' : i === boundaries.length ? 'end' : 'middle'}
                className="fill-foreground text-[10px] font-medium">{codes[i]}</text>
            </g>
          ))}
          <text x={M.left + plotW} y={HEIGHT - 4} textAnchor="end" className="fill-muted-foreground text-[10px] tabular-nums">{Math.round(totalNm)} NM</text>

          {/* Wind at the cruise altitude: arrows point where the air goes (north up). */}
          {segments.map((s, i) => {
            if (i % step !== 0) return null;
            const cx = x(s.segment.startNm + s.segment.distanceNm / 2);
            return (
              <g key={i} transform={`translate(${cx},${M.top - 18})`}>
                <g transform={`rotate(${s.wind.fromTrue + 180})`}>
                  <path d="M0,6 L0,-5 M-3,-2 L0,-6 L3,-2" fill="none" className="stroke-foreground" strokeWidth={1.5} strokeLinecap="round"/>
                </g>
                <text x={0} y={16} textAnchor="middle" className="fill-muted-foreground text-[9px] tabular-nums">{Math.round(s.wind.kt)}</text>
              </g>
            );
          })}

          {/* Tap targets, a full column per segment; hovering opens the details only over the wind strip
              along the top, so they don't cover the flight path while the pointer is on it. */}
          {!compact && segments.map((s, i) => {
            const x0 = x(s.segment.startNm), w = Math.max(1, x(s.segment.startNm + s.segment.distanceNm) - x0);
            const toggle = () => setActive(a => (a?.kind === 'segment' && a.i === i && !a.hover ? null : { kind: 'segment', i }));
            return (
              <g key={i}>
                <rect x={x0} width={w} y={M.top - 28} height={28} fill="transparent" data-wind-strip={i}
                  className={`cursor-pointer ${activeSegment === i ? 'fill-foreground/10' : ''}`}
                  onPointerEnter={e => { if (e.pointerType === 'mouse' && active?.kind !== 'airspace') setActive({ kind: 'segment', i, hover: true }); }}
                  onPointerUp={toggle}/>
                <rect x={x0} width={w} y={M.top} height={plotH} fill="transparent" data-segment={i}
                  className={`cursor-pointer ${activeSegment === i ? 'fill-foreground/10' : ''}`}
                  onPointerEnter={e => { if (e.pointerType === 'mouse' && active?.kind === 'segment' && active.hover) setActive(null); }}
                  onPointerUp={toggle}/>
              </g>
            );
          })}

          {/* Airspace boxes on top of the columns, narrowest last so it wins the tap. */}
          {!compact && boxes.map(({ c, x0, x1, top, bottom }, i) => (
            <rect key={`hit-${i}`} x={x0} width={x1 - x0} y={top} height={Math.max(4, bottom - top)} fill="transparent"
              className="cursor-pointer" role="button" tabIndex={0} aria-label={`Airspace ${c.airspace.name}`}
              onPointerUp={e => tapAirspace(e, i)}
              onKeyDown={e => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                e.preventDefault();
                setActive({ kind: 'airspace', ids: [i], x: (x0 + x1) / 2, below: (top + bottom) / 2 < M.top + plotH / 2 });
              }}/>
          ))}

          {/* Each leg's altitude: drag it up or down, or step it with the arrow keys. */}
          {/* The aircraft: a line down to the ground where it is, and a mark at its altitude. */}
          {aircraft && aircraft.nm >= 0 && aircraft.nm <= totalNm * 1.02 && (() => {
            const ax = x(Math.min(aircraft.nm, totalNm));
            return (
              <g data-testid="profile-aircraft">
                <line x1={ax} x2={ax} y1={M.top} y2={M.top + plotH} className="stroke-fuchsia-500 dark:stroke-fuchsia-400" strokeWidth={1.5} strokeDasharray="3 2"/>
                {aircraft.ft != null && (
                  <g transform={`translate(${ax},${y(aircraft.ft)})`}>
                    <path d="M-9,0 L5,-1.5 L9,0 L5,1.5 Z M-1,-1 L-4,-6 L-1,-6 L3,-1 Z M-8,-1 L-9,-4 L-7,-4 L-5,-1 Z" className="fill-fuchsia-500 stroke-white dark:fill-fuchsia-400 dark:stroke-slate-950" strokeWidth={0.8} strokeLinejoin="round"/>
                  </g>
                )}
              </g>
            );
          })()}

          {!compact && onLegAltitude && legLevels.map(lv => {
            if (!lv) return null;
            const cx = (lv.x0 + lv.x1) / 2, cy = y(lv.ft);
            const label = lv.ft.toLocaleString('en');
            const w = label.length * 6 + 10;
            const set = (ft: number) => { if (ft !== legs[lv.i].segments[Math.floor(legs[lv.i].segments.length / 2)].altitudeFt) onLegAltitude(lv.i, ft); };
            const hint = lv.level ? ''
              : ` Not a VFR cruising level for ${pad3(lv.mc)}° magnetic: ${vfrLevel(lv.ft, lv.mc, 'down').toLocaleString('en')} or ${vfrLevel(lv.ft, lv.mc, 'up').toLocaleString('en')} ft.`;
            return (
              <g key={`leg-${lv.i}`}>
                {dragging?.leg === lv.i && (
                  <line x1={lv.x0} x2={lv.x1} y1={cy} y2={cy} className="stroke-primary" strokeWidth={1.5} strokeDasharray="4 3"/>
                )}
                <g role="slider" tabIndex={0} aria-label={`Altitude on ${lv.name}`} aria-valuemin={LEG_MIN_FT} aria-valuemax={legMaxFt}
                  aria-valuenow={lv.ft} aria-valuetext={`${label} ft${lv.level ? '' : ', not a VFR cruising level for this course'}`}
                  className="cursor-ns-resize outline-none [&:focus-visible>rect]:stroke-[3px]" style={{ touchAction: 'none' }}
                  onPointerDown={e => {
                    e.stopPropagation();
                    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
                    setActive(null);
                    setDragging({ leg: lv.i, ft: lv.ft });
                  }}
                  onPointerMove={e => {
                    if (dragging?.leg !== lv.i) return;
                    const ft = ftFromPointer(e);
                    if (ft !== null && ft !== dragging.ft) setDragging({ leg: lv.i, ft });
                  }}
                  onPointerUp={e => {
                    e.stopPropagation();
                    if (dragging?.leg !== lv.i) return;
                    setDragging(null);
                    set(dragging.ft);
                  }}
                  onPointerCancel={() => setDragging(null)}
                  onKeyDown={e => {
                    const by = { ArrowUp: 500, ArrowDown: -500, PageUp: 1000, PageDown: -1000 }[e.key];
                    if (!by) return;
                    e.preventDefault();
                    set(clampFt(lv.ft + by));
                  }}>
                  <title>{`${lv.name}: ${label} ft. Drag up or down to change it on this leg.${hint}`}</title>
                  <rect x={cx - w / 2} y={cy - 8} width={w} height={16} rx={8}
                    className={lv.level ? 'fill-background stroke-primary' : 'fill-amber-50 stroke-amber-600 dark:fill-amber-950'} strokeWidth={1.5}/>
                  <text x={cx} y={cy} dy="0.33em" textAnchor="middle"
                    className={`text-[10px] font-semibold tabular-nums ${lv.level ? 'fill-foreground' : 'fill-amber-800 dark:fill-amber-200'}`}>{label}</text>
                </g>
              </g>
            );
          })}
        </svg>
        {shown && (
          <Tooltip s={shown} heights={heights} left={x(shown.segment.startNm + shown.segment.distanceNm / 2)} width={width}
            // Away from the cruise line, so the flight path stays in view.
            below={y(altitudeFt) < M.top + plotH / 2} onClose={() => setActive(null)}/>
        )}
        {active?.kind === 'airspace' && (
          <AirspaceTooltip checks={active.ids.map(i => boxes[i].c)} left={active.x} width={width} below={active.below} onClose={() => setActive(null)}
            avoid={avoid && { ...avoid, onPick: ft => { setActive(null); avoid.onPick(ft); }, onHold: avoid.onHold && (h => { setActive(null); avoid.onHold?.(h); }) }}/>
        )}
      </div>
    </figure>
  );
};

/** A segment's details; tap it (or its ×) to close. Sits above or below the cruise line, never on it. */
const Tooltip: React.FC<{ s: SegmentPlan; heights: HeightPoint[]; left: number; width: number; below: boolean; onClose: () => void }> = ({
  s, heights, left, width, below, onClose,
}) => {
  const agl = heights.filter(p => p.nm >= s.segment.startNm && p.nm <= s.segment.startNm + s.segment.distanceNm).map(p => p.aglFt);
  const w = 200;
  const clamped = Math.min(Math.max(left - w / 2, 0), Math.max(0, width - w));
  return (
    <div role="dialog" aria-label="Segment details" style={{ left: clamped, width: w, ...(below ? { bottom: M.bottom + 2 } : { top: M.top + 2 }) }}
      onPointerUp={e => { e.stopPropagation(); onClose(); }}
      className="absolute z-10 cursor-pointer rounded-md border border-border bg-popover/95 p-2 pr-7 text-[11px] leading-snug text-popover-foreground shadow-md tabular-nums">
      <button type="button" aria-label="Close segment details" onClick={onClose}
        className="absolute right-1 top-1 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
        <X className="h-3.5 w-3.5"/>
      </button>
      <p className="font-medium">{Math.round(s.segment.startNm)}–{Math.round(s.segment.startNm + s.segment.distanceNm)} NM · {utc(s.departs)}–{utc(s.arrives)}</p>
      <p>Wind {pad3(s.wind.fromTrue)}°/{Math.round(s.wind.kt)} kt{s.wind.tempC !== null ? ` · ${Math.round(s.wind.tempC)} °C` : ''}</p>
      <p>MH {pad3(s.magneticHeading)}° · GS {Math.round(s.groundSpeedKt)} kt</p>
      {agl.length > 0 && <p>Above ground: lowest ≈ {(Math.floor(Math.min(...agl) / 50) * 50).toLocaleString('en')} ft</p>}
      <p>Cloud base {s.cloudBaseFt === null ? 'none (no broken layer)' : `≈ ${s.cloudBaseFt.toLocaleString('en')} ft`}</p>
      <p>0 °C {s.freezingLevelFt === null ? 'above 18,000 ft' : s.segment.groundFt !== null && s.freezingLevelFt <= s.segment.groundFt ? 'at the ground' : `≈ ${s.freezingLevelFt.toLocaleString('en')} ft`}</p>
    </div>
  );
};

const STATUS: Record<AirspaceCheck['status'], string> = {
  inside: 'You are in it', close: 'You pass close to a limit', above: 'You pass over it', below: 'You pass under it',
};
const activation = (a: AirspaceCheck['airspace']['activation']) =>
  a === 'NOTAM' ? ' Active by NOTAM.' : a === 'request' ? ' Active on request.' : a === 'demand' ? ' Active on demand.' : '';

/** The airspaces under a tap: where they start and end, and who to call. */
const AirspaceTooltip: React.FC<{
  checks: AirspaceCheck[]; left: number; width: number; below: boolean; onClose: () => void; avoid?: AvoidHandler;
}> = ({ checks, left, width, below, onClose, avoid }) => {
  const w = avoid && checks.some(canAvoid) ? 280 : 240;
  const clamped = Math.min(Math.max(left - w / 2, 0), Math.max(0, width - w));
  return (
    <div role="dialog" aria-label="Airspace details" style={{ left: clamped, width: w, ...(below ? { bottom: M.bottom + 2 } : { top: M.top + 2 }) }}
      onPointerUp={e => { e.stopPropagation(); onClose(); }}
      className="absolute z-10 max-h-[200px] cursor-pointer space-y-1.5 overflow-y-auto rounded-md border border-border bg-popover/95 p-2 pr-7 text-[11px] leading-snug text-popover-foreground shadow-md tabular-nums">
      <button type="button" aria-label="Close airspace details" onClick={onClose}
        className="absolute right-1 top-1 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
        <X className="h-3.5 w-3.5"/>
      </button>
      {checks.map((c, i) => {
        const advice = adviceFor(c.airspace);
        const freqs = contactFrequencies(c.airspace.frequencies);
        return (
          <div key={`${c.airspace.id}-${i}`} className={i > 0 ? 'border-t border-border pt-1.5' : undefined}>
            <p className="font-medium">{c.airspace.name}</p>
            <p className={SEVERITY_STYLE[advice.severity].text}>{advice.label}</p>
            <p>{c.airspace.lower.label} – {c.airspace.upper.label}</p>
            <p className="text-muted-foreground">{Math.round(c.fromNm)}–{Math.round(c.toNm)} NM along the route. {STATUS[c.status]}.{activation(c.airspace.activation)}</p>
            {freqs.length
              ? freqs.map(f => <p key={f.value} className="font-semibold">{frequencyText(f)}{f.source && <span className="font-normal text-muted-foreground"> (from {f.source})</span>}</p>)
              : <p className="text-muted-foreground">No frequency listed</p>}
            {avoid && canAvoid(c) && <AvoidAirspace options={avoid.optionsFor(c)} altitudeFt={avoid.altitudeFt} onPick={avoid.onPick}
              range={c} onHold={avoid.onHold && ((side, ft) => avoid.onHold?.(holdFor(c, side, ft)))}/>}
          </div>
        );
      })}
    </div>
  );
};

export default RouteProfileChart;

import React from 'react';
import Hud, { HUD_SIZE, PITCH_MAX_PX, PITCH_PX_PER_DEG } from './Hud';
import type { Deg, RunwayPicture, WindSeen } from '../../lib/horizonRunway';
import type { FlightDirector } from '../../lib/flightDirector';
import { COVER_COLOUR, type GroundPatch, WINTER_COVER_COLOUR, type LineSeen, type ObstacleSeen, type TrafficSeen, type WaypointSeen } from '../../lib/horizonScene';
import type { GroundLineKind } from '../../lib/landcover';
import { bankFor, pathAngle, predictFix, PREDICT_MAX_S } from '../../lib/hud';

interface AttitudeProps {
  speedKt: number | null;
  altFt: number | null;
  vsFpm: number | null;
  trackDeg: number | null;
  bankDeg: number;
  turnDps: number;
  pathDeg: number;
  /** The HUD's scale: fits it to the box (the inset is small, the full view larger). */
  scale: number;
  /** The runway ahead (taking off, or on the way in), as seen. */
  runway?: RunwayPicture | null;
  /** The flight director, when on: the bars to fly and the route ahead. */
  fd?: FlightDirector | null;
  /** The ground ahead by what it is (fields, forest, water, built-up), where the map knows. */
  ground?: GroundPatch[];
  /** Roads, railways and rivers on it, as seen. */
  lines?: LineSeen[];
  /** Obstacles, other traffic and the next waypoint, as seen. */
  obstacles?: ObstacleSeen[];
  traffic?: TrafficSeen[];
  waypoint?: WaypointSeen | null;
  /** The taxi route ahead, as seen from the cockpit on the ground. */
  taxi?: Array<Array<[number, number]>>;
  /** Redrawn many times a second (LiveAttitude): no easing, it would lag behind. */
  live?: boolean;
  /** Darker: at night (the night colours, for the eyes), or a little with the app's dark colours, so it doesn't glare. */
  dim?: HorizonDim;
  /** Snow on the ground: the winter colours. */
  winter?: boolean;
  /**
   * The crab in a crosswind: the track less the heading the view looks along, degrees (positive: drifting
   * right of the nose). The flight path marker is drawn that far to the side, where the aircraft is going.
   */
  driftDeg?: number | null;
  /** Where the wind for the heading came from, for the words under the marker ("ESSX METAR", "forecast"). */
  windFrom?: string | null;
  /** The METAR wind on the landing runway, as seen: faint arrows on it the way it blows. */
  runwayWind?: WindSeen | null;
}

/** The wind on the runway: thin, light and see-through, under the runway's words. */
const RunwayWindDrawing: React.FC<{ wind: WindSeen; k: number; scale: number }> = ({ wind, k, scale }) => {
  const xy = ([x, y]: Deg): [number, number] => [x * k, -y * k];
  const [lx, ly] = xy(wind.at);
  return (
    <svg width="1" height="1" style={{ position: 'absolute', overflow: 'visible' }} data-testid="horizon-runway-wind">
      {wind.arrows.map(([a, b], i) => {
        const [x1, y1] = xy(a), [x2, y2] = xy(b);
        const len = Math.hypot(x2 - x1, y2 - y1);
        if (len < 4) return null;
        const ux = (x2 - x1) / len, uy = (y2 - y1) / len, h = Math.min(7, len * 0.4);
        const head = `M ${x2 - ux * h - uy * h * 0.6} ${y2 - uy * h + ux * h * 0.6} L ${x2} ${y2} L ${x2 - ux * h + uy * h * 0.6} ${y2 - uy * h - ux * h * 0.6}`;
        const d = `M ${x1} ${y1} L ${x2} ${y2} ${head}`;
        return (
          <g key={i} opacity={0.8}>
            <path d={d} fill="none" stroke="#0f172a" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" opacity={0.5}/>
            <path d={d} fill="none" stroke="#bae6fd" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round"/>
          </g>
        );
      })}
      {scale >= 0.7 && (
        <text x={lx} y={ly - 6} fontSize={9.5} textAnchor="middle" fill="#bae6fd" fontWeight={600} opacity={0.9}
          stroke="#0f172a" strokeWidth={2.5} paintOrder="stroke" fontFamily="system-ui, sans-serif">{wind.label}</text>
      )}
    </svg>
  );
};

export type HorizonDim = 'night' | 'dark' | null;
/**
 * How much the sky, the ground and the roads on it are darkened: a veil over them, under the runway,
 * the routes, obstacles, traffic and the HUD (which keep their colours, the warnings above all).
 */
const DIM_VEIL: Record<'night' | 'dark', string> = { night: 'rgba(2, 6, 23, 0.68)', dark: 'rgba(2, 6, 23, 0.3)' };

/** How the lines are drawn: their colour, about how wide they are (m), and the thinnest they're drawn (px). */
const LINE_LOOK: Record<GroundLineKind, { colour: string; m: number; minPx: number }> = {
  highway: { colour: '#efe9d8', m: 28, minPx: 1.3 },
  road: { colour: '#d9cfb2', m: 12, minPx: 0.9 },
  rail: { colour: '#3a3532', m: 8, minPx: 0.9 },
  river: { colour: '#4a8fd6', m: 30, minPx: 1.1 },
};
/** In the snow: the ploughed roads dark against the white. */
const WINTER_LINE_COLOUR: Record<GroundLineKind, string> = { highway: '#5b6068', road: '#7c8188', rail: '#3a3532', river: '#4a7fb8' };
/** The ground beyond what the map's cover reaches: brown, or snowy grey in winter. */
const GROUND_FILL = { summer: '#8a5a2b, #4a2c12', winter: '#d5dce3, #8d97a3' };
/** The order they're drawn in: rivers under the railways under the roads. */
const LINE_ORDER: GroundLineKind[] = ['river', 'rail', 'road', 'highway'];

/**
 * The lines as few paths: one for each kind, width and faintness (rounded), so a town's hundreds
 * of streets are a handful of elements to draw.
 */
function linePaths(lines: LineSeen[], k: number, winter = false) {
  const groups = new Map<string, { kind: GroundLineKind; px: number; opacity: number; d: string[] }>();
  lines.forEach(l => {
    const look = LINE_LOOK[l.kind];
    const seenPx = ((look.m / (Math.max(0.05, l.nm) * 1852)) * 180 / Math.PI) * k;
    const px = Math.round(Math.min(6, Math.max(look.minPx, seenPx)) * 4) / 4;
    const opacity = Math.round((1 - 0.55 * Math.min(1, l.nm / 18)) * 10) / 10;
    const key = `${l.kind}|${px}|${opacity}`;
    let g = groups.get(key);
    if (!g) { g = { kind: l.kind, px, opacity, d: [] }; groups.set(key, g); }
    g.d.push(`M${l.points.map(([x, y]) => `${(x * k).toFixed(1)},${(-y * k).toFixed(1)}`).join('L')}`);
  });
  return Array.from(groups.entries())
    .sort(([, a], [, b]) => LINE_ORDER.indexOf(a.kind) - LINE_ORDER.indexOf(b.kind) || a.px - b.px)
    .map(([key, g]) => ({
      key, d: g.d.join(''), px: g.px, opacity: g.opacity, colour: winter ? WINTER_LINE_COLOUR[g.kind] : LINE_LOOK[g.kind].colour,
      dash: g.kind === 'rail' && g.px >= 2 ? `${(g.px * 3).toFixed(1)} ${(g.px * 1.5).toFixed(1)}` : undefined,
    }));
}

/** The flight path marker is drawn from this much drift (less: it would sit on the aircraft symbol). */
const DRIFT_SHOWN_DEG = 2;

const pointsOf = (list: Deg[], k: number) => list.map(([x, y]) => `${(x * k).toFixed(1)},${(-y * k).toFixed(1)}`).join(' ');

/** Ground, obstacles, traffic and the waypoint on the horizon's transform: they tilt and move with it. */
const Scene: React.FC<{
  k: number; scale: number; ground: GroundPatch[]; obstacles: ObstacleSeen[]; traffic: TrafficSeen[]; waypoint: WaypointSeen | null; layer: 'ground' | 'above';
  winter?: boolean;
}> = ({ k, scale, ground, obstacles, traffic, waypoint, layer, winter = false }) => {
  const colours = winter ? WINTER_COVER_COLOUR : COVER_COLOUR;
  const xy = ([x, y]: Deg) => [x * k, -y * k];
  // Smaller symbols in the inset, and no words: they would cover each other and the HUD.
  const z = Math.max(0.6, Math.min(1, scale)), words = scale >= 0.7;
  if (layer === 'ground') {
    return (
      // Softened: the map's land use is in cells, and the picture is for orientation only.
      <svg width="1" height="1" style={{ position: 'absolute', overflow: 'visible', filter: `blur(${(0.22 * k).toFixed(1)}px)` }}>
        {ground.map((g, i) => (
          <polygon key={i} points={pointsOf(g.points, k)} fill={colours[g.cover]} opacity={g.opacity}
            stroke={colours[g.cover]} strokeWidth={0.6} strokeLinejoin="round"/>
        ))}
      </svg>
    );
  }
  const wp = waypoint?.at ? xy(waypoint.at) : null;
  return (
    <svg width="1" height="1" style={{ position: 'absolute', overflow: 'visible' }} fontFamily="system-ui, sans-serif">
      {obstacles.map((o, i) => {
        const [bx, by] = xy(o.base), [tx, ty] = xy(o.top);
        const colour = o.warn ? '#ef4444' : '#fbbf24';
        return (
          <g key={`o${i}`} data-testid="horizon-obstacle">
            <line x1={bx} y1={by} x2={tx} y2={ty} stroke="#0f172a" strokeWidth={3.5}/>
            <line x1={bx} y1={by} x2={tx} y2={ty} stroke={colour} strokeWidth={1.8}/>
            <path d={`M ${tx - 4 * z} ${ty + 5 * z} L ${tx} ${ty - 2 * z} L ${tx + 4 * z} ${ty + 5 * z}`} fill="none" stroke={colour} strokeWidth={1.8} strokeLinejoin="round"/>
            {words && o.label && (
              <text x={tx} y={ty - 5} fontSize={9} textAnchor="middle" fill={colour} fontWeight={700}
                stroke="#0f172a" strokeWidth={2.5} paintOrder="stroke">{o.label}</text>
            )}
          </g>
        );
      })}
      {wp && waypoint && (
        <g data-testid="horizon-waypoint">
          <path d={`M ${wp[0]} ${wp[1]} L ${wp[0] - 6 * z} ${wp[1] - 12 * z} L ${wp[0] + 6 * z} ${wp[1] - 12 * z} Z`} fill="#22d3ee" stroke="#0f172a" strokeWidth={1.2}/>
          {words && <text x={wp[0]} y={wp[1] - 16} fontSize={10} textAnchor="middle" fill="#a5f3fc" fontWeight={700}
            stroke="#0f172a" strokeWidth={3} paintOrder="stroke">{waypoint.name}</text>}
        </g>
      )}
      {traffic.map((t, i) => {
        const [x, y] = xy(t.at);
        const colour = t.level === 'conflict' ? '#f59e0b' : '#f8fafc';
        const r = 7 * z;
        return (
          <g key={`t${i}`} data-testid="horizon-traffic">
            {t.level === 'conflict'
              ? <circle cx={x} cy={y} r={r * 0.85} fill={colour} stroke="#0f172a" strokeWidth={1.2}/>
              : <path d={`M ${x} ${y - r} L ${x + r} ${y} L ${x} ${y + r} L ${x - r} ${y} Z`}
                fill={t.level === 'near' ? colour : 'none'} stroke={t.level === 'near' ? '#0f172a' : colour} strokeWidth={t.level === 'near' ? 1.2 : 1.8}/>}
            {words && t.label && (
              <text x={x} y={t.above ? y - 10 : y + 18} fontSize={9.5} textAnchor="middle" fill={colour} fontWeight={700}
                stroke="#0f172a" strokeWidth={2.5} paintOrder="stroke">{t.label}</text>
            )}
          </g>
        );
      })}
    </svg>
  );
};

/** The runway in degrees off the track and above the horizontal, drawn at the horizon's scale. */
const RunwayDrawing: React.FC<{ pic: RunwayPicture; pxPerDeg: number; ghost?: boolean }> = ({ pic, pxPerDeg, ghost = false }) => {
  const xy = ([x, y]: Deg): [number, number] => [x * pxPerDeg, -y * pxPerDeg];
  const pts = (list: Deg[]) => list.map(p => xy(p).map(n => n.toFixed(1)).join(',')).join(' ');
  const dist = (a: Deg, b: Deg) => Math.hypot(a[0] - b[0], a[1] - b[1]) * pxPerDeg;
  const n = pic.numbers;
  // The numbers painted on the runway once it is big enough to read them, squashed by the perspective.
  const paint = n && dist(n.nearLeft, n.nearRight) >= 16 ? (() => {
    const [nx, ny] = xy([(n.nearLeft[0] + n.nearRight[0]) / 2, (n.nearLeft[1] + n.nearRight[1]) / 2]);
    const [, fy] = xy([(n.farLeft[0] + n.farRight[0]) / 2, (n.farLeft[1] + n.farRight[1]) / 2]);
    return { x: nx, y: ny, h: Math.max(4, ny - fy), w: dist(n.nearLeft, n.nearRight) * 0.8 };
  })() : null;
  const label = pic.threshold ? xy(pic.threshold) : null;
  // Small (far out, or the box zoomed out): brackets round it, so the eye finds it at once.
  const box = (() => {
    const all = pic.outline.map(xy);
    if (all.length === 0) return null;
    const xs = all.map(p => p[0]), ys = all.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (Math.max(x1 - x0, y1 - y0) >= BRACKETS_UNDER_PX) return null;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const hw = Math.max(BRACKET_MIN_PX, x1 - x0) / 2 + 6, hh = Math.max(BRACKET_MIN_PX, y1 - y0) / 2 + 6;
    return { cx, cy, hw, hh };
  })();
  const brackets = box ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => {
    const x = box.cx + sx * box.hw, y = box.cy + sy * box.hh, l = 7;
    return `M ${x - sx * l} ${y} L ${x} ${y} L ${x} ${y - sy * l}`;
  }).join(' ') : null;
  if (ghost) {
    // Over the HUD: only the edges and brackets, thin and see-through, so behind a tape it still shows.
    return (
      <svg width="1" height="1" style={{ position: 'absolute', overflow: 'visible' }}>
        <polygon points={pts(pic.outline)} fill="none" stroke="#ffffff" strokeWidth={1.2} strokeLinejoin="round" opacity={0.6}/>
        {brackets && <path d={brackets} fill="none" stroke="#ffffff" strokeWidth={1.5} strokeLinecap="round" opacity={0.6}/>}
      </svg>
    );
  }
  return (
    <svg width="1" height="1" style={{ position: 'absolute', overflow: 'visible' }} data-testid="horizon-runway-drawing">
      {pic.approach.length > 1 && (
        <polyline points={pts(pic.approach)} fill="none" stroke="#f0abfc" strokeWidth={1.5} strokeDasharray="5 4" opacity={0.85}/>
      )}
      {/* A dark halo, then the edges bright: it stands out from fields, forest and snow alike. */}
      <polygon points={pts(pic.outline)} fill="none" stroke="#0f172a" strokeWidth={4} strokeLinejoin="round" opacity={0.75}/>
      <polygon points={pts(pic.outline)} fill="#3f3f46" stroke="#ffffff" strokeWidth={1.8} strokeLinejoin="round"/>
      {brackets && (
        <g data-testid="horizon-runway-brackets">
          <path d={brackets} fill="none" stroke="#0f172a" strokeWidth={4.5} strokeLinecap="round"/>
          <path d={brackets} fill="none" stroke="#ffffff" strokeWidth={2} strokeLinecap="round"/>
        </g>
      )}
      {(pic.marks ?? []).length > 0 && (
        // The painted markings: one path, and only once they're more than specks.
        <path data-testid="horizon-runway-marks" fill="#f8fafc" opacity={0.92}
          d={(pic.marks ?? []).filter(q => dist(q[0], q[2]) >= 1.5).map(q => `M${pts(q).replace(/ /g, 'L')}Z`).join('')}/>
      )}
      {pic.dashes.map(([a, b], i) => {
        const [x1, y1] = xy(a), [x2, y2] = xy(b);
        return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#f8fafc" strokeWidth={1}/>;
      })}
      {paint && (
        <text x={paint.x} y={paint.y} fontSize={paint.h / 0.72} textLength={paint.w} lengthAdjust="spacingAndGlyphs"
          textAnchor="middle" fill="#f8fafc" fontWeight={700} fontFamily="system-ui, sans-serif">{pic.ident}</text>
      )}
      {label && (
        // Well below the threshold: on a steady approach that is right under the aircraft symbol's wings.
        // Off to a side (crabbed, turning onto final): beside it, towards the middle, not under the tapes.
        <text x={Math.abs(label[0]) > LABEL_ASIDE_PX ? label[0] - Math.sign(label[0]) * 14 : label[0]}
          y={Math.abs(label[0]) > LABEL_ASIDE_PX ? label[1] + 4 : label[1] + 38} fontSize={10}
          textAnchor={label[0] > LABEL_ASIDE_PX ? 'end' : label[0] < -LABEL_ASIDE_PX ? 'start' : 'middle'} fill="#ffffff" fontWeight={700}
          stroke="#0f172a" strokeWidth={3} paintOrder="stroke" fontFamily="system-ui, sans-serif" data-testid="horizon-runway-label">
          {`RWY ${pic.ident}${pic.nm >= 0.3 ? ` · ${pic.nm.toFixed(1)} NM` : ''}`}
        </text>
      )}
    </svg>
  );
};

/** The runway's label goes beside it (towards the middle) once its threshold is this far off centre, px. */
const LABEL_ASIDE_PX = 45;

/** Brackets round the runway while it is drawn smaller than this, px; they frame at least BRACKET_MIN_PX. */
const BRACKETS_UNDER_PX = 40, BRACKET_MIN_PX = 18;

/** The HUD scale that fits a box of this size (with some margin), within sensible limits. */
export const attitudeScale = (w: number, h: number, min = 0.4, max = 1.8) =>
  Math.max(min, Math.min(max, Math.min((w * 0.98) / HUD_SIZE.w, (h * 0.92) / HUD_SIZE.h)));

/**
 * An artificial horizon behind the HUD instead of the map: sky and ground, tilting with the bank
 * and moving with the flight path. Both come from the GPS (the turn and the climb), not a gyro,
 * which it says in the corner.
 */
const Attitude: React.FC<AttitudeProps> = ({
  speedKt, altFt, vsFpm, trackDeg, bankDeg, turnDps, pathDeg, scale, runway = null, fd = null,
  ground = [], lines = [], obstacles = [], traffic = [], waypoint = null, taxi = [], live = false, dim = null,
  winter = false, driftDeg = null, windFrom = null, runwayWind = null,
}) => {
  // The same rule as the HUD's horizon line, so the sky and ground meet on it.
  const pitchPx = Math.max(-PITCH_MAX_PX, Math.min(PITCH_MAX_PX, pathDeg * PITCH_PX_PER_DEG)) * scale;
  const tilt = `rotate(${-bankDeg}deg) translateY(${pitchPx}px)`;
  const k = PITCH_PX_PER_DEG * scale;
  const transition = live ? 'none' : 'transform 0.3s linear';
  return (
    <div className="absolute inset-0 overflow-hidden bg-sky-700" data-testid="attitude">
      <div aria-hidden="true" className="absolute left-1/2 top-1/2 h-[4000px] w-[4000px] -translate-x-1/2 -translate-y-1/2">
        <div className="h-full w-full" data-testid="attitude-horizon"
          style={{
            transform: tilt, transition,
            background: `linear-gradient(to bottom, #1d4ed8 0%, #3b82f6 49.8%, #f8fafc 49.8%, #f8fafc 50.1%, ${(winter ? GROUND_FILL.winter : GROUND_FILL.summer).replace(', ', ' 50.1%, ')} 100%)`,
          }}/>
      </div>
      {ground.length > 0 && (
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" data-testid="horizon-ground"
          style={{ transform: tilt, transition }}>
          <Scene k={k} scale={scale} ground={ground} obstacles={[]} traffic={[]} waypoint={null} layer="ground" winter={winter}/>
        </div>
      )}
      {lines.length > 0 && (
        // Roads, railways and rivers: sharp (not softened like the cells), as wide as they look, fainter far off.
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" data-testid="horizon-lines"
          style={{ transform: tilt, transition }}>
          <svg width="1" height="1" style={{ position: 'absolute', overflow: 'visible' }}>
            {linePaths(lines, k, winter).map(p => (
              <path key={p.key} d={p.d} fill="none" stroke={p.colour} strokeWidth={p.px} opacity={p.opacity}
                strokeLinecap="round" strokeLinejoin="round" strokeDasharray={p.dash}/>
            ))}
          </svg>
        </div>
      )}
      {dim && <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: DIM_VEIL[dim] }} data-testid="horizon-dim"/>}
      {runway && (
        // On the horizon's own transform, so it tilts and moves with the sky and ground.
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" data-testid="horizon-runway"
          style={{ transform: tilt, transition }}>
          <RunwayDrawing pic={runway} pxPerDeg={k}/>
          {runwayWind && <RunwayWindDrawing wind={runwayWind} k={k} scale={scale}/>}
        </div>
      )}
      {taxi.length > 0 && (
        // The taxi route along the ground ahead, on the horizon's transform.
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" data-testid="taxi-route"
          style={{ transform: tilt, transition }}>
          <svg width="1" height="1" style={{ position: 'absolute', overflow: 'visible' }}>
            {taxi.map((piece, i) => {
              const points = piece.map(([x, y]) => `${(x * k).toFixed(1)},${(-y * k).toFixed(1)}`).join(' ');
              return (
                <g key={i}>
                  <polyline points={points} fill="none" stroke="#3b0764" strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" opacity={0.7}/>
                  <polyline points={points} fill="none" stroke="#e879f9" strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round"/>
                </g>
              );
            })}
          </svg>
        </div>
      )}
      {fd && fd.line.length > 0 && (
        // The route ahead at the planned altitudes, on the horizon's transform like the runway.
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" data-testid="fd-route"
          style={{ transform: tilt, transition }}>
          <svg width="1" height="1" style={{ position: 'absolute', overflow: 'visible' }}>
            {fd.line.map((piece, i) => {
              const points = piece.map(([x, y]) => `${(x * k).toFixed(1)},${(-y * k).toFixed(1)}`).join(' ');
              return (
                <g key={i}>
                  <polyline points={points} fill="none" stroke="#3b0764" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" opacity={0.6}/>
                  <polyline points={points} fill="none" stroke="#e879f9" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round"/>
                </g>
              );
            })}
          </svg>
        </div>
      )}
      {(obstacles.length > 0 || traffic.length > 0 || waypoint?.at) && (
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" data-testid="horizon-scene"
          style={{ transform: tilt, transition }}>
          <Scene k={k} scale={scale} ground={[]} obstacles={obstacles} traffic={traffic} waypoint={waypoint} layer="above"/>
        </div>
      )}
      {waypoint && (
        // Which way the next waypoint is, from the track: an arrow along the top, with its name and distance.
        <div className="pointer-events-none absolute left-1/2 top-1 flex -translate-x-1/2 items-center gap-1 rounded bg-slate-950/55 px-1.5 py-0.5 text-cyan-200"
          style={{ fontSize: scale < 0.7 ? 9 : 11 }} data-testid="waypoint-pointer">
          <svg width={scale < 0.7 ? 12 : 16} height={scale < 0.7 ? 12 : 16} viewBox="-8 -8 16 16" aria-hidden="true"
            style={{ transform: `rotate(${waypoint.relDeg.toFixed(0)}deg)`, transition }}>
            <path d="M 0 -7 L 5 4 L 0 1.5 L -5 4 Z" fill="#22d3ee" stroke="#0f172a" strokeWidth={1}/>
          </svg>
          <span className="font-semibold tabular-nums">{waypoint.name} · {waypoint.nm < 10 ? waypoint.nm.toFixed(1) : Math.round(waypoint.nm)} NM</span>
        </div>
      )}
      <Hud speedKt={speedKt} altFt={altFt} vsFpm={vsFpm} trackDeg={trackDeg} bankDeg={bankDeg} turnDps={turnDps} pathDeg={pathDeg} centred scale={scale}/>
      {runway && (
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 z-[901] h-0 w-0" data-testid="horizon-runway-over-hud"
          style={{ transform: tilt, transition }}>
          <RunwayDrawing pic={runway} pxPerDeg={k} ghost/>
        </div>
      )}
      {driftDeg != null && Math.abs(driftDeg) >= DRIFT_SHOWN_DEG && (
        // The flight path marker: where the aircraft is going, the drift off to the side of the nose (the
        // view looks along the heading), at the flight path's height (the middle: the horizon moves by it).
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 z-[901] h-0 w-0" data-testid="flight-path-marker"
          style={{ transform: `rotate(${-bankDeg}deg) translateX(${(driftDeg * k).toFixed(1)}px) rotate(${bankDeg}deg)`, transition }}>
          <svg width="1" height="1" style={{ position: 'absolute', overflow: 'visible' }}>
            <g stroke="#0f172a" strokeWidth={4} strokeLinecap="round" fill="none">
              <circle r={7 * scale}/><path d={`M ${-7 * scale} 0 H ${-17 * scale} M ${7 * scale} 0 H ${17 * scale} M 0 ${-7 * scale} V ${-13 * scale}`}/>
            </g>
            <g stroke="#4ade80" strokeWidth={2} strokeLinecap="round" fill="none">
              <circle r={7 * scale}/><path d={`M ${-7 * scale} 0 H ${-17 * scale} M ${7 * scale} 0 H ${17 * scale} M 0 ${-7 * scale} V ${-13 * scale}`}/>
            </g>
          </svg>
        </div>
      )}
      {driftDeg != null && Math.abs(driftDeg) >= DRIFT_SHOWN_DEG && (
        <span className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 rounded bg-slate-950/55 px-1.5 text-[10px] font-semibold tabular-nums text-green-300"
          data-testid="drift-label">
          Nose {Math.round(Math.abs(driftDeg))}° {driftDeg > 0 ? 'left' : 'right'} of track{windFrom ? ` · wind ${windFrom}` : ''}
        </span>
      )}
      {fd && (
        // The command bars: banked to the bank to fly and moved to the climb to fly, both against the
        // aircraft symbol in the middle - fly it into the V.
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" data-testid="fd-bars"
          style={{
            transform: `rotate(${(fd.bankDeg - bankDeg).toFixed(1)}deg) translateY(${Math.max(-70, Math.min(70, -(fd.pathDeg - pathDeg) * k)).toFixed(1)}px)`,
            transition,
          }}>
          <svg width="1" height="1" style={{ position: 'absolute', overflow: 'visible' }}>
            <path d={`M ${-62 * scale} ${16 * scale} L ${-10 * scale} ${3 * scale} L ${-10 * scale} ${9 * scale} L ${-58 * scale} ${22 * scale} Z`
              + ` M ${62 * scale} ${16 * scale} L ${10 * scale} ${3 * scale} L ${10 * scale} ${9 * scale} L ${58 * scale} ${22 * scale} Z`}
            fill="#e879f9" stroke="#3b0764" strokeWidth={1}/>
          </svg>
        </div>
      )}
      {fd && (
        <span className="pointer-events-none absolute bottom-1 left-1.5 text-[9px] font-semibold uppercase tracking-wide text-fuchsia-300" data-testid="fd-label">
          FD · {Math.round(fd.targetFt).toLocaleString('en-US')} ft{Math.abs(fd.xtkNm) >= 0.1 ? ` · ${Math.abs(fd.xtkNm).toFixed(1)} NM ${fd.xtkNm > 0 ? 'R' : 'L'}` : ''}
        </span>
      )}
      <span className="pointer-events-none absolute bottom-1 right-1.5 text-[9px] font-semibold uppercase tracking-wide text-white/80">GPS · no gyro</span>
    </div>
  );
};

/** What the horizon shows from a position: worked out again for each frame drawn. */
export interface HorizonPicture {
  runway: RunwayPicture | null;
  fd: FlightDirector | null;
  ground: GroundPatch[];
  lines?: LineSeen[];
  obstacles: ObstacleSeen[];
  traffic: TrafficSeen[];
  waypoint: WaypointSeen | null;
  taxi?: Array<Array<[number, number]>>;
  /** The view looks along the heading this far left of the track (see Attitude's driftDeg). */
  driftDeg?: number | null;
  windFrom?: string | null;
  runwayWind?: WindSeen | null;
}

export interface LiveFix {
  lat: number; lon: number; altFt: number | null; trackDeg: number | null; speedKt: number | null; vsFpm?: number | null;
}

/** A frame at most this often, ms; slower when working out a frame takes long (a slow phone). */
const FRAME_MS = 40;
/** A new fix's difference from the prediction is blended away over this, ms ... */
const BLEND_MS = 600;
/** ... unless it is this far off, NM (a jump: drawn at once). */
const BLEND_MAX_NM = 0.3;
/** The bank and flight path ease to new values over about this, s. */
const EASE_S = 0.6;

const wrap180 = (d: number) => ((((d % 360) + 540) % 360) - 180);

/**
 * The horizon drawn smoothly: between the GPS fixes (about one a second) the aircraft is moved on by
 * its ground speed, turn and climb, and each new fix blended in, so the ground flows by instead of
 * jumping. `picture` is what is seen from a position; `timeScale` how much faster than the clock the
 * fixes' world runs (the demo flight).
 */
export const LiveAttitude: React.FC<{
  fix: LiveFix; turnDps: number; scale: number; timeScale?: number; picture: (f: LiveFix) => HorizonPicture; dim?: HorizonDim;
  winter?: boolean;
}> = ({ fix, turnDps, scale, timeScale = 1, picture, dim = null, winter = false }) => {
  const latest = React.useRef({ turnDps, picture, timeScale });
  latest.current = { turnDps, picture, timeScale };
  type Correction = { lat: number; lon: number; alt: number; trk: number };
  const base = React.useRef<{ fix: LiveFix; t: number; corr: Correction | null }>({ fix, t: 0, corr: null });
  const shown = React.useRef<{ fix: LiveFix; bank: number; path: number } | null>(null);
  const [frame, setFrame] = React.useState<{ fix: LiveFix; bank: number; path: number; pic: HorizonPicture } | null>(null);

  React.useEffect(() => {
    const prev = shown.current?.fix;
    let corr: Correction | null = null;
    if (prev) {
      const dLat = prev.lat - fix.lat, dLon = prev.lon - fix.lon;
      const offNm = Math.hypot(dLat * 60, dLon * 60 * Math.cos((fix.lat * Math.PI) / 180));
      if (offNm <= BLEND_MAX_NM) {
        corr = {
          lat: dLat, lon: dLon,
          alt: prev.altFt != null && fix.altFt != null ? prev.altFt - fix.altFt : 0,
          trk: prev.trackDeg != null && fix.trackDeg != null ? wrap180(prev.trackDeg - fix.trackDeg) : 0,
        };
      }
    }
    base.current = { fix, t: performance.now(), corr };
  }, [fix]);

  React.useEffect(() => {
    if (typeof requestAnimationFrame !== 'function') return;
    let id = 0, last = 0, every = FRAME_MS;
    const tick = (now: number) => {
      id = requestAnimationFrame(tick);
      if (now - last < every) return;
      const dt = last ? (now - last) / 1000 : 1;
      last = now;
      const { turnDps: dps, picture: see, timeScale: ts } = latest.current;
      const b = base.current;
      const since = Math.max(0, now - b.t);
      const p = predictFix(b.fix, dps, (Math.min(PREDICT_MAX_S * 1000, since) / 1000) * ts);
      const k = b.corr ? Math.max(0, 1 - since / BLEND_MS) : 0;
      const c = b.corr;
      const f: LiveFix = c && k > 0 ? {
        ...p, lat: p.lat + c.lat * k, lon: p.lon + c.lon * k,
        altFt: p.altFt == null ? null : p.altFt + c.alt * k,
        trackDeg: p.trackDeg == null ? null : (((p.trackDeg + c.trk * k) % 360) + 360) % 360,
      } : p;
      const ease = Math.min(1, dt / EASE_S);
      const prev = shown.current;
      const bank = bankFor(dps, f.speedKt), path = pathAngle(f.vsFpm, f.speedKt);
      const next = { fix: f, bank: prev ? prev.bank + (bank - prev.bank) * ease : bank, path: prev ? prev.path + (path - prev.path) * ease : path };
      shown.current = next;
      const started = performance.now();
      const pic = see(f);
      // A frame that takes long to work out: fewer of them (at least 3 times its cost apart).
      every = Math.max(FRAME_MS, (performance.now() - started) * 3);
      // No new fix for a while: the picture stands still, so it's drawn only now and then.
      if (since > PREDICT_MAX_S * 1000 + BLEND_MS) every = Math.max(every, 500);
      setFrame({ ...next, pic });
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, []);

  // What is shown changed (a layer turned on or off, new traffic): drawn again at once, not at the next frame.
  React.useEffect(() => {
    const at = shown.current;
    if (at) setFrame(fr => (fr ? { ...fr, pic: picture(at.fix) } : fr));
  }, [picture]);

  // Until the first frame (and where nothing animates): the fix as it is.
  const now = frame ?? { fix, bank: bankFor(turnDps, fix.speedKt), path: pathAngle(fix.vsFpm, fix.speedKt), pic: picture(fix) };
  const f = now.fix;
  return (
    <Attitude speedKt={fix.speedKt} altFt={f.altFt} vsFpm={fix.vsFpm ?? null} trackDeg={f.trackDeg}
      bankDeg={now.bank} turnDps={turnDps} pathDeg={now.path} scale={scale} live={frame != null}
      runway={now.pic.runway} fd={now.pic.fd} ground={now.pic.ground} lines={now.pic.lines} obstacles={now.pic.obstacles}
      traffic={now.pic.traffic} waypoint={now.pic.waypoint} taxi={now.pic.taxi} dim={dim} winter={winter}
      driftDeg={now.pic.driftDeg ?? null} windFrom={now.pic.windFrom ?? null} runwayWind={now.pic.runwayWind ?? null}/>
  );
};

export default Attitude;

import React from 'react';
import Hud, { HUD_SIZE, PITCH_MAX_PX, PITCH_PX_PER_DEG } from './Hud';
import type { Deg, RunwayPicture } from '../../lib/horizonRunway';
import type { FlightDirector } from '../../lib/flightDirector';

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
}

/** The runway in degrees off the track and above the horizontal, drawn at the horizon's scale. */
const RunwayDrawing: React.FC<{ pic: RunwayPicture; pxPerDeg: number }> = ({ pic, pxPerDeg }) => {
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
  return (
    <svg width="1" height="1" style={{ position: 'absolute', overflow: 'visible' }}>
      {pic.approach.length > 1 && (
        <polyline points={pts(pic.approach)} fill="none" stroke="#f0abfc" strokeWidth={1.5} strokeDasharray="5 4" opacity={0.85}/>
      )}
      <polygon points={pts(pic.outline)} fill="#3f3f46" stroke="#f8fafc" strokeWidth={1} strokeLinejoin="round"/>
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
        <text x={label[0]} y={label[1] + 38} fontSize={10} textAnchor="middle" fill="#ffffff" fontWeight={700}
          stroke="#0f172a" strokeWidth={3} paintOrder="stroke" fontFamily="system-ui, sans-serif" data-testid="horizon-runway-label">
          {`RWY ${pic.ident}${pic.nm >= 0.3 ? ` · ${pic.nm.toFixed(1)} NM` : ''}`}
        </text>
      )}
    </svg>
  );
};

/** The HUD scale that fits a box of this size (with some margin), within sensible limits. */
export const attitudeScale = (w: number, h: number, min = 0.4, max = 1.8) =>
  Math.max(min, Math.min(max, Math.min((w * 0.98) / HUD_SIZE.w, (h * 0.92) / HUD_SIZE.h)));

/**
 * An artificial horizon behind the HUD instead of the map: sky and ground, tilting with the bank
 * and moving with the flight path. Both come from the GPS (the turn and the climb), not a gyro,
 * which it says in the corner.
 */
const Attitude: React.FC<AttitudeProps> = ({ speedKt, altFt, vsFpm, trackDeg, bankDeg, turnDps, pathDeg, scale, runway = null, fd = null }) => {
  // The same rule as the HUD's horizon line, so the sky and ground meet on it.
  const pitchPx = Math.max(-PITCH_MAX_PX, Math.min(PITCH_MAX_PX, pathDeg * PITCH_PX_PER_DEG)) * scale;
  const tilt = `rotate(${-bankDeg}deg) translateY(${pitchPx}px)`;
  const k = PITCH_PX_PER_DEG * scale;
  return (
    <div className="absolute inset-0 overflow-hidden bg-sky-700" data-testid="attitude">
      <div aria-hidden="true" className="absolute left-1/2 top-1/2 h-[4000px] w-[4000px] -translate-x-1/2 -translate-y-1/2">
        <div className="h-full w-full" data-testid="attitude-horizon"
          style={{
            transform: tilt, transition: 'transform 0.3s linear',
            background: 'linear-gradient(to bottom, #1d4ed8 0%, #3b82f6 49.8%, #f8fafc 49.8%, #f8fafc 50.1%, #8a5a2b 50.1%, #4a2c12 100%)',
          }}/>
      </div>
      {runway && (
        // On the horizon's own transform, so it tilts and moves with the sky and ground.
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" data-testid="horizon-runway"
          style={{ transform: tilt, transition: 'transform 0.3s linear' }}>
          <RunwayDrawing pic={runway} pxPerDeg={k}/>
        </div>
      )}
      {fd && fd.line.length > 0 && (
        // The route ahead at the planned altitudes, on the horizon's transform like the runway.
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" data-testid="fd-route"
          style={{ transform: tilt, transition: 'transform 0.3s linear' }}>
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
      <Hud speedKt={speedKt} altFt={altFt} vsFpm={vsFpm} trackDeg={trackDeg} bankDeg={bankDeg} turnDps={turnDps} pathDeg={pathDeg} centred scale={scale}/>
      {fd && (
        // The command bars: banked to the bank to fly and moved to the climb to fly, both against the
        // aircraft symbol in the middle - fly it into the V.
        <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-0 w-0" data-testid="fd-bars"
          style={{
            transform: `rotate(${(fd.bankDeg - bankDeg).toFixed(1)}deg) translateY(${Math.max(-70, Math.min(70, -(fd.pathDeg - pathDeg) * k)).toFixed(1)}px)`,
            transition: 'transform 0.3s linear',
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

export default Attitude;

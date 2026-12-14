import React from 'react';
import type { WindRose as Rose } from '../../lib/wind';

const pad = (d: number) => String(Math.round(d) % 360 || 360).padStart(3, '0');

/**
 * The landing runway's wind, under the status in the horizon's top left corner: a small light-blue rose turned runway up
 * (the way the runway is landed on), the arrow blowing in from where the wind comes from, and the
 * numbers under it: the METAR wind, head (or tail) and cross. Compact (a phone, where it would cover the
 * speed tape): one row, a chip-high rose with the numbers beside it.
 */
const WindRose: React.FC<{ rose: Rose; size?: number; compact?: boolean }> = ({ rose, size = 72, compact = false }) => {
  const rel = rose.fromTrue == null ? null : rose.fromTrue - rose.headingTrue;
  const words = rose.fromTrue == null ? 'Calm'
    : `${pad(rose.fromTrue)}°/${Math.round(rose.kt)}${rose.gustKt ? `G${Math.round(rose.gustKt)}` : ''}`;
  const parts = rose.fromTrue == null ? null : [
    rose.headKt >= 0 ? `${rose.headKt} head` : `${-rose.headKt} tail`,
    rose.crossKt > 0 ? `${rose.crossKt} cross ${rose.crossFrom === 'left' ? 'L' : 'R'}` : null,
  ].filter(Boolean).join(' · ');
  const shortParts = rose.fromTrue == null ? null : [
    rose.headKt >= 0 ? `${rose.headKt}H` : `${-rose.headKt}T`, rose.crossKt > 0 ? `${rose.crossKt}${rose.crossFrom === 'left' ? 'L' : 'R'}` : null,
  ].filter(Boolean).join(' ');
  const picture = (px: number, numbered: boolean) => (
    <svg viewBox="-50 -50 100 100" width={px} height={px} aria-hidden="true">
      <circle r={44} fill="none" stroke="#7dd3fc" strokeOpacity={0.45} strokeWidth={numbered ? 1.5 : 4}/>
      {numbered && [0, 90, 180, 270].map(a => (
        <line key={a} x1={0} y1={-44} x2={0} y2={-38} stroke="#7dd3fc" strokeOpacity={0.6} strokeWidth={1.5} transform={`rotate(${a})`}/>
      ))}
      {/* The runway, landed on upwards: its number at the near end. */}
      <rect x={-6} y={-34} width={12} height={68} rx={1.5} fill="#e0f2fe" fillOpacity={numbered ? 0.25 : 0.6} stroke="#e0f2fe" strokeOpacity={0.7} strokeWidth={1}/>
      {numbered && <line x1={0} y1={-24} x2={0} y2={18} stroke="#e0f2fe" strokeOpacity={0.6} strokeWidth={1} strokeDasharray="5 4"/>}
      {numbered && <text y={31} textAnchor="middle" fontSize={10} fontWeight={700} fill="#e0f2fe" fontFamily="system-ui, sans-serif">{rose.runway}</text>}
      {rel != null && (
        // Drawn blowing from the top down, turned to where the wind comes from.
        <g transform={`rotate(${rel})`} data-testid="horizon-wind-arrow">
          <path d="M0 -47 L0 -16 M-7 -25 L0 -15 L7 -25" fill="none" stroke="#0f172a" strokeOpacity={0.5} strokeWidth={numbered ? 6 : 12} strokeLinecap="round" strokeLinejoin="round"/>
          <path d="M0 -47 L0 -16 M-7 -25 L0 -15 L7 -25" fill="none" stroke="#38bdf8" strokeWidth={numbered ? 3.2 : 8} strokeLinecap="round" strokeLinejoin="round"/>
        </g>
      )}
    </svg>
  );
  const label = `Runway ${rose.runway} wind ${words}${parts ? `, ${parts} knots` : ''}`;
  if (compact) {
    return (
      <div className="pointer-events-none flex items-center gap-1 rounded bg-slate-950/55 py-0.5 pl-0.5 pr-1.5 font-semibold tabular-nums text-sky-200"
        data-testid="horizon-wind-rose" aria-label={label} role="img" title={label}>
        {picture(18, false)}
        <span>{words}</span>
        {shortParts && <span className="text-sky-100/90" data-testid="horizon-wind-parts">{shortParts}</span>}
      </div>
    );
  }
  return (
    <div className="pointer-events-none flex flex-col items-center rounded-lg bg-slate-950/45 px-1.5 pb-1 pt-1 text-sky-200"
      data-testid="horizon-wind-rose" aria-label={label} role="img">
      {picture(size, true)}
      <span className="text-[11px] font-semibold leading-tight tabular-nums">{words}</span>
      {parts && <span className="text-[10px] leading-tight tabular-nums text-sky-100/90" data-testid="horizon-wind-parts">{parts}</span>}
    </div>
  );
};

export default WindRose;

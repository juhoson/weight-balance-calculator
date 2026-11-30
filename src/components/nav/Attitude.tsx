import React from 'react';
import Hud, { HUD_SIZE, PITCH_MAX_PX, PITCH_PX_PER_DEG } from './Hud';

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
}

/** The HUD scale that fits a box of this size (with some margin), within sensible limits. */
export const attitudeScale = (w: number, h: number, min = 0.4, max = 1.8) =>
  Math.max(min, Math.min(max, Math.min((w * 0.98) / HUD_SIZE.w, (h * 0.92) / HUD_SIZE.h)));

/**
 * An artificial horizon behind the HUD instead of the map: sky and ground, tilting with the bank
 * and moving with the flight path. Both come from the GPS (the turn and the climb), not a gyro,
 * which it says in the corner.
 */
const Attitude: React.FC<AttitudeProps> = ({ speedKt, altFt, vsFpm, trackDeg, bankDeg, turnDps, pathDeg, scale }) => {
  // The same rule as the HUD's horizon line, so the sky and ground meet on it.
  const pitchPx = Math.max(-PITCH_MAX_PX, Math.min(PITCH_MAX_PX, pathDeg * PITCH_PX_PER_DEG)) * scale;
  return (
    <div className="absolute inset-0 overflow-hidden bg-sky-700" data-testid="attitude">
      <div aria-hidden="true" className="absolute left-1/2 top-1/2 h-[4000px] w-[4000px] -translate-x-1/2 -translate-y-1/2">
        <div className="h-full w-full" data-testid="attitude-horizon"
          style={{
            transform: `rotate(${-bankDeg}deg) translateY(${pitchPx}px)`, transition: 'transform 0.3s linear',
            background: 'linear-gradient(to bottom, #1d4ed8 0%, #3b82f6 49.8%, #f8fafc 49.8%, #f8fafc 50.1%, #8a5a2b 50.1%, #4a2c12 100%)',
          }}/>
      </div>
      <Hud speedKt={speedKt} altFt={altFt} vsFpm={vsFpm} trackDeg={trackDeg} bankDeg={bankDeg} turnDps={turnDps} pathDeg={pathDeg} centred scale={scale}/>
      <span className="pointer-events-none absolute bottom-1 right-1.5 text-[9px] font-semibold uppercase tracking-wide text-white/80">GPS · no gyro</span>
    </div>
  );
};

export default Attitude;

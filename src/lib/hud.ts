/**
 * What the HUD can work out from the GPS alone: the turn rate from how the track changes, the bank
 * that gives that turn rate at the ground speed (a coordinated turn), and the flight path angle from
 * the climb rate. Not an attitude: there is no gyro. It lags and it's wrong in a slip or a skid.
 */

const KT_TO_MS = 1852 / 3600;
const G = 9.80665;
/** Below this the track (and so the turn) is noise: taxiing, or the GPS settling. */
export const HUD_MIN_KT = 30;
/** Each new turn rate counts this much in the smoothed one. */
const TURN_WEIGHT = 0.4;
const MAX_BANK = 60;

export interface TurnState { trackDeg: number | null; at: number; dps: number }

/** The smoothed turn rate (°/s, right positive) after a new track. */
export function nextTurn(prev: TurnState | null, trackDeg: number | null, at: number, speedKt: number | null): TurnState {
  if (trackDeg == null || (speedKt ?? 0) < HUD_MIN_KT) return { trackDeg, at, dps: 0 };
  if (!prev || prev.trackDeg == null) return { trackDeg, at, dps: 0 };
  const s = (at - prev.at) / 1000;
  if (!(s > 0)) return prev;
  // Over more than ~10 s the change is no longer one turn.
  if (s > 10) return { trackDeg, at, dps: 0 };
  const change = ((((trackDeg - prev.trackDeg) % 360) + 540) % 360) - 180;
  const raw = change / s;
  return { trackDeg, at, dps: prev.dps * (1 - TURN_WEIGHT) + raw * TURN_WEIGHT };
}

/** The bank angle for a coordinated turn at this rate and speed, degrees (right positive), up to 60°. */
export function bankFor(turnDps: number, speedKt: number | null): number {
  if (!speedKt || speedKt < HUD_MIN_KT) return 0;
  const deg = (Math.atan((speedKt * KT_TO_MS * (turnDps * Math.PI) / 180) / G) * 180) / Math.PI;
  return Math.max(-MAX_BANK, Math.min(MAX_BANK, deg));
}

/** The trends show where the turn and the climb lead this far ahead, s. */
export const TREND_S = 6;
/** A standard-rate turn, °/s. */
export const STANDARD_RATE_DPS = 3;
/** Less than this is GPS noise, not a trend. */
const TREND_MIN_DPS = 0.3, TREND_MIN_FPM = 50;

/** How far the track turns in the next 6 s at this rate, degrees (right positive); 0 when it's only noise. */
export function turnTrendDeg(turnDps: number): number {
  return Math.abs(turnDps) < TREND_MIN_DPS ? 0 : turnDps * TREND_S;
}

/** How much the altitude changes in the next 6 s at this climb rate, ft (up positive); 0 when it's only noise. */
export function altTrendFt(vsFpm: number | null | undefined): number {
  return vsFpm == null || Math.abs(vsFpm) < TREND_MIN_FPM ? 0 : (vsFpm / 60) * TREND_S;
}

/** The flight path angle from the climb rate and ground speed, degrees (up positive). */
export function pathAngle(vsFpm: number | null | undefined, speedKt: number | null): number {
  if (vsFpm == null || !speedKt || speedKt < HUD_MIN_KT) return 0;
  return (Math.atan((vsFpm / 60) / (speedKt * 6076.12 / 3600)) * 180) / Math.PI;
}

/** Moved on between fixes from this ground speed, kt. */
const PREDICT_MIN_KT = 4;
/** Predicted no further than this past the last fix, s (the GPS stopped: the picture stops too). */
export const PREDICT_MAX_S = 2;

/**
 * Where the aircraft is `s` seconds after a fix, if it keeps its ground speed, turn and climb: for
 * drawing the horizon between fixes (they come about once a second) instead of in jumps.
 */
export function predictFix<F extends { lat: number; lon: number; altFt: number | null; trackDeg: number | null; speedKt: number | null; vsFpm?: number | null }>(
  f: F, turnDps: number, s: number): F {
  const altFt = f.altFt == null ? null : f.altFt + ((f.vsFpm ?? 0) * s) / 60;
  // Moved on from taxiing speed up (the horizon's taxi route flows by too); below it the track is noise.
  if (f.trackDeg == null || f.speedKt == null || f.speedKt < PREDICT_MIN_KT || !(s > 0)) return { ...f, altFt };
  // Taxiing: straight on (the turn rate is the GPS's noise there).
  const turned = f.speedKt < HUD_MIN_KT ? 0 : turnDps * s;
  // Flown on the track halfway through the turn: the chord of the arc.
  const mid = ((f.trackDeg + turned / 2) * Math.PI) / 180, nm = (f.speedKt * s) / 3600;
  return {
    ...f, altFt,
    lat: f.lat + (nm * Math.cos(mid)) / 60,
    lon: f.lon + (nm * Math.sin(mid)) / (60 * Math.cos((f.lat * Math.PI) / 180)),
    trackDeg: (((f.trackDeg + turned) % 360) + 360) % 360,
  };
}

/** Below this ground speed (and air speed) there's no telling the heading: on the ground, or hovering into a gale. */
const DRIFT_MIN_KT = 35;
/** More drift than this is more likely a wrong wind than a real crab. */
const DRIFT_MAX_DEG = 30;

/**
 * Where the nose points, from the GPS track and ground speed and the wind: the air's velocity is the
 * ground's less the wind's (`u` east, `v` north, kt, the way it blows). In a crosswind the nose is
 * turned into it (a crab), so the runway out of the windscreen is off to the side while the track
 * runs along it. Null when it can't be told well (slow, no wind, a drift beyond DRIFT_MAX_DEG).
 */
export function headingFromWind(trackDeg: number | null, gsKt: number | null, wind: { u: number; v: number } | null):
  { headingDeg: number; driftDeg: number } | null {
  if (trackDeg == null || gsKt == null || !wind || gsKt < DRIFT_MIN_KT) return null;
  const t = (trackDeg * Math.PI) / 180;
  const ax = gsKt * Math.sin(t) - wind.u, ay = gsKt * Math.cos(t) - wind.v;
  if (Math.hypot(ax, ay) < DRIFT_MIN_KT) return null;
  const headingDeg = (((Math.atan2(ax, ay) * 180) / Math.PI) + 360) % 360;
  /** Track less heading: positive, pushed right of where the nose points (the wind from the left). */
  const driftDeg = ((((trackDeg - headingDeg) % 360) + 540) % 360) - 180;
  return Math.abs(driftDeg) > DRIFT_MAX_DEG ? null : { headingDeg, driftDeg };
}

/** A wind from a METAR (true direction, kt) as `u` east and `v` north, the way it blows; null calm, variable or missing. */
export function metarWind(m: { windDirTrue: number | null; windKt: number | null; windVariable?: boolean } | null | undefined): { u: number; v: number } | null {
  if (!m || m.windDirTrue == null || m.windKt == null || m.windVariable) return null;
  const r = (m.windDirTrue * Math.PI) / 180;
  return { u: -m.windKt * Math.sin(r), v: -m.windKt * Math.cos(r) };
}

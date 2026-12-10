import React from 'react';
import type { RouteWeather } from '../types/route';
import { type AirportLayout, loadAirportLayout } from './airportLayout';
import { thresholdOf } from './arrival';
import { type DepartureClimb, departureClimb, type TakeoffRunway, takeoffRunway } from './departure';

type At = { lat: number; lon: number };

export interface DeparturePlan {
  /** The runway to take off on: into the wind, else the one most along the course. */
  takeoff: TakeoffRunway | null;
  /**
   * Where the takeoff roll starts: the takeoff runway's threshold, not the airport's reference point
   * (at a large field that is between the runways, by the terminals). From the field's layout when
   * it has the runway, else the runway data's end, else half the runway back from the reference point.
   */
  start: At | null;
  /** Out on the runway heading to 700 ft before turning on course; null when the course is along the runway. */
  climbOut: DepartureClimb | null;
  /** The departure's layout, once loaded. */
  layout: AirportLayout | null;
}

/** How the route leaves the departure, the same on the planner's map and in navigation mode. */
/** `cleared`: the runway the taxi clearance gives, taken over the wind's. */
export function useDeparturePlan(trip: RouteWeather | null, climb?: { fpm: number; kt: number } | null, cleared?: string | null): DeparturePlan {
  const code = trip?.departure.code ?? null;
  const [layout, setLayout] = React.useState<{ code: string; layout: AirportLayout } | null>(null);
  React.useEffect(() => {
    if (!code) return undefined;
    let live = true;
    loadAirportLayout(code).then(l => { if (live && l) setLayout({ code, layout: l }); }, () => undefined);
    return () => { live = false; };
  }, [code]);
  const fieldLayout = layout && trip && layout.code === trip.departure.code ? layout.layout : null;
  const metar = trip?.points?.find(p => p.role === 'DEPARTURE')?.metar ?? null;
  const next = trip ? (trip.waypoints ?? [])[0] ?? trip.arrival : null;
  const takeoff = React.useMemo(() => (trip && next ? takeoffRunway(trip.departure, metar, next, undefined, cleared) : null), [trip, metar, next, cleared]);
  const start = React.useMemo(() => (trip && takeoff ? thresholdOf(trip.departure, takeoff, fieldLayout) : null),
    [trip, takeoff, fieldLayout]);
  // By its numbers, not the object: the caller makes a new one on each render, and a new climb-out
  // rebuilds navigation mode's map (back to the whole route, its tiles loaded again).
  const climbFpm = climb?.fpm, climbKt = climb?.kt;
  const climbOut = React.useMemo(() => (trip && next
    ? departureClimb(trip.departure, metar, next, climbFpm != null && climbKt != null ? { fpm: climbFpm, kt: climbKt } : null, undefined, start, cleared)
    : null),
  [trip, metar, next, climbFpm, climbKt, start, cleared]);
  return { takeoff, start, climbOut, layout: fieldLayout };
}

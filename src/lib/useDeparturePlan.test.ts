import { renderHook, waitFor } from '@testing-library/react';
import { useDeparturePlan } from './useDeparturePlan';
import { loadAirportLayout } from './airportLayout';
import type { RouteWeather } from '../types/route';

jest.mock('./airportLayout', () => ({ ...jest.requireActual('./airportLayout'), loadAirportLayout: jest.fn() }));

// Arlanda's 01L/19R, its reference point between the runways.
const essa = {
  code: 'ESSA', name: 'Arlanda', type: 'large_airport', lat: 59.65194, lon: 17.91861, elevationFt: 137, country: 'SE', municipality: '',
  runways: [{ le: '01L', he: '19R', lengthFt: 10830, surface: 'ASP', leHeadingTrue: 10, heHeadingTrue: 190, headingEstimated: false,
    leLat: 59.637299, leLon: 17.9132, heLat: 59.666401, heLon: 17.9238 }],
};
const trip = (next: { lat: number; lon: number }) => ({
  departure: essa, arrival: { ...essa, code: 'ESXX', ...next, runways: [] }, waypoints: [], points: [],
} as unknown as RouteWeather);

it('starts at the takeoff runway\'s threshold and measures the climb-out from there', async () => {
  (loadAirportLayout as jest.Mock).mockResolvedValue(null);
  // To the west: 19R is the nearer heading, but not along the course, so a climb-out is drawn.
  const { result } = renderHook(() => useDeparturePlan(trip({ lat: 59.5, lon: 16.6 }), { fpm: 700, kt: 79 }));
  await waitFor(() => expect(loadAirportLayout).toHaveBeenCalledWith('ESSA'));
  expect(result.current.takeoff?.runway).toBe('19R');
  expect(result.current.start).toEqual({ lat: 59.666401, lon: 17.9238 });
  expect(result.current.climbOut?.runway).toBe('19R');
  expect(result.current.climbOut!.lat).toBeLessThan(59.666401); // south of the threshold, down the runway
});

it('without a route, nothing', () => {
  (loadAirportLayout as jest.Mock).mockResolvedValue(null);
  const { result } = renderHook(() => useDeparturePlan(null));
  expect(result.current).toEqual({ takeoff: null, start: null, climbOut: null, layout: null });
});

it('the same climb-out while the climb is the same, though its object is new on each render (else navigation mode rebuilds its map)', async () => {
  (loadAirportLayout as jest.Mock).mockResolvedValue(null);
  const t = trip({ lat: 59.5, lon: 16.6 });
  const { result, rerender } = renderHook(({ fpm }) => useDeparturePlan(t, { fpm, kt: 79 }), { initialProps: { fpm: 700 } });
  await waitFor(() => expect(loadAirportLayout).toHaveBeenCalledWith('ESSA'));
  const first = result.current.climbOut;
  expect(first).not.toBeNull();
  rerender({ fpm: 700 });
  expect(result.current.climbOut).toBe(first);
  rerender({ fpm: 500 });
  expect(result.current.climbOut).not.toBe(first);
});

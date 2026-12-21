import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  acceptNavTerms, downloadTrackKml, fetchAirportsAlong, fetchAirspacesAlong, fetchMapArea, fetchMapStatus, fetchTraffic, saveTrack,
  sendEmergencyBatch, startEmergencyTrack,
} from '../../api/backend';
import { useAuth } from '../../api/useAuth';
import esowLayout from '../../lib/__fixtures__/layout-ESOW.json';
import type { AirportInfo, AirspaceView, RouteWeather } from '../../types/route';

// Leaflet draws lines in SVG only where the browser has createSVGRect, which jsdom lacks.
(window.SVGSVGElement.prototype as unknown as { createSVGRect: () => object }).createSVGRect = () => ({});
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { default: NavigationMode, airspaceBorder } = require('./NavigationMode') as typeof import('./NavigationMode');

jest.mock('../../api/backend', () => ({
  fetchMapStatus: jest.fn(),
  fetchAirportsAlong: jest.fn(),
  fetchAirspacesAlong: jest.fn(),
  fetchTraffic: jest.fn(),
  airspacesFetchedAt: () => null,
  fetchMapArea: jest.fn(),
  saveTrack: jest.fn(),
  acceptNavTerms: jest.fn(),
  downloadTrackKml: jest.fn(),
  startEmergencyTrack: jest.fn(),
  sendEmergencyBatch: jest.fn(),
  endEmergencyTrack: jest.fn(),
  ApiError: jest.requireActual('../../api/backend').ApiError,
  AIRSPACE_TILE_URL: '/api/map/airspace/{z}/{x}/{y}.png',
  BASEMAP_TILE_URL: '/api/map/base/{z}/{x}/{y}.mvt',
}));
jest.mock('../../api/useAuth', () => ({ useAuth: jest.fn() }));
// No forecast wind or terrain here (the glide in still air over the fields' elevation), unless a test gives them.
jest.mock('../../lib/openMeteo', () => ({ ...jest.requireActual('../../lib/openMeteo'), forecastAt: () => Promise.resolve(null) }));
let mockTerrain: null | ((grid: { rows: number; cols: number }) => Promise<unknown>) = null;
jest.mock('../../lib/glide', () => ({
  ...jest.requireActual('../../lib/glide'),
  fetchTerrain: (grid: { rows: number; cols: number }) => (mockTerrain ? mockTerrain(grid) : new Promise(() => undefined)),
}));
// No base map tiles (fields, lakes) unless a test gives them.
let mockCover: unknown = null;
jest.mock('../../lib/landcover', () => ({ ...jest.requireActual('../../lib/landcover'), useCover: () => mockCover }));
const signedIn = (navTermsVersion: number | null = 2) => (useAuth as jest.Mock).mockReturnValue({
  user: { id: 1, email: 'p@example.com', displayName: 'Pilot', navTermsVersion }, signOutReason: null,
});
// The real one is an ES module Jest can't load; a plain layer stands in.
jest.mock('protomaps-leaflet', () => ({ leafletLayer: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { leafletLayer } = require('protomaps-leaflet') as { leafletLayer: jest.Mock };

const airport = (code: string, name: string, lat: number, lon: number, elevationFt = 50): AirportInfo => ({
  code, name, type: 'medium', lat, lon, elevationFt, country: 'SE', municipality: '',
  runways: [{ le: '01', he: '19', lengthFt: 8000, surface: 'ASP', leHeadingTrue: 10, heHeadingTrue: 190, headingEstimated: false }],
});
const esow = airport('ESOW', 'Västerås', 59.5894, 16.6336);
const essb = airport('ESSB', 'Bromma', 59.3544, 17.9417);
const essx = airport('ESSX', 'Johannisberg', 59.5786, 16.5031);
const trip = { departure: esow, arrival: essb, waypoints: [], distanceNm: 42 } as unknown as RouteWeather;
const ctr: AirspaceView = {
  id: 'ctr', name: 'VÄSTERÅS CTR', type: 'CTR', icaoClass: 'D', activation: null,
  polygon: [[16.4, 59.5], [16.9, 59.5], [16.9, 59.7], [16.4, 59.7], [16.4, 59.5]],
  lower: { ft: 0, datum: 'GND', label: 'GND' }, upper: { ft: 1500, datum: 'MSL', label: '1500 ft' },
  frequencies: [{ value: '130.605', name: 'VÄSTERÅS TOWER', kind: 'TWR', primary: true, source: null }],
};

beforeEach(() => {
  mockTerrain = null;
  mockCover = null;
  localStorage.clear();
  signedIn();
  (fetchMapStatus as jest.Mock).mockResolvedValue({ airspace: false, minZoom: 4, maxZoom: 14 });
  (fetchAirportsAlong as jest.Mock).mockResolvedValue([esow, essb, essx]);
  // No traffic answer unless a test gives one.
  (fetchTraffic as jest.Mock).mockReturnValue(new Promise(() => undefined));
  (fetchMapArea as jest.Mock).mockResolvedValue({ airports: [], reportingPoints: [], complete: true, reportingPointsAvailable: true });
});

/** Renders and lets the mocked loads (map status, airfields, reporting points) settle inside act. */
async function settled(ui: React.ReactElement) {
  let result: ReturnType<typeof render> | undefined;
  await act(async () => { result = render(ui); });
  return result as ReturnType<typeof render>;
}

const open = (onClose = jest.fn()) => settled(
  <NavigationMode trip={trip} airspaces={[ctr]} reportingPoints={[]} swedenControl={[]} bestGlideKt={73}
    cruiseKt={110} cruiseAltFt={3500} onClose={onClose}/>,
);

test('the terms changed (the emergency track): a pilot who accepted the first ones is asked again', async () => {
  signedIn(1);
  await open();
  expect(screen.getByLabelText('I understand and accept this')).toBeInTheDocument();
  expect(screen.getByText(/if you open EMERGENCY during a GPS flight, the app sends us your position/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Demo flight' })).toBeDisabled();
});

test('on a GPS flight, opening EMERGENCY shares the track from minutes before, with the registration; off in Settings, nothing', async () => {
  (startEmergencyTrack as jest.Mock).mockResolvedValue({ id: 7 });
  (sendEmergencyBatch as jest.Mock).mockResolvedValue({ pointCount: 2 });
  let ok: PositionCallback = () => undefined;
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition: jest.fn((cb: PositionCallback) => { ok = cb; return 1; }), clearWatch: jest.fn() } });
  const at = (s: number) => act(() => {
    ok({ timestamp: 1_000_000 + s * 1000, coords: { latitude: 59.45 + s / 1000, longitude: 16.9, altitude: 457, speed: 40, heading: 90, accuracy: 8 } } as GeolocationPosition);
  });
  await settled(<NavigationMode trip={trip} airspaces={[]} reportingPoints={[]} swedenControl={[]} bestGlideKt={73}
    cruiseKt={110} cruiseAltFt={3500} signedIn registration="SE-ABC" onClose={jest.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  at(0); at(2);
  expect(startEmergencyTrack).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /EMERGENCY/ }));
  await waitFor(() => expect(sendEmergencyBatch).toHaveBeenCalled());
  expect(startEmergencyTrack).toHaveBeenCalledWith(expect.stringMatching(/^[0-9a-f-]{36}$/), 'SE-ABC');
  const [id, points, events] = (sendEmergencyBatch as jest.Mock).mock.calls[0];
  expect(id).toBe(7);
  expect(points.map((p: { at: number }) => p.at)).toEqual([1_000_000, 1_002_000]);
  expect(points[0]).toMatchObject({ lat: 59.45, lon: 16.9, accuracyM: 8 });
  expect(events.map((e: { kind: string }) => e.kind)).toEqual(['EMERGENCY_OPENED']);
  expect(await screen.findByTestId('emergency-track-status')).toHaveTextContent(/Your track is shared with us/);

  // Direct to an airfield from the page: recorded with the track.
  fireEvent.click(within(screen.getByRole('region', { name: 'Emergency' })).getAllByRole('button', { name: 'Direct to' })[0]);
  await waitFor(() => expect((sendEmergencyBatch as jest.Mock).mock.calls.flatMap(c => c[2]).map((e: { kind: string }) => e.kind))
    .toEqual(expect.arrayContaining(['EMERGENCY_CLOSED', 'DIRECT_TO'])), { timeout: 8000 });
}, 15000);

test('the emergency track turned off in Settings: opening EMERGENCY sends nothing', async () => {
  (useAuth as jest.Mock).mockReturnValue({
    user: { id: 1, email: 'p@example.com', displayName: 'Pilot', navTermsVersion: 2, settings: { emergencyTrack: false } }, signOutReason: null,
  });
  let ok: PositionCallback = () => undefined;
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition: jest.fn((cb: PositionCallback) => { ok = cb; return 1; }), clearWatch: jest.fn() } });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  act(() => { ok({ timestamp: 1_000_000, coords: { latitude: 59.45, longitude: 16.9, altitude: 457, speed: 40, heading: 90, accuracy: 8 } } as GeolocationPosition); });
  fireEvent.click(screen.getByRole('button', { name: /EMERGENCY/ }));
  await act(() => new Promise(r => setTimeout(r, 1500)));
  expect(startEmergencyTrack).not.toHaveBeenCalled();
  expect(screen.queryByTestId('emergency-track-status')).toBeNull();
});

test('a VFR navigation aid: the terms are accepted once, with the account', async () => {
  signedIn(null);
  (acceptNavTerms as jest.Mock).mockResolvedValue({});
  const onClose = jest.fn();
  const { unmount } = await open(onClose);
  expect(screen.getByText(/A VFR navigation aid/)).toBeInTheDocument();
  expect(screen.getByText(/Check the AIP and NOTAMs before flight/)).toBeInTheDocument();
  const start = screen.getByRole('button', { name: 'Demo flight' });
  expect(start).toBeDisabled();
  fireEvent.click(screen.getByLabelText('I understand and accept this'));
  fireEvent.click(start);
  expect(acceptNavTerms).toHaveBeenCalledWith(2);
  // First out on the runway heading to 700 ft, then on to ESSB.
  expect(await screen.findByText(/^Next RWY \d+ · 700 ft$/)).toBeInTheDocument();
  unmount();
  // Accepted on this device even before the account has it (no connection): not asked again here.
  await open();
  expect(screen.queryByLabelText('I understand and accept this')).toBeNull();
  expect(screen.getByRole('button', { name: 'Demo flight' })).toBeEnabled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
});

test('signed out: asks to sign in, nothing to start', async () => {
  (useAuth as jest.Mock).mockReturnValue({ user: null, signOutReason: null });
  await open();
  expect(screen.getByText('Sign in to use navigation mode.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start with GPS' })).toBeDisabled();
});

test('shows when the airspace was downloaded, and warns once it is older than an AIRAC cycle', async () => {
  const day = 86_400_000;
  const { unmount } = await settled(<NavigationMode trip={trip} airspaces={[ctr]} airspacesFetchedAt={Date.now() - day} reportingPoints={[]}
    swedenControl={[]} bestGlideKt={73} cruiseKt={110} cruiseAltFt={3500} onClose={jest.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  expect(screen.getByText(/^openAIP, \d+ \w+ · no NOTAMs: check them$/)).toBeInTheDocument();
  unmount();
  await settled(<NavigationMode trip={trip} airspaces={[ctr]} airspacesFetchedAt={Date.now() - 31 * day} reportingPoints={[]}
    swedenControl={[]} bestGlideKt={73} cruiseKt={110} cruiseAltFt={3500} onClose={jest.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  expect(screen.getByText(/Airspace data is 31 days old: update it with a connection/)).toBeInTheDocument();
});

test('on a phone the corner status is icons, and a tap shows the words (remembered)', async () => {
  const width = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 });
  try {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
    const demo = await screen.findByLabelText('DEMO FLIGHT (4× speed)');
    expect(demo).toHaveTextContent(/^4×$/);
    expect(screen.queryByText('DEMO FLIGHT (4× speed)')).toBeNull();
    fireEvent.click(demo);
    expect(screen.getByText('DEMO FLIGHT (4× speed)')).toBeInTheDocument();
    expect(localStorage.getItem('nav.statusOpen')).toBe('yes');
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  }
});

test('the demo flight shows speed, track, the next point and the airspace it is in', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  expect(await screen.findByText('DEMO FLIGHT (4× speed)')).toBeInTheDocument();
  // From standstill on the runway, at the field's elevation.
  expect(screen.getByText('GS kt').nextSibling).toHaveTextContent(/^0$/);
  expect(screen.getByText('GPS alt ft').nextSibling).toHaveTextContent(/^50$/);
  expect(screen.getByText(/^Next RWY \d+ · 700 ft$/)).toBeInTheDocument(); // the climb-out first
  const here = screen.getByRole('status', { name: 'Airspace here' });
  expect(within(here).getByText('VÄSTERÅS CTR')).toBeInTheDocument();
  expect(within(here).getByText('130.605 VÄSTERÅS TOWER')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Frequencies/ }));
  const freq = screen.getByRole('region', { name: 'Frequencies' });
  expect(within(freq).getByText('Emergency 121.500')).toBeInTheDocument();
  expect(within(freq).getByText('now')).toBeInTheDocument();
});

test('emergency lists the nearest airfields within glide; Direct to steers to one', async () => {
  // 3,000 ft (914 m) over Västerås, eastbound.
  const watchPosition = jest.fn((ok: PositionCallback) => {
    ok({ timestamp: Date.now(), coords: { latitude: 59.59, longitude: 16.7, altitude: 914.4, speed: 50, heading: 100, accuracy: 8 } } as GeolocationPosition);
    return 1;
  });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  await screen.findByText(/^Next ESSB/);
  expect(screen.getByText('3,000')).toBeInTheDocument();
  expect(screen.getByText('100')).toBeInTheDocument();
  await waitFor(() => expect(fetchAirportsAlong).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: /EMERGENCY/ }));
  const sheet = screen.getByRole('region', { name: 'Emergency' });
  const rows = within(sheet).getAllByRole('listitem').filter(li => within(li).queryByRole('button', { name: 'Direct to' }));
  expect(rows[0]).toHaveTextContent('ESOW');
  expect(within(sheet).getAllByText('In glide').length).toBeGreaterThan(0);
  expect(within(sheet).getByText('MAYDAY')).toBeInTheDocument();
  fireEvent.click(within(rows[1]).getByRole('button', { name: 'Direct to' }));
  expect(screen.getByText(/^Direct to ESS[XB]$/)).toBeInTheDocument();
  // Which way to turn: eastbound now, the field west of here.
  expect(within(screen.getByRole('status', { name: 'Direct to' })).getByText(/^TURN (LEFT|RIGHT) HEADING \d{3}°M$/)).toBeInTheDocument();
  expect(screen.getByText(/no wind known/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back to route' }));
  expect(screen.getByText(/^Next ESSB/)).toBeInTheDocument();
});

test('divert: the nearest airfields with the magnetic heading; a diversion is not an emergency (blue, not sent)', async () => {
  const watchPosition = jest.fn((ok: PositionCallback) => {
    ok({ timestamp: Date.now(), coords: { latitude: 59.59, longitude: 16.7, altitude: 914.4, speed: 50, heading: 100, accuracy: 8 } } as GeolocationPosition);
    return 1;
  });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  await screen.findByText(/^Next ESSB/);
  // The heading to fly to the next point, magnetic.
  expect(screen.getByTestId('heading-to-fly')).toHaveTextContent(/^MH \d{3}/);
  await waitFor(() => expect(fetchAirportsAlong).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: /Divert/ }));
  const sheet = screen.getByRole('region', { name: 'Divert' });
  const rows = within(sheet).getAllByRole('listitem');
  expect(rows[0]).toHaveTextContent('ESOW');
  expect(rows[0]).toHaveTextContent(/MH \d{3}/);
  expect(within(sheet).queryByText('MAYDAY')).not.toBeInTheDocument();
  fireEvent.click(within(rows[1]).getByRole('button', { name: 'Divert' }));
  expect(screen.getByText(/^Divert to ESS[XB]$/)).toBeInTheDocument();
  expect(within(screen.getByRole('status', { name: 'Direct to' })).getByText(/^TURN (LEFT|RIGHT) HEADING \d{3}°M$/)).toBeInTheDocument();
  expect(screen.getByRole('status', { name: 'Direct to' })).toHaveClass('bg-sky-900');
  expect(screen.queryByTestId('emergency-track-status')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Back to route' }));
  expect(screen.getByText(/^Next ESSB/)).toBeInTheDocument();
});

test('night colours: automatic after sunset where the aircraft is, or set on and off from the menu (remembered)', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  const root = screen.getByRole('dialog', { name: 'Navigation mode' });
  const night = await screen.findByRole('button', { name: /^Night colours: auto$/ });
  fireEvent.click(night);
  expect(root).toHaveClass('nav-night');
  expect(localStorage.getItem('nav.night')).toBe('on');
  fireEvent.click(screen.getByRole('button', { name: 'Night colours: on' }));
  expect(root).not.toHaveClass('nav-night');
  fireEvent.click(screen.getByRole('button', { name: 'Night colours: off' }));
  expect(localStorage.getItem('nav.night')).toBe('auto');
});

test('with the server\'s own base map: drawn from it, and the route\'s tiles are saved for offline (then redrawn from them)', async () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const L = require('leaflet');
  const rerenderTiles = jest.fn();
  leafletLayer.mockImplementation(() => Object.assign(L.layerGroup(), { rerenderTiles }));
  (fetchMapStatus as jest.Mock).mockResolvedValue({
    airspace: true, minZoom: 4, maxZoom: 14, basemap: { minZoom: 0, maxZoom: 11, bounds: [4, 53.5, 32, 71.5] },
  });
  const kept = new Map<string, unknown>();
  (window as unknown as { caches: unknown }).caches = {
    open: async () => ({
      match: async (url: string) => kept.get(url),
      put: async (url: string, res: unknown) => { kept.set(url, res); },
      keys: async () => Array.from(kept.keys()),
    }),
    delete: async () => true,
  };
  global.fetch = jest.fn(async () => ({ status: 200 })) as unknown as typeof fetch;
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  expect(await screen.findByText('Map saved for offline', {}, { timeout: 5000 })).toBeInTheDocument();
  expect(leafletLayer).toHaveBeenCalledWith(expect.objectContaining({ url: '/api/map/base/{z}/{x}/{y}.mvt', maxDataZoom: 11 }));
  const urls = Array.from(kept.keys());
  expect(urls.some(u => u.includes('/api/map/base/11/'))).toBe(true);
  expect(urls.some(u => u.includes('/api/map/airspace/10/'))).toBe(true);
  expect(urls.some(u => u.includes('/api/map/airspace/11/'))).toBe(false); // shown enlarged from 10
  // A tile refused while the flight started (429) would otherwise stay blank: the map is drawn again from the save.
  expect(rerenderTiles).toHaveBeenCalled();
  delete (window as unknown as { caches?: unknown }).caches;
});

test('a GPS flight ends on its own page: saved to the account, then its KML', async () => {
  localStorage.clear();
  let tick: PositionCallback = () => undefined;
  const watchPosition = jest.fn((ok: PositionCallback) => { tick = ok; return 1; });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  (saveTrack as jest.Mock).mockResolvedValue({ id: 7, name: 'x', startedAt: '', endedAt: '', distanceNm: 1, pointCount: 2 });
  (downloadTrackKml as jest.Mock).mockResolvedValue(undefined);
  const onClose = jest.fn();
  await settled(<NavigationMode trip={trip} airspaces={[]} reportingPoints={[]} swedenControl={[]} bestGlideKt={73}
    cruiseKt={110} cruiseAltFt={3500} signedIn onClose={onClose}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  const at = (lat: number, t: number) => act(() => tick({ timestamp: t, coords: { latitude: lat, longitude: 16.7, altitude: 600, speed: 50, heading: 0, accuracy: 8 } } as GeolocationPosition));
  await waitFor(() => expect(watchPosition).toHaveBeenCalled());
  at(59.59, 1_000_000);
  await screen.findByText(/^Next ESSB/);
  at(59.60, 1_060_000);
  at(59.61, 1_120_000);
  // Kept on the device for a reload in the air, with the airfields once loaded.
  await waitFor(() => expect(JSON.parse(localStorage.getItem('nav.session.v1') ?? '{}').airfields).toHaveLength(3));
  expect(JSON.parse(localStorage.getItem('nav.session.v1') ?? '{}')).toMatchObject({ cruiseKt: 110, bestGlideKt: 73, trip: { distanceNm: 42 } });

  fireEvent.click(screen.getByRole('button', { name: 'Close navigation mode' }));
  const end = screen.getByRole('region', { name: 'End flight' });
  expect(within(end).getByDisplayValue(/^ESOW → ESSB, /)).toBeInTheDocument();
  // Recorded from the takeoff roll on: off block and takeoff are the first fix; still flying, no landing.
  expect(within(end).getByText('Takeoff').nextSibling).toHaveTextContent(/^\d\d:\d\dZ$/);
  fireEvent.click(within(end).getByRole('button', { name: 'Save to My flights' }));
  expect(await within(end).findByText('Saved to My flights, with its times.')).toBeInTheDocument();
  expect((saveTrack as jest.Mock).mock.calls[0][1]).toHaveLength(3);
  expect((saveTrack as jest.Mock).mock.calls[0][1][0]).toEqual({ lat: 59.59, lon: 16.7, altFt: 1969, at: 1_000_000 });
  expect((saveTrack as jest.Mock).mock.calls[0][2]).toEqual({
    offBlock: new Date(1_000_000).toISOString(), takeoff: new Date(1_000_000).toISOString(), landing: null, onBlock: null, landings: 0,
  });
  // The KML is made here, without the server.
  const createObjectURL = jest.fn(() => 'blob:kml');
  Object.assign(URL, { createObjectURL, revokeObjectURL: () => undefined });
  fireEvent.click(within(end).getByRole('button', { name: /Download KML/ }));
  expect(createObjectURL).toHaveBeenCalled();
  expect(downloadTrackKml).not.toHaveBeenCalled();
  expect(localStorage.getItem('nav.blockLog.v1')).toBeNull();
  fireEvent.click(within(end).getByRole('button', { name: 'Close navigation mode' }));
  expect(onClose).toHaveBeenCalled();
  expect(localStorage.getItem('nav.track.v1')).toBeNull();
  expect(localStorage.getItem('nav.session.v1')).toBeNull();
});

test('resumed after a reload with no connection: says so, and the emergency list is the one kept with the flight', async () => {
  (fetchAirportsAlong as jest.Mock).mockRejectedValue(new Error('offline'));
  (fetchMapStatus as jest.Mock).mockRejectedValue(new Error('offline'));
  (fetchMapArea as jest.Mock).mockRejectedValue(new Error('offline'));
  const watchPosition = jest.fn((ok: PositionCallback) => {
    ok({ timestamp: Date.now(), coords: { latitude: 59.59, longitude: 16.7, altitude: 914.4, speed: 50, heading: 100, accuracy: 8 } } as GeolocationPosition);
    return 1;
  });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  await settled(<NavigationMode trip={trip} airspaces={[ctr]} reportingPoints={[]} swedenControl={[]} bestGlideKt={73}
    cruiseKt={110} cruiseAltFt={3500} signedIn onClose={jest.fn()}
    resumed={{ airfields: [esow, essb, essx], nearVrps: [{ name: 'KOLBÄCK', lat: 59.57, lon: 16.25, compulsory: false }] }}/>);
  expect(screen.getByText(/ESOW → ESSB was still going when the page closed/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Resume with GPS' }));
  await screen.findByText(/^Next ESSB/);
  await waitFor(() => expect(fetchAirportsAlong).toHaveBeenCalled());
  fireEvent.click(screen.getByRole('button', { name: /EMERGENCY/ }));
  const sheet = screen.getByRole('region', { name: 'Emergency' });
  expect(within(sheet).getByText('ESSX')).toBeInTheDocument();
  expect(within(sheet).queryByText(/airfield list couldn/)).toBeNull();
});

test('the demo flight closes straight away: nothing to save', async () => {
  const onClose = jest.fn();
  await open(onClose);
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  fireEvent.click(screen.getByRole('button', { name: 'Close navigation mode' }));
  expect(onClose).toHaveBeenCalled();
});

test('the reporting points near the route are on the map, whichever airport they belong to; switched off and on', async () => {
  (fetchMapArea as jest.Mock).mockResolvedValue({
    airports: [], complete: true, reportingPointsAvailable: true,
    reportingPoints: [
      { airport: 'ESSX', name: 'KOLBÄCK', lat: 59.57, lon: 16.25, compulsory: false },
      { airport: 'ESKN', name: 'FAR AWAY', lat: 58.7, lon: 16.9, compulsory: true },
    ],
  });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  expect(await screen.findByText('KOLBÄCK')).toBeInTheDocument();
  expect(screen.queryByText('FAR AWAY')).toBeNull();
  const vrp = screen.getByRole('button', { name: 'VRP' });
  expect(vrp).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(vrp);
  expect(screen.queryByText('KOLBÄCK')).toBeNull();
  expect(localStorage.getItem('nav.showVrp')).toBe('no');
  fireEvent.click(vrp);
  expect(screen.getByText('KOLBÄCK')).toBeInTheDocument();
});

test('a tower zone shows its ATIS and ground too; class G around a non-controlled area still gives Sweden Control', async () => {
  const withAtis: AirspaceView = { ...ctr, frequencies: [...ctr.frequencies,
    { value: '127.555', name: 'VÄSTERÅS ATIS', kind: 'ATIS', primary: false, source: 'ESOW' },
    { value: '121.905', name: 'VÄSTERÅS GROUND', kind: 'GND', primary: false, source: 'ESOW' }] };
  const { unmount } = await settled(<NavigationMode trip={trip} airspaces={[withAtis]} reportingPoints={[]} swedenControl={[]}
    bestGlideKt={73} cruiseKt={110} cruiseAltFt={3500} onClose={jest.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  expect(await screen.findByText('ATIS 127.555 · GND 121.905')).toBeInTheDocument();
  unmount();
  const tia: AirspaceView = { ...ctr, id: 'tia', name: 'GLIDING AREA', type: 'OTHER', icaoClass: 'G', frequencies: [] };
  await settled(<NavigationMode trip={trip} airspaces={[tia]} reportingPoints={[]} swedenControl={[]}
    bestGlideKt={73} cruiseKt={110} cruiseAltFt={3500} onClose={jest.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  // A minor area is a mark on the bar, not a bar of its own: the bar is class G, with Sweden Control.
  const bar = screen.getByRole('status', { name: 'Airspace here' });
  expect(await within(bar).findByText('Uncontrolled (class G)')).toBeInTheDocument();
  expect(within(bar).getByText(/GLIDING AREA/)).toBeInTheDocument();
  expect(within(bar).getByText(/SWEDEN CONTROL|Sweden Control/)).toBeInTheDocument();
});

test('the IFR/GNSS fixes from the AIP near the route: shown at first, switched off and on', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  const ifr = await screen.findByRole('button', { name: 'IFR' });
  expect(ifr).toHaveAttribute('aria-pressed', 'true');
  // Drawn once the map is there (after the server's map status).
  await waitFor(() => expect(document.querySelectorAll('.fix-marker').length).toBeGreaterThan(0));
  fireEvent.click(ifr);
  expect(document.querySelector('.fix-marker')).toBeNull();
  expect(localStorage.getItem('nav.showIfrFixes')).toBe('no');
});

test('IFR fixes and navaids past their AIRAC cycle: a warning while they are shown', async () => {
  jest.spyOn(Date, 'now').mockReturnValue(Date.UTC(2027, 0, 30));
  try {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
    expect(await screen.findByText(/IFR fixes and navaids are from AIRAC 26 Nov 2026, out of date now/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'IFR' }));
    fireEvent.click(screen.getByRole('button', { name: 'NAV' }));
    expect(screen.queryByText(/are from AIRAC/)).toBeNull();
  } finally {
    jest.restoreAllMocks();
  }
});

test('the radio navaids near the route, with what to tune; switched off with NAV', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  expect(await screen.findByText('ARS 112.80')).toBeInTheDocument();
  expect(screen.getByText('TEB 117.10')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'NAV' }));
  expect(screen.queryByText('ARS 112.80')).toBeNull();
  expect(localStorage.getItem('nav.showNavaids')).toBe('no');
});

test('without a route: GPS only, no demo; the airspace and airfields around the aircraft load as it flies', async () => {
  (fetchAirspacesAlong as jest.Mock).mockResolvedValue([ctr]);
  const watchPosition = jest.fn((ok: PositionCallback) => {
    ok({ timestamp: Date.now(), coords: { latitude: 59.59, longitude: 16.7, altitude: 300, speed: 50, heading: 100, accuracy: 8 } } as GeolocationPosition);
    return 1;
  });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  await settled(<NavigationMode trip={null} airspaces={null} reportingPoints={[]} swedenControl={[]} bestGlideKt={73}
    cruiseKt={110} cruiseAltFt={3500} onClose={jest.fn()}/>);
  expect(screen.queryByRole('button', { name: 'Demo flight' })).toBeNull();
  expect(screen.getByText(/No route planned/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  // Around the aircraft: a zigzag over the area, for the airspace and the airfields.
  await waitFor(() => expect(fetchAirspacesAlong).toHaveBeenCalled());
  expect((fetchAirspacesAlong as jest.Mock).mock.calls[0][0].length).toBeGreaterThan(4);
  await waitFor(() => expect(fetchAirportsAlong).toHaveBeenCalled());
  const here = await screen.findByRole('status', { name: 'Airspace here' });
  expect(await within(here).findByText('VÄSTERÅS CTR')).toBeInTheDocument();
  expect(screen.getByText('Next none')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Divert/ })).toBeEnabled();
});

test('traffic near the aircraft is on the map with its height, and one heading for us is called out', async () => {
  // Over Västerås at 2,000 ft, eastbound; an aircraft 2 NM ahead coming the other way 200 ft higher.
  (fetchTraffic as jest.Mock).mockResolvedValue([{
    hex: '4ab4d9', callsign: 'SEABC', registration: 'SE-ABC', type: 'PA28', lat: 59.59, lon: 16.765, altFt: 2200, altFromPressure: false,
    onGround: false, gsKt: 100, trackDeg: 270, vsFpm: 0, seenS: 1,
  }]);
  const watchPosition = jest.fn((ok: PositionCallback) => {
    ok({ timestamp: Date.now(), coords: { latitude: 59.59, longitude: 16.7, altitude: 609.6, speed: 51.4, heading: 90, accuracy: 8 } } as GeolocationPosition);
    return 1;
  });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  const alert = await screen.findByRole('alert', { name: 'Traffic' });
  expect(alert).toHaveTextContent('TRAFFIC 12 O\'CLOCK 2.0 NM');
  expect(alert).toHaveTextContent('200 ft above');
  expect(alert).toHaveTextContent('SE-ABC PA28');
  expect(screen.getByText('+02 SE-ABC')).toBeInTheDocument();
  expect(screen.getByText('Traffic: 1 within 10 NM (ADS-B only)')).toBeInTheDocument();
  // The trend line ahead: where we'll be in 1, 2 and 3 minutes on this track.
  // 100 kt: 3.3 NM in two minutes, 5.0 in three; the first minute a dot without a label.
  expect(screen.getByText('2 min · 3.3 NM')).toBeInTheDocument();
  expect(screen.getByText('3 min · 5.0 NM')).toBeInTheDocument();
  // Switched off: gone from the map, still called out.
  fireEvent.click(screen.getByRole('button', { name: 'TFC' }));
  await waitFor(() => expect(screen.queryByText('+02 SE-ABC')).toBeNull());
  expect(screen.getByRole('alert', { name: 'Traffic' })).toBeInTheDocument();
});

test('a dismissed traffic warning stays hidden while it is the same aircraft', async () => {
  (fetchTraffic as jest.Mock).mockResolvedValue([{
    hex: '4ab4d9', callsign: 'SEABC', registration: 'SE-ABC', type: 'PA28', lat: 59.59, lon: 16.765, altFt: 2200, altFromPressure: false,
    onGround: false, gsKt: 100, trackDeg: 270, vsFpm: 0, seenS: 1,
  }]);
  let tick: PositionCallback = () => undefined;
  const at = (lon: number) => ({ timestamp: Date.now(), coords: { latitude: 59.59, longitude: lon, altitude: 609.6, speed: 51.4, heading: 90, accuracy: 8 } } as GeolocationPosition);
  const watchPosition = jest.fn((ok: PositionCallback) => { tick = ok; ok(at(16.7)); return 1; });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  await screen.findByRole('alert', { name: 'Traffic' });
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss traffic warning' }));
  expect(screen.queryByRole('alert', { name: 'Traffic' })).toBeNull();
  // Still on the map, and still hidden on the next fix.
  expect(screen.getByText('+02 SE-ABC')).toBeInTheDocument();
  act(() => tick(at(16.705)));
  expect(screen.queryByRole('alert', { name: 'Traffic' })).toBeNull();
});

test('on the way in, the planned landing runway is asked about, and another can be chosen', async () => {
  localStorage.clear();
  let tick: PositionCallback = () => undefined;
  const watchPosition = jest.fn((ok: PositionCallback) => { tick = ok; return 1; });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  await settled(<NavigationMode trip={trip} airspaces={[]} reportingPoints={[]} swedenControl={[]} bestGlideKt={73}
    cruiseKt={110} cruiseAltFt={3500} signedIn onClose={jest.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  await waitFor(() => expect(watchPosition).toHaveBeenCalled());
  const at = (lat: number, lon: number, t: number) => act(() => tick({ timestamp: t, coords: { latitude: lat, longitude: lon, altitude: 600, speed: 50, heading: 100, accuracy: 8 } } as GeolocationPosition));
  // Far out: not asked yet.
  at(59.5, 17.2, 1_000_000);
  expect(screen.queryByRole('status', { name: 'Landing runway' })).toBeNull();
  // 7 NM out: no wind reported, so the runway most in line with the way in (east-south-east: 19), joined by the circuit.
  at(59.38, 17.72, 1_060_000);
  const card = await screen.findByRole('status', { name: 'Landing runway' });
  expect(within(card).getByText('Landing RWY 19')).toBeInTheDocument();
  expect(within(card).getByText(/left circuit \(standard; none published, check the chart\), join 45° onto the downwind/)).toBeInTheDocument();
  expect(screen.getByText(/^Next ESSB join DW$/)).toBeInTheDocument();
  fireEvent.click(within(card).getByRole('button', { name: 'Change to 01' }));
  expect(within(screen.getByRole('status', { name: 'Landing runway' })).getByRole('button', { name: 'RWY 01 ✓' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('Landing RWY 01')).toBeInTheDocument();
});

test('airspace borders: blue when controlled, red when restricted, dashed when only active at times', () => {
  expect(airspaceBorder({ type: 'CTR', icaoClass: 'D', activation: null })).toMatchObject({ color: '#1d4ed8', dashArray: undefined });
  expect(airspaceBorder({ type: 'R', icaoClass: null, activation: 'NOTAM' })).toMatchObject({ color: '#dc2626', dashArray: '8 6' });
  expect(airspaceBorder({ type: 'TMZ', icaoClass: 'G', activation: null })).toMatchObject({ color: '#7c3aed' });
});

test('exit flight from the debriefing pack saves the flight and leaves navigation mode', async () => {
  localStorage.clear();
  let tick: PositionCallback = () => undefined;
  const watchPosition = jest.fn((ok: PositionCallback) => { tick = ok; return 1; });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  (saveTrack as jest.Mock).mockReset().mockResolvedValue({ id: 8, name: 'x', startedAt: '', endedAt: '', distanceNm: 1, pointCount: 2 });
  const onClose = jest.fn();
  await settled(<NavigationMode trip={trip} airspaces={[]} reportingPoints={[]} swedenControl={[]} bestGlideKt={73}
    cruiseKt={110} cruiseAltFt={3500} signedIn onClose={onClose}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  const at = (lat: number, t: number) => act(() => tick({ timestamp: t, coords: { latitude: lat, longitude: 16.7, altitude: 600, speed: 50, heading: 0, accuracy: 8 } } as GeolocationPosition));
  await waitFor(() => expect(watchPosition).toHaveBeenCalled());
  at(59.59, 1_000_000);
  at(59.60, 1_060_000);
  fireEvent.click(screen.getByRole('button', { name: 'Close navigation mode' }));
  const end = screen.getByRole('region', { name: 'End flight' });
  fireEvent.click(within(end).getByRole('button', { name: 'Debriefing pack' }));
  const pack = await screen.findByRole('dialog', { name: 'Debriefing pack' });
  expect(within(pack).getByText(/Saves the flight to My flights/)).toBeInTheDocument();
  fireEvent.click(within(pack).getByRole('button', { name: 'Exit flight' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(saveTrack).toHaveBeenCalledTimes(1);
});

test('in flight: fuel against the reserve, and the arrival QNH on the way down', async () => {
  localStorage.clear();
  let tick: PositionCallback = () => undefined;
  const watchPosition = jest.fn((ok: PositionCallback) => { tick = ok; return 1; });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  const withQnh = { ...trip, points: [{ role: 'ARRIVAL', airportCode: 'ESSB', alongTrackNm: 42, station: null, taf: null,
    metar: { station: 'ESSB', raw: 'ESSB 281020Z 24008KT 9999 FEW030 05/01 Q1012', observedAt: '2026-11-28T10:20:00Z', qnhHpa: 1012 } }] } as unknown as RouteWeather;
  await settled(<NavigationMode trip={withQnh} airspaces={[]} reportingPoints={[]} swedenControl={[]} bestGlideKt={73}
    cruiseKt={110} cruiseAltFt={3500} signedIn onClose={jest.fn()}
    fuel={{ liters: 30, litersPerHour: 30, reserveLiters: 22, taxiLiters: 4 }}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  await waitFor(() => expect(watchPosition).toHaveBeenCalled());
  // 5 NM north of Bromma, 97 kt, coming down 600 m a minute.
  const at = (i: number) => act(() => tick({ timestamp: 1_000_000 + i * 10_000,
    coords: { latitude: 59.437 - i * 0.004, longitude: 17.94, altitude: 900 - i * 100, speed: 50, heading: 180, accuracy: 8 } } as GeolocationPosition));
  for (let i = 0; i < 4; i++) at(i);
  // 26 L after taxi against a 22 L reserve at 30 L/h: 8 minutes to the reserve.
  expect(await screen.findByRole('alert', { name: 'Fuel' })).toHaveTextContent(/FUEL: RESERVE IN \d+ MIN/);
  const qnh = await screen.findByRole('status', { name: 'Set QNH' });
  expect(qnh).toHaveTextContent('SET QNH 1012');
  fireEvent.click(within(qnh).getByRole('button', { name: 'Set' }));
  expect(screen.queryByRole('status', { name: 'Set QNH' })).toBeNull();
});

test('the altimeter setting in inHg where the METAR gives it so (the US), not a QNH', async () => {
  localStorage.clear();
  let tick: PositionCallback = () => undefined;
  const watchPosition = jest.fn((ok: PositionCallback) => { tick = ok; return 1; });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  const withAltimeter = { ...trip, points: [{ role: 'ARRIVAL', airportCode: 'ESSB', alongTrackNm: 42, station: null, taf: null,
    metar: { station: 'KLGA', raw: 'KLGA 200051Z 31012KT 10SM FEW250 M03/M14 A3021 RMK AO2', observedAt: '2026-11-28T10:20:00Z', qnhHpa: 1023 } }] } as unknown as RouteWeather;
  await settled(<NavigationMode trip={withAltimeter} airspaces={[]} reportingPoints={[]} swedenControl={[]} bestGlideKt={73}
    cruiseKt={110} cruiseAltFt={3500} signedIn onClose={jest.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  await waitFor(() => expect(watchPosition).toHaveBeenCalled());
  const at = (i: number) => act(() => tick({ timestamp: 1_000_000 + i * 10_000,
    coords: { latitude: 59.437 - i * 0.004, longitude: 17.94, altitude: 900 - i * 100, speed: 50, heading: 180, accuracy: 8 } } as GeolocationPosition));
  for (let i = 0; i < 4; i++) at(i);
  const set = await screen.findByRole('status', { name: 'Set altimeter' });
  expect(set).toHaveTextContent('SET ALTIMETER 30.21 inHg');
  expect(set).not.toHaveTextContent('QNH');
});


test('on final: the arrival METAR wind on the runway', async () => {
  localStorage.clear();
  let tick: PositionCallback = () => undefined;
  const watchPosition = jest.fn((ok: PositionCallback) => { tick = ok; return 1; });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  const withMetar = { ...trip, points: [{ role: 'ARRIVAL', airportCode: 'ESSB', alongTrackNm: 42, station: null, taf: null,
    metar: { station: 'ESSB', raw: 'ESSB 281020Z 24008KT 9999 FEW030 05/01 Q1012', observedAt: '2026-11-28T10:20:00Z',
      windDirTrue: 240, windVariable: false, windKt: 8, gustKt: null, qnhHpa: 1012 } }] } as unknown as RouteWeather;
  await settled(<NavigationMode trip={withMetar} airspaces={[]} reportingPoints={[]} swedenControl={[]} bestGlideKt={73}
    cruiseKt={110} cruiseAltFt={3500} signedIn onClose={jest.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  await waitFor(() => expect(watchPosition).toHaveBeenCalled());
  // Runway 19 (the wind favours it): coming down the extended centreline from the north, 70 kt.
  const at = (i: number, nm: number) => act(() => tick({ timestamp: 1_000_000 + i * 5_000,
    coords: { latitude: 59.3544 + (nm * Math.cos(Math.PI / 18)) / 60, longitude: 17.9417 + (nm * Math.sin(Math.PI / 18)) / (60 * Math.cos((59.35 * Math.PI) / 180)),
      altitude: (900 - i * 30) * 0.3048, speed: 36, heading: 190, accuracy: 8 } } as GeolocationPosition));
  [3, 2.9, 2.8, 2.7].forEach((nm, i) => at(i, nm));
  const bar = await screen.findByRole('status', { name: 'Wind on final' });
  expect(bar).toHaveTextContent('RWY 19 · WIND 240° 8 kt');
  expect(bar).toHaveTextContent('5 kt head · 6 kt cross from the right');
  expect(bar).toHaveTextContent('ESSB METAR 10:20Z');
});

test('the main view: the map or the horizon, the other one in a window if wanted, and the HUD on the map', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  await screen.findByText('DEMO FLIGHT (4× speed)');
  expect(screen.getByRole('button', { name: 'Main view: map' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.queryByTestId('hud')).toBeNull();
  expect(screen.queryByTestId('attitude')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'HUD' }));
  expect(screen.getByTestId('hud')).toBeInTheDocument();
  // The horizon in the window over the map; tapped, it is the main view and the map the window.
  fireEvent.click(screen.getByRole('button', { name: 'Inset: horizon' }));
  expect(screen.getByTestId('attitude')).toBeInTheDocument();
  expect(screen.getAllByTestId('hud')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Horizon: make it the main view' }));
  expect(screen.getByRole('button', { name: 'Main view: horizon' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByTestId('nav-map-window').style.zIndex).toBe('965');
  expect(screen.getByTestId('nav-map-window').style.visibility).toBe('');
  // The tapes are the horizon's own; the map's HUD is not drawn under it.
  expect(screen.getAllByTestId('hud')).toHaveLength(1);
  // Without the window: only the horizon.
  fireEvent.click(screen.getByRole('button', { name: 'Map and display options' }));
  fireEvent.click(screen.getByRole('button', { name: 'Inset: map' }));
  expect(screen.getByTestId('nav-map-window').style.visibility).toBe('hidden');
  expect(screen.queryByRole('button', { name: 'Map: make it the main view' })).toBeNull();
  expect(localStorage.getItem('nav.mainView')).toBe('horizon');
  expect(localStorage.getItem('nav.inset')).toBe('no');
  // The switch: back to the map, with no window now.
  fireEvent.click(screen.getByRole('button', { name: 'Main view: map' }));
  expect(screen.getByTestId('nav-map-window').style.zIndex).toBe('');
  expect(screen.queryByTestId('attitude')).toBeNull();
  expect(screen.getByTestId('hud')).toBeInTheDocument();
});

test('the old HUD setting carries over: the horizon inset becomes the inset', async () => {
  localStorage.setItem('nav.hudMode', 'inset');
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  expect(await screen.findByRole('button', { name: 'Horizon: make it the main view' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'HUD' })).toHaveAttribute('aria-pressed', 'false');
});

test('the demo flight carries on when the planner redraws (e.g. VOX saved with the account)', async () => {
  const ui = () => (
    <NavigationMode trip={{ ...trip }} airspaces={[ctr]} reportingPoints={[]} swedenControl={[]} bestGlideKt={73}
      cruiseKt={110} cruiseAltFt={3500} climb={{ fpm: 600, kt: 75 }} onClose={jest.fn()}/>
  );
  const { rerender } = await settled(ui());
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  const speed = () => Number(screen.getByText('GS kt').nextSibling?.textContent);
  await waitFor(() => expect(speed()).toBeGreaterThanOrEqual(10), { timeout: 4000 });
  await act(async () => { rerender(ui()); });
  expect(speed()).toBeGreaterThanOrEqual(10);
});

test('the map in the inset turns with the track too, and north up stays north up', async () => {
  const w = window as unknown as { ResizeObserver?: unknown };
  const before = w.ResizeObserver;
  w.ResizeObserver = class { observe() { /* sizes are 0 here */ } disconnect() { /* nothing */ } };
  try {
    localStorage.setItem('nav.inset', 'yes');
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Horizon: make it the main view' }));
    const map = screen.getByLabelText('Navigation map');
    expect(map.style.transform).toMatch(/^rotate\(-?[1-9]/);
    expect(map).toHaveClass('nav-track-up');
    // The square that turns is bigger than its window, which cuts it off.
    expect(map.parentElement).toHaveStyle({ overflow: 'hidden' });
    expect(parseFloat(map.style.width)).toBeGreaterThan(parseFloat((map.parentElement as HTMLElement).style.width));
    // With the horizon the main view, track up is in the options (it only turns the inset map).
    if (!screen.queryByRole('button', { name: 'TRK↑' })) fireEvent.click(screen.getByRole('button', { name: /Map and display options/ }));
    fireEvent.click(screen.getByRole('button', { name: 'TRK↑' }));
    expect(map.style.transform).toBe('');
    expect(map).not.toHaveClass('nav-track-up');
  } finally {
    w.ResizeObserver = before;
  }
});

test('the options: hidden and shown with one button (remembered), track up always there, and mute beside them', async () => {
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  const menu = await screen.findByRole('button', { name: 'Map and display options' });
  expect(menu).toHaveAttribute('aria-expanded', 'true'); // a wide screen
  const mute = screen.getByRole('button', { name: 'Mute spoken warnings' });
  expect(mute).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(menu);
  expect(screen.queryByRole('button', { name: 'VRP' })).toBeNull();
  expect(screen.getByRole('button', { name: 'TRK↑' })).toBeInTheDocument();
  expect(menu).toHaveAttribute('aria-expanded', 'false');
  // Muted in one tap with the options closed, and on again the same way.
  fireEvent.click(mute);
  expect(screen.getByRole('button', { name: 'Spoken warnings muted: tap to turn them on' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByTestId('mute'));
  expect(screen.getByRole('button', { name: 'Mute spoken warnings' })).toHaveAttribute('aria-pressed', 'false');
  expect(localStorage.getItem('nav.menuOpen')).toBe('no');
});

test('on a phone the options start hidden', async () => {
  const width = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 390 });
  try {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
    const menu = await screen.findByRole('button', { name: 'Map and display options' });
    expect(menu).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'VRP' })).toBeNull();
    fireEvent.click(menu);
    expect(screen.getByRole('button', { name: 'VRP' })).toBeInTheDocument();
  } finally {
    Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: width });
  }
});

test('over the full horizon the options start hidden each time, and the map keeps its own choice', async () => {
  localStorage.setItem('nav.inset', 'yes');
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  const swap = () => fireEvent.click(screen.getByRole('button', { name: 'Horizon: make it the main view' }));
  await screen.findByRole('button', { name: 'Horizon: make it the main view' });
  expect(screen.getByRole('button', { name: 'VRP' })).toBeInTheDocument();
  swap();
  expect(screen.queryByRole('button', { name: 'VRP' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Map and display options' }));
  // Rows along the top, not a column over the altitude.
  expect(screen.getByRole('group', { name: 'Map and display options' })).toHaveClass('grid');
  fireEvent.click(screen.getByRole('button', { name: 'Map: make it the main view' }));
  expect(screen.getByRole('group', { name: 'Map and display options' })).not.toHaveClass('grid');
  swap();
  expect(screen.queryByRole('button', { name: 'VRP' })).toBeNull();
  expect(localStorage.getItem('nav.menuOpen')).toBeNull();
});

test('the horizon\'s ground: coloured by what it is, or (GND off, remembered) one plain colour', async () => {
  const { Cover } = jest.requireActual('../../lib/landcover') as typeof import('../../lib/landcover');
  mockCover = () => Cover.FOREST;
  localStorage.setItem('nav.mainView', 'horizon');
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Demo flight' }));
  expect(await screen.findByTestId('horizon-ground', {}, { timeout: 5000 })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Map and display options' }));
  const gnd = screen.getByRole('button', { name: 'GND' });
  expect(gnd).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(gnd);
  expect(screen.queryByTestId('horizon-ground')).toBeNull();
  expect(localStorage.getItem('nav.groundCover')).toBe('no');
  expect(screen.getByRole('button', { name: 'GND' })).toHaveAttribute('aria-pressed', 'false');
});

test('low over a lake and coming down: the ditching warning; the emergency page has a field to land in, into wind', async () => {
  // Flat ground at sea level; a lake west of 16.93E, fields east of it.
  let terrainAsked = false;
  mockTerrain = async grid => { terrainAsked = true; return { ...grid, ft: new Array(grid.rows * grid.cols).fill(0) }; };
  const { Cover } = jest.requireActual('../../lib/landcover') as typeof import('../../lib/landcover');
  mockCover = (p: { lon: number }) => (p.lon > 16.93 ? Cover.FIELD : Cover.LAKE);
  let ok: PositionCallback = () => undefined;
  const watchPosition = jest.fn((cb: PositionCallback) => { ok = cb; return 1; });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  const at = (s: number, altM: number) => act(() => {
    ok({ timestamp: 1_000_000 + s * 1000, coords: { latitude: 59.45, longitude: 16.9, altitude: altM, speed: 40, heading: 90, accuracy: 8 } } as GeolocationPosition);
  });
  // 1,500 ft and level: nothing.
  at(0, 457); at(2, 457);
  await waitFor(() => expect(terrainAsked).toBe(true));
  expect(screen.queryByRole('alert', { name: 'Over water' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /EMERGENCY/ }));
  const spots = await screen.findByTestId('landing-spots');
  await waitFor(() => expect(within(spots).getByText(/^1\. Field$/)).toBeInTheDocument());
  expect(within(spots).getAllByText(/land \d{3}° · \d+ m/).length).toBeGreaterThan(0);
  fireEvent.click(within(spots).getAllByRole('button', { name: 'Direct to' })[0]);
  expect(screen.getByText(/^Direct to FIELD$/)).toBeInTheDocument();
  // Down to 250 ft over the lake, descending: ditching.
  at(4, 120); at(6, 76);
  const alert = await screen.findByRole('alert', { name: 'Over water' });
  expect(alert).toHaveTextContent('OVER WATER: DITCHING?');
  expect(alert).toHaveTextContent('Retractable gear UP');
  fireEvent.click(within(alert).getByRole('button', { name: 'Checklist' }));
  const sheet = screen.getByRole('region', { name: 'Emergency' });
  expect(within(sheet).getByText('Ditching')).toBeInTheDocument();
  expect(within(sheet).getByText(/keep it flying as long as possible/)).toBeVisible();
});

test('taxiing at a field with its layout: the airport map only, the horizon back on the takeoff roll', async () => {
  // ESOW's layout as kept on the device, so it's there as navigation starts.
  localStorage.setItem('airportLayout.v1.ESOW', JSON.stringify({ at: Date.now(), v: 2, layout: { ...esowLayout, available: true } }));
  let tick: PositionCallback = () => undefined;
  const at = (speed: number) => act(async () => tick({ timestamp: Date.now(), coords: { latitude: 59.5891, longitude: 16.6279, altitude: 6, speed: speed * 0.5144, heading: 190, accuracy: 5 } } as GeolocationPosition));
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition: jest.fn((ok: PositionCallback) => { tick = ok; return 1; }), clearWatch: jest.fn() } });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  await at(10);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Main view: horizon' })).toBeDisabled());
  expect(screen.getByRole('button', { name: 'Main view: map' })).toHaveAttribute('aria-pressed', 'true');
  await at(42); // between the two: still taxiing
  expect(screen.getByRole('button', { name: 'Main view: horizon' })).toBeDisabled();
  await at(60);
  await waitFor(() => expect(screen.getByRole('button', { name: 'Main view: horizon' })).toBeEnabled());
});

test('before the takeoff: the departure QNH, from the nearest METAR where the field has none', async () => {
  localStorage.clear();
  let tick: PositionCallback = () => undefined;
  const watchPosition = jest.fn((ok: PositionCallback) => { tick = ok; return 1; });
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition, clearWatch: jest.fn() } });
  // Johannesberg (ESSX) has no METAR: Västerås's, 5 NM off.
  const withQnh = { ...trip, points: [{ role: 'DEPARTURE', airportCode: 'ESSX', alongTrackNm: 0, taf: null,
    station: { code: 'ESOW', name: 'Västerås', distanceNm: 5 },
    metar: { station: 'ESOW', raw: 'ESOW 120750Z 33012KT 9999 FEW030 02/M01 Q1008', observedAt: '2026-12-12T07:50:00Z', qnhHpa: 1008 } }] } as unknown as RouteWeather;
  await settled(<NavigationMode trip={withQnh} airspaces={[]} reportingPoints={[]} swedenControl={[]} bestGlideKt={73}
    cruiseKt={110} cruiseAltFt={3500} signedIn onClose={jest.fn()}/>);
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  await waitFor(() => expect(watchPosition).toHaveBeenCalled());
  const at = (i: number, ms: number) => act(() => tick({ timestamp: 1_000_000 + i * 2_000,
    coords: { latitude: 59.58 + i * 0.001, longitude: 16.50, altitude: 20, speed: ms, heading: 50, accuracy: 5 } } as GeolocationPosition));
  at(0, 0);
  const qnh = await screen.findByRole('status', { name: 'Set QNH' });
  expect(qnh).toHaveTextContent('SET QNH 1008');
  expect(qnh).toHaveTextContent('ESOW METAR 07:50Z');
  // The takeoff roll: gone (Set, or airborne).
  for (let i = 1; i < 8; i++) at(i, 30);
  await waitFor(() => expect(screen.queryByRole('status', { name: 'Set QNH' })).toBeNull());
});

test('at the holding point: the way onto the runway, to follow when cleared to line up', async () => {
  localStorage.setItem('airportLayout.v1.ESOW', JSON.stringify({ at: Date.now(), v: 2, layout: { ...esowLayout, available: true } }));
  let tick: PositionCallback = () => undefined;
  let t = Date.now();
  const at = (lat: number, lon: number, kt: number) => act(async () => tick({ timestamp: (t += 2000), coords: { latitude: lat, longitude: lon, altitude: 6, speed: kt * 0.5144, heading: 190, accuracy: 5 } } as GeolocationPosition));
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { watchPosition: jest.fn((ok: PositionCallback) => { tick = ok; return 1; }), clearWatch: jest.fn() } });
  await open();
  fireEvent.click(screen.getByRole('button', { name: 'Start with GPS' }));
  await at(59.5878, 16.6262, 0); // apron 4
  fireEvent.click(await screen.findByRole('button', { name: 'Taxi' }));
  fireEvent.change(await screen.findByLabelText('Taxi clearance'), { target: { value: 'A HP RWY 01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Show the route' }));
  await waitFor(() => expect(screen.getByTestId('taxi-banner')).toBeInTheDocument());
  expect(screen.queryByTestId('taxi-line-up')).toBeNull();
  // At the holding point at the end of A, stopped.
  await at(59.577461, 16.627266, 0);
  await waitFor(() => expect(screen.getByTestId('taxi-banner')).toHaveTextContent('HOLD SHORT · HP RWY 01'));
  expect(screen.getByTestId('taxi-line-up')).toHaveTextContent('then onto RWY 01 when cleared to line up');
  expect(screen.getByTestId('taxi-line-up')).not.toHaveTextContent('intersection');
});

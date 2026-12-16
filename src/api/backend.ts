import { authFetch, session, type SessionUser, type UserSettings } from './session';
import { noiseAirspaces } from '../lib/noiseAreas';
import { localReportingPointsOf, withLocalReportingPoints } from '../lib/localReportingPoints';
import type {
  AirframeImportRequest,
  AirframeView,
  ClubSelectionRequest,
  ClubView,
  GenericTypeView,
  ImportPreviewResponse,
  ImportResult,
  StandardTypeResponse,
} from '../types/airframeImport';
import type {
  AdminAccess,
  ClubRole,
  InviteRequest,
  InviteResponse,
  MemberView,
  PasswordLinkResponse,
  UsageStats,
} from '../types/admin';
import type { AerodromeInfo, AirportInfo, NotamBulletin, AirspaceView, MapArea, NearbyAirport, PointInfo, RouteWeather, SavedRoute, SharedRoute } from '../types/route';
import type { RouteAltitudes } from '../lib/route';
import type { ClubName, MyClub } from '../types/profile';
import type { ChangeView, ClubAircraft, EditPreviewResponse } from '../types/clubAircraft';
import type { AirportLayout } from '../lib/airportLayout';
import type { BlockTimes } from '../lib/blockTimes';

// The backend's address: set at build time for production, from .env.development for npm start.
// Empty = same origin.
const API_BASE = process.env.REACT_APP_API_URL ?? '';

export class ApiError extends Error {
  constructor(public readonly status: number, message: string, public readonly body: unknown) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit, onHeaders?: (headers: Headers) => void): Promise<T> {
  let response: Response;
  try {
    // Sends the access token when signed in; see session.ts.
    response = await authFetch(`${API_BASE}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch {
    throw new ApiError(0, 'Could not reach the aircraft database. Check your connection and try again.', null);
  }
  if (response.headers) onHeaders?.(response.headers);
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!response.ok) {
    const message = (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string')
      ? body.message
      : `Request failed (${response.status})`;
    throw new ApiError(response.status, message, body);
  }
  return body as T;
}

/** Counts a use (lib/usage), signed in or not. */
export async function postUsage(event: string, platform: string): Promise<void> {
  await request<void>('/api/usage', { method: 'POST', body: JSON.stringify({ event, platform }) });
}

/** Standard values for a model; null when none is known or could be suggested. */
export async function fetchStandard(code: string, name?: string): Promise<StandardTypeResponse | null> {
  const params = new URLSearchParams({ code });
  if (name) params.set('name', name);
  try {
    return await request<StandardTypeResponse>(`/api/aircraft-types/standard?${params}`);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

export function previewImport(body: AirframeImportRequest): Promise<ImportPreviewResponse> {
  return request<ImportPreviewResponse>('/api/airframe-imports/preview', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/** Throws ApiError 422 (body: UnacknowledgedAlertsBody) if an alert was not acknowledged. */
export function confirmImport(body: AirframeImportRequest): Promise<ImportResult> {
  return request<ImportResult>('/api/airframe-imports', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/**
 * The signed-in user's own aircraft and chosen club aircraft; signed out, every club's aircraft.
 * With a club code (a club link, ?club=vfk): just that club's aircraft, for anyone.
 */
export function fetchAirframes(club?: string | null): Promise<AirframeView[]> {
  return request<AirframeView[]>(club ? `/api/airframes?${new URLSearchParams({ club })}` : '/api/airframes');
}

export interface MapStatus {
  /** False when the server has no openAIP key: the map then shows the route only. */
  airspace: boolean;
  minZoom: number;
  maxZoom: number;
  /** The self-hosted base map (vector tiles), when the server has one: its zooms and [west, south, east, north]. */
  basemap?: { minZoom: number; maxZoom: number; bounds: [number, number, number, number] };
}

/** Whether the route map's airspace overlay is available. Public. */
export function fetchMapStatus(): Promise<MapStatus> {
  return request<MapStatus>('/api/map/status');
}

/** The airspaces near a route (departure, waypoints, arrival in order). Public. */
/**
 * Bumped when the airspace answers change shape: browsers keep them for an hour, and an answer
 * from before frequencies existed crashed the new code (2026-11-24).
 */
const AIRSPACE_API_VERSION = '3';

/** Missing lists as empty, so an answer from an older backend can't break the page. */
function normalizeAirspace(a: AirspaceView): AirspaceView {
  return { ...a, frequencies: Array.isArray(a.frequencies) ? a.frequencies : [], polygon: Array.isArray(a.polygon) ? a.polygon : [] };
}

const fetchedAt = new WeakMap<AirspaceView[], number>();

/** When the server gave this list (its Date header), so an answer kept offline shows its own age. */
export const airspacesFetchedAt = (list: AirspaceView[] | null | undefined): number | null => (list && fetchedAt.get(list)) ?? null;

export async function fetchAirspacesAlong(points: Array<{ lat: number; lon: number }>): Promise<AirspaceView[]> {
  const route = points.map(p => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join(';');
  let date: number | null = null;
  const list = await request<AirspaceView[]>(`/api/map/airspaces?${new URLSearchParams({ route, v: AIRSPACE_API_VERSION })}`,
    undefined, h => { const d = Date.parse(h?.get('Date') ?? ''); date = Number.isFinite(d) ? d : null; });
  // The AIP's noise-sensitive areas aren't in openAIP: added here, so every map and check has them.
  const out = [...(Array.isArray(list) ? list.map(normalizeAirspace) : []), ...noiseAirspaces(points)];
  fetchedAt.set(out, date ?? Date.now());
  return out;
}

/** The Swedish VFR NOTAMs (LFV's bulletin, parsed; renewed every 30 minutes). Public. */
export function fetchNotams(): Promise<NotamBulletin> {
  return request<NotamBulletin>('/api/map/notams');
}

/**
 * NOTAMs outside Sweden: the airports' and those near the route (the FAA's NOTAM Management Service,
 * and autorouter's Eurocontrol EAD for European airports, whichever the server has). Public; 503 when none.
 */
export function fetchRouteNotams(airports: string[], route: Array<{ lat: number; lon: number }> = []): Promise<NotamBulletin> {
  const path = route.slice(0, 40).map(p => `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`).join(';');
  return request<NotamBulletin>(`/api/map/notams/route?airports=${encodeURIComponent(airports.join(','))}${path ? `&route=${encodeURIComponent(path)}` : ''}`);
}

/**
 * Data the app keeps a copy of (local data, Sweden's obstacles), asked for with the version it has:
 * null when that's still the newest (204), else the file. Public; not through the route-data cache.
 */
export async function fetchKept<T>(path: string, have: string): Promise<T | null> {
  const res = await fetch(`${API_BASE}${path}?${new URLSearchParams({ have })}`);
  if (res.status === 204) return null;
  if (!res.ok) throw new ApiError(res.status, `Could not load ${path}`, null);
  return (await res.json()) as T;
}

/** An aerodrome's circuits and visual reporting points, with a field's own way in and out added. Public. */
export async function fetchAerodrome(code: string): Promise<AerodromeInfo> {
  const info = await request<AerodromeInfo>(`/api/map/aerodrome/${encodeURIComponent(code)}`);
  return info ? withLocalReportingPoints({ ...info, code: info.code ?? code, reportingPoints: Array.isArray(info.reportingPoints) ? info.reportingPoints : [] }) : info;
}

/** An aerodrome's runways, taxiways, aprons and holding positions (OpenStreetMap). Public. */
export function fetchAirportLayout(code: string): Promise<AirportLayout> {
  return request<AirportLayout>(`/api/airports/${encodeURIComponent(code)}/layout`);
}

/** The signed-in user as the server has it now (settings and choices made on other devices). */
export async function fetchMe(): Promise<SessionUser> {
  const user = await request<SessionUser>('/api/users/me');
  session.updateUser(user);
  return user;
}

/** The user's yes or no to news by email. */
export async function chooseMarketing(optIn: boolean): Promise<SessionUser> {
  const user = await request<SessionUser>('/api/users/me/marketing', { method: 'PUT', body: JSON.stringify({ optIn }) });
  session.updateUser(user);
  return user;
}

/** Keeps the app's settings with the account (replaced whole). */
export async function saveSettings(settings: UserSettings): Promise<SessionUser> {
  const user = await request<SessionUser>('/api/users/me/settings', { method: 'PUT', body: JSON.stringify({ settings }) });
  session.updateUser(user);
  return user;
}

/** The signed-in user accepts the navigation mode's terms; the account (and this device) keeps it. */
export async function acceptNavTerms(version: number): Promise<SessionUser> {
  const user = await request<SessionUser>('/api/users/me/nav-terms', { method: 'POST', body: JSON.stringify({ version }) });
  session.updateUser(user);
  return user;
}

/** A flight the navigation mode recorded (signed in): stored without its points. */
export interface FlightTrack {
  id: number;
  name: string;
  startedAt: string;
  endedAt: string;
  distanceNm: number;
  pointCount: number;
  /** The logged times (off block, takeoff, landing, on block), when the navigation mode worked them out. */
  times?: BlockTimes | null;
}

export interface TrackPoint { lat: number; lon: number; altFt: number | null; at: number }

export function saveTrack(name: string, points: TrackPoint[], times?: BlockTimes | null): Promise<FlightTrack> {
  return request<FlightTrack>('/api/tracks', { method: 'POST', body: JSON.stringify({ name, points, times: times ?? null }) });
}

/** Feedback on the app (POST /api/feedback), signed in or not; the track only if the pilot chose to send it. */
export type FeedbackIssue = 'map' | 'horizon' | 'warnings' | 'taxi' | 'weather' | 'gps' | 'other' | 'wb' | 'planning' | 'navigation';
export interface FeedbackRequest {
  rating: 'good' | 'bad' | null; issues: FeedbackIssue[]; message: string | null; platform: string;
  appVersion: string | null; flightName: string | null; demo: boolean; track: TrackPoint[] | null;
}
export function sendFeedback(feedback: FeedbackRequest): Promise<{ id: number }> {
  return request<{ id: number }>('/api/feedback', { method: 'POST', body: JSON.stringify(feedback) });
}

/** The site admins' list of feedback (newest first). */
export interface FeedbackView {
  id: number; createdAt: string; from: string | null; rating: 'good' | 'bad' | null; issues: FeedbackIssue[]; message: string | null;
  platform: string; appVersion: string | null; flightName: string | null; demo: boolean; trackPoints: number;
}
export function listFeedback(): Promise<FeedbackView[]> {
  return request<FeedbackView[]>('/api/admin/feedback');
}
export function deleteFeedback(id: number): Promise<void> {
  return request<void>(`/api/admin/feedback/${id}`, { method: 'DELETE' });
}
export async function downloadFeedbackTrack(id: number): Promise<void> {
  const res = await authFetch(`${API_BASE}/api/admin/feedback/${id}/kml`);
  if (!res.ok) throw new ApiError(res.status, 'Could not download the track.', null);
  const { saveFile } = await import('../lib/share');
  await saveFile(`feedback-${id}.kml`, await res.text(), 'application/vnd.google-earth.kml+xml');
}

/** One GPS fix as the emergency track keeps it (every fix, unlike a saved flight's trail). */
export interface EmergencyPoint {
  lat: number; lon: number; altFt: number | null; speedKt: number | null; trackDeg: number | null;
  vsFpm: number | null; accuracyM: number | null;
  /** ms since the epoch. */
  at: number;
}

/** Something the pilot did or saw on the emergency page, e.g. EMERGENCY_OPENED, DIRECT_TO, WARNING. */
export interface EmergencyEvent { at: number; kind: string; detail?: string | null }

export interface EmergencyTrack {
  id: number; registration: string | null; startedAt: string; lastPointAt: string | null; endedAt: string | null;
  pointCount: number; deleteAfter: string; held: boolean;
}

/** Starts the flight's emergency track, or finds it again (the same flight id). */
export function startEmergencyTrack(clientFlightId: string, registration: string | null): Promise<EmergencyTrack> {
  return request<EmergencyTrack>('/api/emergency-tracks', { method: 'POST', body: JSON.stringify({ clientFlightId, registration }) });
}

export function sendEmergencyBatch(id: number, points: EmergencyPoint[], events: EmergencyEvent[]): Promise<{ pointCount: number }> {
  return request<{ pointCount: number }>(`/api/emergency-tracks/${id}/batches`, { method: 'POST', body: JSON.stringify({ points, events }) });
}

export function endEmergencyTrack(id: number): Promise<EmergencyTrack> {
  return request<EmergencyTrack>(`/api/emergency-tracks/${id}/end`, { method: 'POST' });
}

export function listTracks(): Promise<FlightTrack[]> {
  return request<FlightTrack[]>('/api/tracks');
}

export async function deleteTrack(id: number): Promise<void> {
  await request<void>(`/api/tracks/${id}`, { method: 'DELETE' });
}

/** Saves the flight's KML (for Google Earth) to the device. */
export async function downloadTrackKml(id: number): Promise<void> {
  const res = await authFetch(`${API_BASE}/api/tracks/${id}/kml`);
  if (!res.ok) throw new ApiError(res.status, 'Could not download the flight.', null);
  const name = /filename="?([^";]+)"?/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? `flight-${id}.kml`;
  // A download in the browser, the share sheet in the app.
  const { saveFile } = await import('../lib/share');
  await saveFile(name, await res.text(), 'application/vnd.google-earth.kml+xml');
}

export function listEmergencyTracks(): Promise<EmergencyTrack[]> {
  return request<EmergencyTrack[]>('/api/emergency-tracks');
}

export async function deleteEmergencyTrack(id: number): Promise<void> {
  await request<void>(`/api/emergency-tracks/${id}`, { method: 'DELETE' });
}

/** An emergency track as KML (Google Earth, its events marked) or CSV (every fix and event). */
export async function downloadEmergencyTrack(id: number, format: 'kml' | 'csv'): Promise<void> {
  const res = await authFetch(`${API_BASE}/api/emergency-tracks/${id}/${format}`);
  if (res.status === 204) throw new ApiError(204, 'This track has no positions yet.', null);
  if (!res.ok) throw new ApiError(res.status, 'Could not download the track.', null);
  const name = /filename="?([^";]+)"?/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? `emergency-track-${id}.${format}`;
  const { saveFile } = await import('../lib/share');
  await saveFile(name, await res.text(), format === 'kml' ? 'application/vnd.google-earth.kml+xml' : 'text/csv');
}

/** The airports in a part of the map (at most 5° north to south) and their reporting points. Public. */
export async function fetchMapArea(south: number, west: number, north: number, east: number): Promise<MapArea> {
  const f = (n: number) => n.toFixed(2);
  const area = await request<MapArea>(`/api/map/area?${new URLSearchParams({ south: f(south), west: f(west), north: f(north), east: f(east) })}`);
  const airports = Array.isArray(area.airports) ? area.airports : [];
  const points = Array.isArray(area.reportingPoints) ? area.reportingPoints : [];
  const local = localReportingPointsOf(airports.map(a => a.code)).filter(p => !points.some(q => q.airport === p.airport && q.name.toUpperCase() === p.name));
  return {
    airports,
    reportingPoints: [...points, ...local],
    complete: area.complete !== false,
    reportingPointsAvailable: !!area.reportingPointsAvailable,
  };
}

/**
 * The obstacles in a cell of the map (its south-west corner), outside Sweden: [lat, lon, top ft,
 * height ft, type, name, basis]. Always the whole cell; 503 while the server loads its countries. Public.
 */
export function fetchObstacleCell(south: number, west: number): Promise<Array<[number, number, number, number, string, string, string]>> {
  return request(`/api/map/obstacles/${south}/${west}`);
}

/** The airspaces above a point and the nearest airports' frequencies. Public. */
export async function fetchPointInfo(lat: number, lon: number): Promise<PointInfo> {
  const info = await request<PointInfo>(`/api/map/here?${new URLSearchParams({ lat: lat.toFixed(4), lon: lon.toFixed(4), v: AIRSPACE_API_VERSION })}`);
  return {
    ...info,
    airspaces: (info.airspaces ?? []).map(normalizeAirspace),
    airports: (info.airports ?? []).map(a => ({ ...a, frequencies: Array.isArray(a.frequencies) ? a.frequencies : [] })),
  };
}

/** Leaflet URL template for the airspace overlay (openAIP, proxied by the backend). */
export const AIRSPACE_TILE_URL = `${API_BASE}/api/map/airspace/{z}/{x}/{y}.png`;
/** The self-hosted base map's vector tiles (see MapStatus.basemap). */
export const BASEMAP_TILE_URL = `${API_BASE}/api/map/base/{z}/{x}/{y}.mvt`;

/** The generic version of each model. Public. */
export function fetchGenericTypes(): Promise<GenericTypeView[]> {
  return request<GenericTypeView[]>('/api/aircraft-types/generic');
}

/** Clubs and which of their aircraft the signed-in user shows. */
export function fetchClubs(): Promise<ClubView[]> {
  return request<ClubView[]>('/api/clubs');
}

/** Replaces the signed-in user's club selection; returns the updated clubs. */
export function saveClubSelection(body: ClubSelectionRequest): Promise<ClubView[]> {
  return request<ClubView[]>('/api/clubs/selection', { method: 'PUT', body: JSON.stringify(body) });
}

/** Airports by code, name or town. Public. */
export function searchAirports(query: string): Promise<AirportInfo[]> {
  return request<AirportInfo[]>(`/api/airports?${new URLSearchParams({ q: query })}`);
}

/** Airports or ICAO positions (5930N01700E) by code; unknown ones are left out. */
export function lookupAirports(codes: string[]): Promise<AirportInfo[]> {
  return request<AirportInfo[]>(`/api/airports/lookup?${new URLSearchParams({ codes: codes.join(',') })}`);
}

/** Every airfield within `nm` of a route (at most 30), nearest the route first, with runways. Public. */
export async function fetchAirportsAlong(points: Array<{ lat: number; lon: number }>, nm = 25): Promise<AirportInfo[]> {
  const route = points.map(p => `${p.lat.toFixed(4)},${p.lon.toFixed(4)}`).join(';');
  const list = await request<AirportInfo[]>(`/api/airports/along?${new URLSearchParams({ route, nm: String(nm) })}`);
  return Array.isArray(list) ? list.map(a => ({ ...a, runways: Array.isArray(a.runways) ? a.runways : [] })) : [];
}

export function nearestAirports(lat: number, lon: number): Promise<NearbyAirport[]> {
  return request<NearbyAirport[]>(`/api/airports/nearest?${new URLSearchParams({ lat: String(lat), lon: String(lon) })}`);
}

/** METAR/TAF for departure, waypoints, arrival and stations about every 100 NM along each leg. Public. */
export function fetchRouteWeather(from: string, to: string, via: string[] = []): Promise<RouteWeather> {
  const params = new URLSearchParams({ from, to });
  if (via.length > 0) params.set('via', via.join(','));
  return request<RouteWeather>(`/api/weather/route?${params}`);
}

/** The signed-in user's saved routes. */
export function listRoutes(): Promise<SavedRoute[]> {
  return request<SavedRoute[]>('/api/routes');
}

/** With the cruise altitude and the altitude changes, when given. */
export function createRoute(name: string, airports: string[], altitudes?: RouteAltitudes): Promise<SavedRoute> {
  return request<SavedRoute>('/api/routes', { method: 'POST', body: JSON.stringify({ name, airports, ...altitudes }) });
}

export function updateRoute(id: number, name: string, airports: string[], altitudes?: RouteAltitudes): Promise<SavedRoute> {
  return request<SavedRoute>(`/api/routes/${id}`, { method: 'PUT', body: JSON.stringify({ name, airports, ...altitudes }) });
}

export function deleteRoute(id: number): Promise<void> {
  return request<void>(`/api/routes/${id}`, { method: 'DELETE' });
}

/** Turns on the share link (keeps an existing one). */
export function shareRoute(id: number): Promise<SavedRoute> {
  return request<SavedRoute>(`/api/routes/${id}/share`, { method: 'POST' });
}

/** Turns the share link off; it stops working. */
export function unshareRoute(id: number): Promise<SavedRoute> {
  return request<SavedRoute>(`/api/routes/${id}/share`, { method: 'DELETE' });
}

/** A route shared by link. Public. */
export function fetchSharedRoute(token: string): Promise<SharedRoute> {
  return request<SharedRoute>(`/api/shared-routes/${encodeURIComponent(token)}`);
}

/** A member of a group flight; the position null until one is sent, or when too old to show (15 min). */
export interface GroupMember {
  callSign: string;
  me: boolean;
  lat: number | null;
  lon: number | null;
  altFt: number | null;
  trackDeg: number | null;
  gsKt: number | null;
  positionAt: string | null;
}

/** A group flight: the members (with positions) only for a member. */
export interface GroupFlight {
  code: string;
  name: string | null;
  createdBy: string | null;
  expiresAt: string;
  memberCount: number;
  member: boolean;
  members: GroupMember[];
}

const groupPath = (code: string) => `/api/group-flights/${encodeURIComponent(code)}`;

export function createGroupFlight(name: string | null, callSign: string): Promise<GroupFlight> {
  return request<GroupFlight>('/api/group-flights', { method: 'POST', body: JSON.stringify({ name, callSign }) });
}

export function fetchGroupFlight(code: string): Promise<GroupFlight> {
  return request<GroupFlight>(groupPath(code));
}

export function joinGroupFlight(code: string, callSign: string): Promise<GroupFlight> {
  return request<GroupFlight>(`${groupPath(code)}/members`, { method: 'POST', body: JSON.stringify({ callSign }) });
}

/** Where we are; the group back, with the others. */
export function sendGroupPosition(code: string, p: { lat: number; lon: number; altFt: number | null; trackDeg: number | null; gsKt: number | null; at: number }): Promise<GroupFlight> {
  return request<GroupFlight>(`${groupPath(code)}/position`, { method: 'POST', body: JSON.stringify(p) });
}

export function leaveGroupFlight(code: string): Promise<void> {
  return request<void>(`${groupPath(code)}/members/me`, { method: 'DELETE' });
}

/** What the signed-in user may administer (nothing, for most). */
export function fetchAdminAccess(): Promise<AdminAccess> {
  return request<AdminAccess>('/api/admin/access');
}

/** Members the signed-in admin manages, optionally searched and/or of one club. */
/** Site admins: how much the planner and navigation are used. */
export function fetchUsageStats(): Promise<UsageStats> {
  return request<UsageStats>('/api/admin/usage');
}

export function listMembers(query?: string, clubId?: number): Promise<MemberView[]> {
  const params = new URLSearchParams();
  if (query?.trim()) params.set('q', query.trim());
  if (clubId !== undefined) params.set('clubId', String(clubId));
  const qs = params.toString();
  return request<MemberView[]>(`/api/admin/users${qs ? `?${qs}` : ''}`);
}

export function inviteMember(body: InviteRequest): Promise<InviteResponse> {
  return request<InviteResponse>('/api/admin/invites', { method: 'POST', body: JSON.stringify(body) });
}

/** A password reset link, or the invite again for someone who never finished signing up. */
export function sendPasswordLink(userId: number): Promise<PasswordLinkResponse> {
  return request<PasswordLinkResponse>(`/api/admin/users/${userId}/password-link`, { method: 'POST' });
}

export function setMemberDisabled(userId: number, disabled: boolean): Promise<MemberView> {
  return request<MemberView>(`/api/admin/users/${userId}/${disabled ? 'disable' : 'enable'}`, { method: 'POST' });
}

export async function deleteMember(userId: number): Promise<void> {
  await request<void>(`/api/admin/users/${userId}`, { method: 'DELETE' });
}

/** Adds to the club or changes the role there (site admins). */
export function setClubRole(clubId: number, userId: number, role: ClubRole): Promise<MemberView> {
  return request<MemberView>(`/api/admin/clubs/${clubId}/members/${userId}`, {
    method: 'PUT',
    body: JSON.stringify({ role }),
  });
}

export function removeFromClub(clubId: number, userId: number): Promise<MemberView> {
  return request<MemberView>(`/api/admin/clubs/${clubId}/members/${userId}`, { method: 'DELETE' });
}

/** Every club, with the signed-in user's role in each (null when not a member). */
export function fetchMyClubs(): Promise<MyClub[]> {
  return request<MyClub[]>('/api/users/me/clubs');
}

/** Joins as a member; also shows the club's aircraft unless the user already chose some. */
export function joinClub(clubId: number): Promise<MyClub[]> {
  return request<MyClub[]>(`/api/users/me/clubs/${clubId}`, { method: 'PUT' });
}

export function leaveClub(clubId: number): Promise<MyClub[]> {
  return request<MyClub[]>(`/api/users/me/clubs/${clubId}`, { method: 'DELETE' });
}

/** Club names for the registration form. Public; an empty list if they can't be loaded. */
export async function fetchClubNames(): Promise<ClubName[]> {
  try {
    return await request<ClubName[]>('/api/auth/clubs');
  } catch {
    return [];
  }
}

/** A club's aircraft, for its admins. */
export function listClubAircraft(clubId: number): Promise<ClubAircraft[]> {
  return request<ClubAircraft[]>(`/api/admin/clubs/${clubId}/aircraft`);
}

/** Adds an aircraft to the club; 422 until every alert is acknowledged, 409 for a registration in use. */
export function addClubAircraft(clubId: number, body: AirframeImportRequest): Promise<ImportResult> {
  return request<ImportResult>(`/api/admin/clubs/${clubId}/aircraft`, { method: 'POST', body: JSON.stringify(body) });
}

/** What an edit would change, and how the new values compare with the standard. */
export function previewClubAircraftEdit(clubId: number, airframeId: number, body: AirframeImportRequest): Promise<EditPreviewResponse> {
  return request<EditPreviewResponse>(`/api/admin/clubs/${clubId}/aircraft/${airframeId}/preview`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function updateClubAircraft(clubId: number, airframeId: number, body: AirframeImportRequest): Promise<ImportResult> {
  return request<ImportResult>(`/api/admin/clubs/${clubId}/aircraft/${airframeId}`, { method: 'PUT', body: JSON.stringify(body) });
}

export async function removeClubAircraft(clubId: number, airframeId: number): Promise<void> {
  await request<void>(`/api/admin/clubs/${clubId}/aircraft/${airframeId}`, { method: 'DELETE' });
}

/** The club's aircraft change log, newest first. */
export function listClubAircraftChanges(clubId: number): Promise<ChangeView[]> {
  return request<ChangeView[]>(`/api/admin/clubs/${clubId}/aircraft-changes`);
}

/** An aircraft near the pilot (ADS-B, adsb.lol): see the backend's TrafficView. */
export interface Traffic {
  hex: string;
  callsign: string | null;
  registration: string | null;
  type: string | null;
  lat: number;
  lon: number;
  /** True altitude, ft MSL; null on the ground or unknown. */
  altFt: number | null;
  altFromPressure: boolean;
  onGround: boolean;
  gsKt: number | null;
  trackDeg: number | null;
  vsFpm: number | null;
  seenS: number;
}

/** The traffic within `nm` of a point (signed in). */
export function fetchTraffic(lat: number, lon: number, nm = 10): Promise<Traffic[]> {
  return request<Traffic[]>(`/api/traffic?${new URLSearchParams({ lat: lat.toFixed(3), lon: lon.toFixed(3), nm: String(nm) })}`)
    .then(list => (Array.isArray(list) ? list : []));
}

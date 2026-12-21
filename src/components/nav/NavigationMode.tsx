import React from 'react';
import { noiseLayer } from '../route/noiseLayer';
import { useTheme } from '../../context/theme-provider';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Cloud, CloudAlert, CloudDownload, CloudOff, Crosshair, FlaskConical, Layers, Navigation, Plane, Play, Radio, Signpost, Timer, TriangleAlert, Users, Volume2, VolumeX, X } from 'lucide-react';
import {
  acceptNavTerms, AIRSPACE_TILE_URL, airspacesFetchedAt as fetchedAtOf, ApiError, BASEMAP_TILE_URL, endEmergencyTrack, fetchAirportsAlong,
  fetchMapArea, fetchMapStatus, fetchTraffic, type MapStatus, saveTrack, sendEmergencyBatch, startEmergencyTrack,
  type Traffic, type TrackPoint,
} from '../../api/backend';
import { clearFlightId, type EmergencyApi, type EmergencyState, EmergencyUploader, flightIdFor } from '../../lib/emergencyUpload';
import { clearTrack, loadTrack, storeTrack, thinned, trackName, trackStats } from '../../lib/flightTrack';
import { type BlockLog, blockTimesOf, clearBlockLog, finishBlockLog, loadBlockLog, newBlockLog, nextBlockLog, storeBlockLog, utcTime } from '../../lib/blockTimes';
import { flightKml, kmlFileName } from '../../lib/kml';
import { saveFile } from '../../lib/share';
import DebriefPack, { TimesTable } from './DebriefPack';
import { clearNavSession, type NavSession, saveNavSession, updateNavSession } from '../../lib/navSession';
import { AIRAC_DAYS, acceptedHere, dataAgeDays, markAcceptedHere, NAV_TERMS, NAV_TERMS_VERSION } from '../../lib/navTerms';
import { useAuth } from '../../api/useAuth';
import { fixesAiracText, fixesIn, fixesNear, fixesOutOfDate } from '../../lib/swedenFixes';
import { directRoute, type DtoPoint } from '../../lib/directTo';
import DirectToSearch from './DirectToSearch';
import TaxiClearance from './TaxiClearance';
import { arrivalApron, demoClearance, demoParking, lineUp, parseClearance, taxiProgress, taxiRoute, taxiSeen, type TaxiRoute } from '../../lib/taxiRoute';
import { NAVAIDS, navaidPopup, navaidsAiracText, navaidsNear, navaidsOutOfDate, navaidSvg, navaidText } from '../../lib/swedenNavaids';
import { labelsByZoom } from '../../lib/mapLabels';
import { useEmergencyTrack, useVoiceWarnings } from '../../lib/settings';
import { AIRSPACE_MAX_ZOOM, basemapCovers, canKeepOffline, keepOffline, offlineUrls, type OfflineProgress } from '../../lib/offlineMap';
import type { AirportInfo, AirspaceView, RouteWeather } from '../../types/route';
import type { RouteReportingPoint } from '../../lib/useRouteWeather';
import { type SwedenControlLeg, swedenControlAt, swedenControlText } from '../../lib/swedenControl';
import { atisAndGround, contactFrequencies, frequencyText } from '../../lib/frequencies';
import { adviceFor, crossingsAlong } from '../../lib/airspace';
import { routeLabels } from '../../lib/routePoint';
import type { RoutePosition } from '../../lib/openMeteo';
import { GENERIC_EMERGENCY_CHECKLIST, MAYDAY_CALL } from '../../lib/emergencyChecklist';
import { fullScreen, isNative, keepScreenOn, vibrateWarning, watchPosition } from '../../lib/native';
import { cachedTileLayer } from '../../lib/tileCache';
import { newOwnship, nextOwnship, relativeAltText, TRAFFIC_ALERT_FT, TRAFFIC_RANGE_NM, trafficName, trafficNear, withoutOwnship } from '../../lib/traffic';
import { ageText, newGroupPairing, nextGroupPairing, othersNear, relativeHundreds, useActiveGroup, withTrafficPositions } from '../../lib/groupFlight';
import { useGroupPositions } from '../../lib/useGroupPositions';
import { departureClimbLabel, DEPARTURE_TURN_FT, runwayEndFor } from '../../lib/departure';
import { useDeparturePlan } from '../../lib/useDeparturePlan';
import Hud from './Hud';
import { attitudeScale, LiveAttitude, type HorizonPicture, type LiveFix } from './Attitude';
import { finalWind, onFinal, runwayWindCheck, windRose } from '../../lib/wind';
import WindRose from './WindRose';
import { landingOn, shortOfThreshold } from '../../lib/landingObstacles';
import { fetchAirspacesRetrying } from '../../lib/useAirspaces';
import { surfaceWords } from '../../lib/runwaySurface';
import { useGroundNear } from '../../lib/useGroundNear';
import { countUse } from '../../lib/usage';
import { courseDeg } from '../../lib/openMeteo';
import { nextBearing, TRACK_UP_AT, trackUpFrame } from '../../lib/trackUp';
import { bankFor, headingFromWind, metarWind, nextTurn, pathAngle, type TurnState } from '../../lib/hud';
import { type AirportLayout, keepLoadingLayouts } from '../../lib/airportLayout';
import { addLayoutPanes, drawAirportLayouts } from './airportLayer';
import { loadAerodrome, useArrivalPlan } from '../../lib/useArrivalPlan';
import { type FiledPlan, loadFiledPlan, storeFiledPlan } from '../../lib/icaoFlightPlan';
import { type Clip, clockClip, digitClips, hush, inMinutesClip, say, toSay, unlockVoice } from '../../lib/voice';
import { callDue, daylightWarning, isAfterSunset, floorAhead, type FuelPlan, FUEL_WARN_MIN, fuelState, PUMP_OFF_AFTER_MS, QNH_NM, tankSwitchDue } from '../../lib/flightWarnings';
import { airportMapNow, type ApproachWatch, newApproachWatch, overRunway, runwayZoom, watchApproach } from '../../lib/airportPhase';
import { type ArrivalPoint, circuitAltitude, circuitNext, circuitPattern, isControlledField, runwayAlong, STANDARD_CIRCUIT_AGL_FT } from '../../lib/arrival';
import RouteProfileChart from '../route/RouteProfileChart';
import { useObstacles } from '../../lib/worldObstacles';
import { heightText, heightUnknown, obstacleKey, OBSTACLE_AHEAD_NM, OBSTACLE_MARGIN_FT, obstacleAhead, obstacleKind, obstaclePopup, obstaclesAlong, obstacleSvg, obstacleText } from '../../lib/obstacles';
import {
  activeLeg, airspacesHere, ARRIVAL_MARGIN_FT, bearingDistance, DEFAULT_GLIDE_RATIO, eteText, finely, type Fix, fixFrom, offRoute,
  areaAround, demoRolloutNm, demoStart, demoStep, glideRangeNm, isControlled, nearestAirfields, NEXT_AIRSPACE_NM, nextAirspace, pad3, pointAhead, positionAlong,
  airspaceSummary, restrictedAhead, roundedRoute, routeLengthNm, turnRadiusNm,
} from '../../lib/navigation';
import { toMagnetic, variationAt } from '../../lib/enroute';
import { distanceNm, type Forecast, forecastAt, fromOf, snowNow, speedOf, type Wind, windNow } from '../../lib/openMeteo';
import { CAUTION_AGL_FT, groundEstimate, LOW_AGL_FT } from '../../lib/heightAboveGround';
import { flightEnded } from '../../lib/feedbackPrompt';
import { terrainProfile, type TerrainPoint } from '../../lib/terrainProfile';
import { altimeterSetting } from '../../lib/altimeter';
import { alongRunway, endAlong, type HorizonRunway, horizonRunwayOf, runwayAxis, runwayPicture, touchdownZoneEndM, WIND_SHOWN_KT } from '../../lib/horizonRunway';
import { flightDirector, verticalPlan } from '../../lib/flightDirector';
import { fetchTerrain, glideArea, NEAR_FIELD_NM, type GlideInput, headingFor, reachesField, terrainAlert, terrainAt, type TerrainGrid, terrainGridFor, turnTo } from '../../lib/glide';
import { Cover, useCover } from '../../lib/landcover';
import { DITCHING_AGL_FT, DITCHING_CHECKLIST, ICE_NOTES, iceSeason, type LandingSpot, landingSpots, spotName } from '../../lib/landingSpots';
import { groundFarNm, groundPicture, linesSeen, obstaclesSeen, trafficSeen, waypointSeen, WINTER_SNOW_M } from '../../lib/horizonScene';

export interface NavigationModeProps {
  /** The planned flight; null flies without a route (GPS only): everything around the aircraft instead. */
  trip: RouteWeather | null;
  airspaces: AirspaceView[] | null;
  /** When the airspace was downloaded, for showing its age. */
  airspacesFetchedAt?: number | null;
  /** The route's airspaces are still being fetched (or tried again): "Loading airspace…", not "not loaded". */
  airspacesLoading?: boolean;
  reportingPoints: RouteReportingPoint[];
  swedenControl: SwedenControlLeg[];
  /** The aircraft's best glide speed, if known. */
  bestGlideKt: number | null;
  /** For the demo flight. */
  cruiseKt: number;
  cruiseAltFt: number;
  /** The aircraft's climb (ft/min) at Vy (kt), for the climb-out on the runway heading. */
  climb?: { fpm: number; kt: number } | null;
  /** The aircraft's approach speed, kt (the demo's final approach). */
  approachKt?: number | null;
  /** The aircraft's demonstrated crosswind, kt: a stronger one on the runway is warned of. */
  maxCrosswindKt?: number | null;
  /** Signed in: a flight flown with GPS can be saved to the account when it ends. */
  signedIn?: boolean;
  /** A GPS flight in progress before the page reloaded: offered to carry on, with what it had loaded. */
  resumed?: Pick<NavSession, 'airfields' | 'nearVrps'>;
  /** The route from the side (terrain, cloud, the planned path), shown along the bottom on a tablet. */
  profile?: NavProfile | null;
  /** The landing runway the pilot picked while planning; null: into the wind. */
  landingRunway?: string | null;
  /** Fuel on board at start, its flow at the planned power, the reserve and taxi fuel: for the fuel warnings. */
  fuel?: FuelPlan | null;
  /** The aircraft's registration, if the flight was planned with one: sent with the emergency track. */
  registration?: string | null;
  onClose: () => void;
}

/** What the planning page's route profile draws, for the strip along the bottom of the map. */
export type NavProfile = Omit<React.ComponentProps<typeof RouteProfileChart>, 'aircraft' | 'compact' | 'avoid' | 'onLegAltitude'>;

/** The profile strip shows when the map is at least this big (a tablet), this tall. */
const PROFILE_MIN_W = 700, PROFILE_MIN_H = 560, PROFILE_H = 150;

const OSM_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
const OPENAIP_CREDIT = 'airspace &copy; <a href="https://www.openaip.net" target="_blank" rel="noopener">openAIP</a>';
const ROUTE_COLOR = '#d946ef';
/** The demo flight runs this many times faster than real time. */
/** How much faster than the clock the demo flight can fly; the first time, the middle one. */
const DEMO_SPEEDS = [2, 4, 8] as const;
type DemoSpeed = typeof DEMO_SPEEDS[number];
const RATIO_KEY = 'nav.glideRatio';
/** Visual reporting points this far either side of the route are drawn, whichever airport they belong to. */
const VRP_CORRIDOR_NM = 15;
const SHOW_VRP_KEY = 'nav.showVrp';
const NIGHT_KEY = 'nav.night';
const SHOW_FIX_KEY = 'nav.showIfrFixes';
const SHOW_NAVAID_KEY = 'nav.showNavaids';
/** Radio navaids this far from the route are drawn: a VOR is used well off it. */
const NAVAID_RANGE_NM = 40;
const SHOW_OBSTACLE_KEY = 'nav.showObstacles';
const SHOW_HUD_KEY = 'nav.showHud';
const SHOW_PROFILE_KEY = 'nav.showProfile';
const SHOW_FD_KEY = 'nav.showFd';
/** The horizon's ground coloured by what it is (fields, forest, water, built-up), or one plain colour. */
const GROUND_COVER_KEY = 'nav.groundCover';
const TRACK_UP_KEY = 'nav.trackUp';
const SHOW_TRAFFIC_KEY = 'nav.showTraffic';
const STATUS_OPEN_KEY = 'nav.statusOpen';
const MENU_OPEN_KEY = 'nav.menuOpen';
/** Smaller than this (px), the open menu is rows along the top, not a column down the side. */
const MENU_COLUMN_W = 640, MENU_COLUMN_H = 420;
/** The trend line's ticks: where the aircraft will be in this many minutes. */
const TREND_MINUTES = [1, 2, 3];
/** Not drawn slower than this (taxiing, or standing). */
const TREND_MIN_KT = 20;
/** Auto-zoom: slower than this is on the ground (zoom 13); within this of the departure or arrival and lower than this above it, zoom 12. */
const AUTO_ZOOM_SLOW_KT = 50;
const AUTO_ZOOM_NEAR_NM = 3;
const AUTO_ZOOM_LOW_FT = 1500;
/** Slow within this of a field with its layout drawn: zoomed in to taxi. */
const TAXI_ZOOM_NM = 2;
const TAXI_ZOOM = 16;
/** "Join left downwind 19" → "join DW": short enough for the Next box ("ESSB join DW"). */
const shortArrivalLabel = (label: string) => label
  .replace(/^Join (left|right) downwind .*/, 'join DW').replace(/^Join (left|right) base .*/, 'join base').replace(/^Downwind .*/, 'DW').replace(/^Base .*/, 'base')
  .replace(/^Final .*/, 'final');
/** From this close to the threshold, the landing runway is asked about. */
const LANDING_ASK_NM = 10;
/** From this close in, the landing runway card is one line (the circuit and the reasons are done with by then). */
const LANDING_COMPACT_NM = 3;
/** Over our own base map, OpenStreetMap's tiles from this zoom in (online). */
const CLOSE_TILES_ZOOM = 13;
/** Traffic asked this often while flying, ms. */
const TRAFFIC_POLL_MS = 5000;
const TRAFFIC_CREDIT = 'traffic &copy; <a href="https://adsb.lol" target="_blank" rel="noopener">adsb.lol</a> (ODbL)';
/** Without a route: what's loaded around the aircraft, NM either way, ... */
const AREA_NM = 25;
/** ... and loaded again once it's this far from where it was. */
const AREA_RELOAD_NM = 15;
/** Without a route, the map kept for offline: this far around the aircraft. */
const OFFLINE_AREA_NM = 50;
/** The ground under the glide: fetched this far either side of the route, or around the aircraft without one. */
const TERRAIN_ROUTE_NM = 6;
const TERRAIN_AROUND_NM = 10;
/** The obstacles drawn: this far either side of the route. */
const OBSTACLE_RANGE_NM = 10;
/** Slower than this, kt, on the ground: a taxi clearance can be shown; faster (taking off), it goes. */
const TAXI_MAX_KT = 40;
/** Within this of the landing runway in view, NM: the horizon shows the runway without the flight director. */
const FINAL_CLEAR_NM = 3;
/** The horizon looks along the track again below this, ft above the ground (the crab is taken out in the flare). */
const CRAB_MIN_AGL_FT = 50;
/** The arrival's wind drawn on its runway within this, NM (on the horizon and the map). */
const WIND_RUNWAY_NM = 5;
/** The landing wind rose drawn whole from this wide (px); narrower, one row (see WindRose). */
const ROSE_FULL_W = 600;
/** ... and its threshold within this of straight ahead, degrees (on final, not abeam it on the downwind). */
const FINAL_AHEAD_DEG = 25;
/** On the ground below this ground speed, kt (with the block log not airborne): warnings not spoken. */
const GROUND_MAX_KT = 50;
/** The heading on the horizon from a field's METAR wind this near it and this low; else the forecast's. */
const VIEW_METAR_NM = 6, VIEW_METAR_AGL_FT = 2000;
/** A touch and go this soon after a landing counted is the same one, ms. */
const TOUCH_AND_GO_SAME_MS = 120_000;
/** At the end of the taxi route: this near it, m. */
const TAXI_THERE_M = 25;
/** The demo taxies at this, kt. */
const DEMO_TAXI_KT = 12;
/** The demo rolls this far straight down the runway, NM (past lifting off), before turning to the route. */
const DEMO_LIFTOFF_NM = 0.35;
/** Stopped after landing this long, ms, the demo is given a taxi clearance to the apron. */
const DEMO_CLEARANCE_MS = 3000;
/** Parked before the flight this long, ms, the demo is cleared to the holding point (unless one is being written in). */
const DEMO_OUT_CLEARANCE_MS = 8000;
/** At the holding point this long, ms, before lining up. */
const DEMO_HOLD_MS = 3000;
/** How long the demo waits, ms, for the departure field's layout to stand on its apron. */
const DEMO_LAYOUT_WAIT_MS = 5000;
/** A field's layout this close, NM: the one being taxied on. */
const TAXI_FIELD_NM = 1.5;
const metres = (v: number) => (v < 1000 ? `${Math.round(v / 10) * 10} m` : `${(v / 1000).toFixed(1)} km`);
type Vrp = { name: string; lat: number; lon: number; compulsory: boolean };

/** Every visual reporting point near the route: the map area around it, asked in parts the server allows (5° × 10°). */
async function reportingPointsNear(route: Array<{ lat: number; lon: number }>): Promise<Vrp[]> {
  const pad = VRP_CORRIDOR_NM / 60;
  const lats = route.map(a => a.lat), lons = route.map(a => a.lon);
  const south = Math.min(...lats) - pad, north = Math.max(...lats) + pad;
  const lonPad = pad / Math.max(0.2, Math.cos((Math.max(Math.abs(south), Math.abs(north)) * Math.PI) / 180));
  const west = Math.min(...lons) - lonPad, east = Math.max(...lons) + lonPad;
  const parts: Array<Promise<Vrp[]>> = [];
  for (let s = south; s < north; s += 5) {
    for (let w = west; w < east; w += 10) {
      parts.push(fetchMapArea(s, w, Math.min(north, s + 5), Math.min(east, w + 10))
        .then(a => a?.reportingPoints ?? [], () => []));
    }
  }
  return (await Promise.all(parts)).flat().filter(p => (route.length < 2
    ? Math.hypot(p.lat - route[0].lat, (p.lon - route[0].lon) / 2) * 60 <= VRP_CORRIDOR_NM
    : (activeLeg(route, p)?.offNm ?? Infinity) <= VRP_CORRIDOR_NM));
}
const PROTOMAPS_CREDIT = '<a href="https://protomaps.com" target="_blank" rel="noopener">Protomaps</a> '
  + '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

/** A light aircraft from above, nose up: turned to the track on the map. */
const AIRPLANE_SVG = '<svg viewBox="0 0 32 32" width="32" height="32"><path d="M16 2c1.2 0 1.6 1.2 1.6 2.5V10l11.4.5v3l-11.4.5-.2 9.5 4.6.7v2.4l-5 .4-1 2-1-2-5-.4v-2.4l4.6-.7-.2-9.5L3 13.5v-3l11.4-.5V4.5C14.4 3.2 14.8 2 16 2z" fill="#0f172a" stroke="#ffffff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
/** A new trail point once the aircraft has moved this far. */
const TRAIL_STEP_M = 30;

const ft = (n: number) => Math.round(n).toLocaleString('en');
/** The climb rate to the nearest 10 ft/min; under 50 either way is level. */
const vsText = (fpm: number | null | undefined) => (fpm == null ? 'VS –'
  : Math.abs(fpm) < 50 ? 'Level' : `${fpm > 0 ? '↑ ' : '↓ '}${ft(Math.abs(Math.round(fpm / 10) * 10))} fpm`);
/** "240/18": where the wind comes from (true) and its speed. */
const windText = (w: Wind) => `${pad3(fromOf(w))}/${Math.round(speedOf(w))} kt`;
const nmText = (n: number) => (n < 10 ? n.toFixed(1) : String(Math.round(n)));
/** The aircraft as the horizon's picture sees it; null without an altitude or a track. */
const eyeOf = (f: Fix | null) => (f && f.altFt != null && f.trackDeg != null ? { lat: f.lat, lon: f.lon, altFt: f.altFt, trackDeg: f.trackDeg } : null);
/** A landing spot's short name, as a direct-to's. */
const SPOT_CODE = { runway: 'STRIP', field: 'FIELD', ice: 'ICE', water: 'WATER' } as const;

const WAKE_AGAIN_MS = 30_000;

/** Keeps the screen on while the mode is open (where the browser can). */
function useWakeLock(active: boolean): void {
  React.useEffect(() => {
    if (!active) return;
    if (isNative()) {
      // iOS can let it go (back from the background, Control Center, a call): asked again, now and then.
      keepScreenOn(true);
      const again = () => { if (document.visibilityState === 'visible') keepScreenOn(true); };
      const id = setInterval(again, WAKE_AGAIN_MS);
      document.addEventListener('visibilitychange', again);
      return () => { clearInterval(id); document.removeEventListener('visibilitychange', again); keepScreenOn(false); };
    }
    if (!('wakeLock' in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    let live = true;
    let asking = false;
    const ask = () => {
      if (asking) return;
      asking = true;
      (navigator as Navigator & { wakeLock: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } })
        .wakeLock.request('screen').then(l => { asking = false; if (live) lock = l; else l.release().catch(() => undefined); },
          () => { asking = false; });
    };
    ask();
    // The lock goes when the page is hidden, or when the browser lets it go (low battery): asked again.
    const again = () => { if (document.visibilityState === 'visible' && (!lock || (lock as { released?: boolean }).released)) ask(); };
    document.addEventListener('visibilitychange', again);
    const id = setInterval(again, WAKE_AGAIN_MS);
    return () => {
      live = false;
      clearInterval(id);
      document.removeEventListener('visibilitychange', again);
      lock?.release().catch(() => undefined);
    };
  }, [active]);
}

/** A label's text in its own box, which track-up turns back upright (the tooltip itself turns with the map). */
const upright = (html: string) => `<span class="upright">${html}</span>`;

/** A map layer shown or not, as the pilot last chose on this device. */
/**
 * An airspace's border, in openAIP's colours: blue for controlled airspace, red for restricted, danger
 * and prohibited areas, purple for the rest (TMZ, RMZ, ...); dashed when it is only active at times.
 */
export function airspaceBorder(a: Pick<AirspaceView, 'type' | 'icaoClass' | 'activation'>): L.PathOptions {
  const color = ['R', 'D', 'P'].includes(a.type) ? '#dc2626'
    : a.icaoClass && a.icaoClass !== 'G' ? '#1d4ed8' : '#7c3aed';
  return { color, weight: 2, opacity: 0.8, dashArray: a.activation ? '8 6' : undefined };
}

/** The circuit shown after a go-around. */
interface GoAroundCircuit {
  code: string;
  runway: string;
  side: 'LEFT' | 'RIGHT';
  /** The side is the field's own (openAIP); else the standard left. */
  published: boolean;
  /** In a control zone: ATC says how. */
  controlled: boolean;
  /** Standard height above the field (none is published in openAIP), as an altitude. */
  circuitFt: number;
  /** The field's own circuit altitude, not the standard height over it. */
  circuitKnown: boolean;
  points: ArrivalPoint[];
  /** The point flown to now (see circuitNext): the crosswind turn first. */
  next: number;
}

/** The border round the small map (px). */
const INSET_BORDER = 2;

type MainView = 'map' | 'horizon';
const MAIN_VIEW_KEY = 'nav.mainView';
const INSET_KEY = 'nav.inset';
const MAP_HUD_KEY = 'nav.mapHud';
/** The HUD's old modes (off → on the map → horizon inset), read once for the new switches. */
const HUD_MODE_KEY = 'nav.hudMode';

function stored(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function store(key: string, v: string) {
  try { localStorage.setItem(key, v); } catch { /* private mode */ }
}

/**
 * The main view (the map or the artificial horizon), whether the other one shows in a small window,
 * and the HUD's tapes on the map: each remembered. Before there were these, the HUD cycled off → on
 * the map → horizon inset (and before that it was on or off): those carry over.
 */
function useViews() {
  const old = stored(HUD_MODE_KEY) ?? (stored(SHOW_HUD_KEY) === 'yes' ? 'map' : 'off');
  const [main, setMainState] = React.useState<MainView>(() => (stored(MAIN_VIEW_KEY) === 'horizon' ? 'horizon' : 'map'));
  const [inset, setInset] = React.useState(() => { const v = stored(INSET_KEY); return v == null ? old === 'inset' : v === 'yes'; });
  const [mapHud, setMapHud] = React.useState(() => { const v = stored(MAP_HUD_KEY); return v == null ? old === 'map' : v === 'yes'; });
  const setMain = (v: MainView) => { store(MAIN_VIEW_KEY, v); setMainState(v); };
  const toggleInset = () => setInset(v => { store(INSET_KEY, v ? 'no' : 'yes'); return !v; });
  const toggleMapHud = () => setMapHud(v => { store(MAP_HUD_KEY, v ? 'no' : 'yes'); return !v; });
  return { main, setMain, inset, toggleInset, mapHud, toggleMapHud };
}

/** The warnings the pilot can dismiss: each stays hidden and quiet until it changes. */
type DismissKind = 'traffic' | 'floor' | 'fuel' | 'terrain' | 'obstacle' | 'water';
const DISMISS_KINDS: DismissKind[] = ['traffic', 'floor', 'fuel', 'terrain', 'obstacle', 'water'];
/** A dismissed terrain warning comes back after this long if the ground is still close. */
const TERRAIN_REARM_MS = 60_000;

function DismissButton({ what, onClick, className = '' }: { what: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" aria-label={`Dismiss ${what}`} title="Dismiss: hidden and quiet until it changes" onClick={onClick}
      className={`-my-1 -mr-1.5 self-center rounded p-2 opacity-80 hover:bg-black/15 hover:opacity-100 ${className}`}>
      <X className="h-4 w-4"/>
    </button>
  );
}

function useShown(key: string, initial: boolean): [boolean, () => void] {
  const [shown, setShown] = React.useState(() => {
    try { const v = localStorage.getItem(key); return v == null ? initial : v === 'yes'; } catch { return initial; }
  });
  const toggle = () => setShown(v => {
    try { localStorage.setItem(key, v ? 'no' : 'yes'); } catch { /* private mode */ }
    return !v;
  });
  return [shown, toggle];
}

/** Night colours: automatic (after sunset where the aircraft is), always or never; kept on the device. */
type NightSetting = 'auto' | 'on' | 'off';
function useNightSetting(): [NightSetting, () => void] {
  const [night, setNight] = React.useState<NightSetting>(() => {
    try { const v = localStorage.getItem(NIGHT_KEY); return v === 'on' || v === 'off' ? v : 'auto'; } catch { return 'auto'; }
  });
  const cycle = () => setNight(v => {
    const next: NightSetting = v === 'auto' ? 'on' : v === 'on' ? 'off' : 'auto';
    try { localStorage.setItem(NIGHT_KEY, next); } catch { /* private mode */ }
    return next;
  });
  return [night, cycle];
}

function useGlideRatio(): [number, (n: number) => void] {
  const [ratio, setRatio] = React.useState(() => {
    try { const n = Number(localStorage.getItem(RATIO_KEY)); return n >= 3 && n <= 30 ? n : DEFAULT_GLIDE_RATIO; } catch { return DEFAULT_GLIDE_RATIO; }
  });
  const set = (n: number) => {
    if (!(n >= 3 && n <= 30)) return;
    setRatio(n);
    try { localStorage.setItem(RATIO_KEY, String(n)); } catch { /* private mode */ }
  };
  return [ratio, set];
}

/**
 * Experimental navigation mode: the map full screen with the GPS's speed, track and altitude, the
 * airspace the aircraft is in, the frequencies along the route and an emergency page with the
 * nearest airfields. Situational awareness only.
 */
/** The emergency page's line about the track; null while there's nothing to say (off, or not sharing). */
export function emergencyTrackText(s: EmergencyState, now = Date.now()): string | null {
  if (s.status === 'sending') {
    return s.sentAt == null ? 'Sending your track to us…' : `Your track is shared with us · ${Math.max(0, Math.round((now - s.sentAt) / 1000))} s ago`;
  }
  if (s.status === 'waiting') return 'Your track is kept on this device: sent as soon as there is a connection';
  if (s.status === 'stopped') return 'Your track could not be shared';
  return null;
}

const NavigationMode: React.FC<NavigationModeProps> = ({
  trip, airspaces, airspacesFetchedAt = null, airspacesLoading = false, reportingPoints, swedenControl, bestGlideKt, cruiseKt, cruiseAltFt, climb = null, approachKt = null, maxCrosswindKt = null, signedIn = false, resumed, profile = null, landingRunway = null, fuel = null, registration = null, onClose,
}) => {
  const { user } = useAuth();
  const termsAccepted = !!user && ((user.navTermsVersion ?? 0) >= NAV_TERMS_VERSION || acceptedHere(user.id));
  const [agreed, setAgreed] = React.useState(false);
  const route = React.useMemo(() => (trip ? [trip.departure, ...(trip.waypoints ?? []), trip.arrival] : []), [trip]);
  const labels = React.useMemo(() => routeLabels(route.map(a => a.code)), [route]);
  // The route as flown starts where the takeoff roll does (the takeoff runway's threshold), then out
  // on the runway heading to 700 ft, then on course: the same as the planner's map draws it.
  // The runway the taxi clearance at the departure gives ("holding point RWY 19"): taken off from, whatever the wind.
  const [clearedRunway, setClearedRunway] = React.useState<string | null>(null);
  const { takeoff, start: rollStart, climbOut, layout: depLayout } = useDeparturePlan(trip, climb, clearedRunway);
  const flownBase = React.useMemo(() => {
    if (!route.length) return route;
    const start = rollStart ? { ...route[0], lat: rollStart.lat, lon: rollStart.lon } : route[0];
    return climbOut
      ? [start, { ...route[0], code: departureClimbLabel(climbOut), name: departureClimbLabel(climbOut), lat: climbOut.lat, lon: climbOut.lon, type: 'point' }, ...route.slice(1)]
      : [start, ...route.slice(1)];
  }, [route, climbOut, rollStart]);
  const baseLabels = React.useMemo(() => (climbOut ? [labels[0], `RWY ${climbOut.runway} · ${DEPARTURE_TURN_FT} ft`, ...labels.slice(1)] : labels), [labels, climbOut]);
  // …and in at the end: the way in to the landing runway's threshold (asked again on the way in).
  const [landingPick, setLandingPick] = React.useState<string | null>(landingRunway);
  const [landingConfirmed, setLandingConfirmed] = React.useState(false);
  const { plan: arrival, options: landingChoices } = useArrivalPlan(trip, airspaces, landingPick);
  const flown = React.useMemo(() => (arrival && flownBase.length > 1
    ? [...flownBase.slice(0, -1), ...arrival.points.map((p, i, all) => (i === all.length - 1
      ? { ...flownBase[flownBase.length - 1], lat: p.lat, lon: p.lon }
      : { ...flownBase[flownBase.length - 1], code: p.label, name: p.label, lat: p.lat, lon: p.lon, type: 'point' }))]
    : flownBase), [flownBase, arrival]);
  const flownLabels = React.useMemo(() => (arrival && flownBase.length > 1
    ? [...baseLabels.slice(0, -1), ...arrival.points.map(p => `${baseLabels[baseLabels.length - 1]} ${shortArrivalLabel(p.label)}`)]
    : baseLabels), [baseLabels, flownBase, arrival]);
  const flownRef = React.useRef(flown);
  flownRef.current = flown;
  // Direct-to (D→): straight from where the aircraft was to a point, then on along the route; the route
  // as navigated (the leg, the next waypoint, the times and fuel to go) is that one while it's on.
  const [dto, setDto] = React.useState<{ from: { lat: number; lon: number }; point: DtoPoint; next: number } | null>(null);
  const dtoPlan = React.useMemo(() => (dto ? directRoute(flown, flownLabels, dto.from, dto.point, dto.next) : null), [dto, flown, flownLabels]);
  const navRoute = dtoPlan ? dtoPlan.route : flown;
  const navLabels = dtoPlan ? dtoPlan.labels : flownLabels;
  const navRouteRef = React.useRef(navRoute);
  navRouteRef.current = navRoute;
  const [started, setStarted] = React.useState<null | 'gps' | 'demo'>(null);
  const [fix, setFix] = React.useState<Fix | null>(null);
  const [gpsError, setGpsError] = React.useState<string | null>(null);
  const [follow, setFollow] = React.useState(true);
  const [sheet, setSheet] = React.useState<null | 'freq' | 'divert' | 'emergency' | 'end' | 'dto' | 'taxi'>(null);
  /** A taxi clearance shown on the field's map and the horizon: as written, and its route. */
  const [taxi, setTaxi] = React.useState<{ code: string; text: string; route: TaxiRoute } | null>(null);
  React.useEffect(() => {
    const rwy = taxi && trip && taxi.code === trip.departure.code ? /\bRWY (\d{2}[LRC]?)$/.exec(taxi.route.endName)?.[1] : undefined;
    if (rwy) setClearedRunway(rwy);
  }, [taxi, trip]);
  const taxiRef = React.useRef(taxi);
  taxiRef.current = taxi;
  const [directTo, setDirectTo] = React.useState<AirportInfo | null>(null);
  /** The Direct-to was chosen under Divert (a diversion, at cruise), not EMERGENCY (at best glide). */
  const [diverting, setDiverting] = React.useState(false);
  const [airfields, setAirfields] = React.useState<AirportInfo[]>(() => resumed?.airfields?.length ? resumed.airfields : route.filter(a => a.type !== 'point'));
  const [airfieldsState, setAirfieldsState] = React.useState<'loading' | 'ok' | 'error'>(resumed?.airfields?.length ? 'ok' : 'loading');
  const [ratio, setRatio] = useGlideRatio();
  // Without a route: everything around the aircraft (airspace, airfields, points, obstacles), loaded
  // again once it has gone AREA_RELOAD_NM from where it was last loaded.
  const [areaCenter, setAreaCenter] = React.useState<{ lat: number; lon: number } | null>(null);
  React.useEffect(() => {
    if (trip || !fix) return;
    if (!areaCenter || distanceNm(areaCenter.lat, areaCenter.lon, fix.lat, fix.lon) > AREA_RELOAD_NM) setAreaCenter({ lat: fix.lat, lon: fix.lon });
  }, [trip, fix, areaCenter]);
  /** What the lists near "the route" are near: the route, or the area around the aircraft. */
  const area = React.useMemo(() => (trip ? route : areaCenter ? areaAround(areaCenter, AREA_NM) : []), [trip, route, areaCenter]);
  const [areaAirspaces, setAreaAirspaces] = React.useState<AirspaceView[] | null>(null);
  const [areaLoading, setAreaLoading] = React.useState(false);
  React.useEffect(() => {
    if (trip || area.length === 0) return;
    let live = true;
    setAreaLoading(true);
    fetchAirspacesRetrying(area, () => live)
      .then(list => { if (live) setAreaAirspaces(list); }, () => undefined)
      .finally(() => { if (live) setAreaLoading(false); });
    return () => { live = false; };
  }, [trip, area]);
  const airspacesNow = trip ? airspaces : areaAirspaces;
  const airspacesComing = trip ? airspacesLoading : areaLoading;
  // The forecast wind where the aircraft is (again after AREA_RELOAD_NM or half an hour), for the glide and headings.
  const [forecast, setForecast] = React.useState<{ f: Forecast; at: { lat: number; lon: number }; when: number } | null>(null);
  React.useEffect(() => {
    if (!started || !fix) return;
    if (forecast && distanceNm(forecast.at.lat, forecast.at.lon, fix.lat, fix.lon) < AREA_RELOAD_NM && Date.now() - forecast.when < 30 * 60_000) return;
    const at = { lat: fix.lat, lon: fix.lon };
    let live = true;
    forecastAt(at).then(f => { if (live && f) setForecast({ f, at, when: Date.now() }); }, () => undefined);
    return () => { live = false; };
  }, [started, fix, forecast]);
  const wind = forecast && fix?.altFt != null ? windNow(forecast.f, fix.altFt) : null;
  // The ground under the glide: fetched for the route (or the area around the aircraft) while online.
  const [terrain, setTerrain] = React.useState<TerrainGrid | null>(null);
  React.useEffect(() => {
    const around = trip ? route : areaCenter ? [areaCenter] : [];
    if (!started || around.length === 0) return;
    const grid = terrainGridFor(around, trip ? TERRAIN_ROUTE_NM : TERRAIN_AROUND_NM);
    if (!grid) return;
    const abort = new AbortController();
    fetchTerrain(grid, abort.signal).then(setTerrain, () => undefined);
    return () => abort.abort();
  }, [started, trip, route, areaCenter]);
  // The ground right under the route, closer together than the grid (kept from planning): for the height above ground.
  const [ground, setGround] = React.useState<TerrainPoint[] | null>(null);
  React.useEffect(() => {
    setGround(null);
    if (!started || route.length < 2) return undefined;
    let live = true;
    terrainProfile(route).then(t => { if (live) setGround(t); }, () => undefined);
    return () => { live = false; };
  }, [started, route]);
  const airspacesAt = trip ? airspacesFetchedAt : areaAirspaces ? fetchedAtOf(areaAirspaces) : null;
  const closeRef = React.useRef<() => void>(onClose);
  useWakeLock(started !== null);

  // Escape closes; the page doesn't scroll underneath.
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (sheet) setSheet(null); else closeRef.current(); } };
    document.addEventListener('keydown', key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = overflow; };
  }, [sheet, onClose]);

  // Every airfield along the route (or around the aircraft), kept for the emergency list.
  React.useEffect(() => {
    if (area.length === 0) return;
    let live = true;
    Promise.resolve().then(() => fetchAirportsAlong(area, 25))
      .then(list => { if (live && list?.length) { setAirfields(list); setAirfieldsState('ok'); } else if (live) setAirfieldsState(s => (s === 'ok' ? s : 'error')); })
      // Offline after a reload: the list kept with the flight stands.
      .catch(() => { if (live) setAirfieldsState(s => (s === 'ok' ? s : 'error')); });
    return () => { live = false; };
  }, [area]);

  // The app's whole screen while flying: no status bar (the browser's full screen needs a tap, in begin).
  React.useEffect(() => {
    if (!started || !isNative()) return;
    fullScreen(true);
    return () => { fullScreen(false); };
  }, [started]);

  // The GPS.
  React.useEffect(() => {
    if (started !== 'gps') return;
    if (!isNative() && !navigator.geolocation) { setGpsError('This browser has no location service.'); return; }
    return watchPosition(
      p => { setGpsError(null); setFix(prev => fixFrom(p.coords, p.timestamp || Date.now(), prev)); },
      e => setGpsError(e.denied
        ? (isNative() ? 'Location is off for this app: allow it in Settings.' : 'Location is blocked for this site: allow it in the browser settings.')
        : 'No GPS position yet.'),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
  }, [started]);

  // The demo flight: from standstill on the runway, climbing at Vy, cruising, descending at 500 ft/min
  // and down a 3.5° approach at the approach speed to a stop, the corners flown as standard-rate turns.
  // Planned once, as it starts: the planner redrawing (a setting saved, new weather) doesn't start it again.
  const canDemo = !!trip;
  const [demoSpeed, setDemoSpeed] = React.useState<DemoSpeed>(4);
  const demoSpeedRef = React.useRef(demoSpeed);
  demoSpeedRef.current = demoSpeed;
  /** The demo's own clock (ms, run faster than the real one) at its latest fix: its turn rate is in its own seconds. */
  const demoClock = React.useRef({ real: 0, demo: 0 });
  React.useEffect(() => {
    if (started !== 'demo' || !trip) return;
    const cruise = cruiseKt > 40 ? cruiseKt : 100;
    // The path is made again when the way in changes (another runway): the flight carries on along it.
    const approach = approachKt && approachKt > 30 ? approachKt : Math.round(cruise * 0.6);
    const rolloutNm = demoRolloutNm(approach);
    // The takeoff roll straight down the runway as mapped (the route's first leg can be a few degrees
    // off it, or turn towards the next waypoint), and on along the runway past the threshold (where the
    // route ends) for the landing roll.
    const withRoll = (r: typeof navRoute) => {
      if (r.length < 2) return r;
      let out = r;
      const dep = takeoffRef.current;
      if (dep && distanceNm(r[0].lat, r[0].lon, dep.start.lat, dep.start.lon) < 0.05) {
        const axis = courseDeg(dep.start.lat, dep.start.lon, dep.end.lat, dep.end.lon);
        const lengthNm = distanceNm(dep.start.lat, dep.start.lon, dep.end.lat, dep.end.lon);
        const lift = pointAhead(r[0], axis, Math.min(DEMO_LIFTOFF_NM, lengthNm * 0.8));
        out = [r[0], { ...r[0], lat: lift.lat, lon: lift.lon }, ...r.slice(1)];
      }
      const rwy = landingRef.current;
      if (!rwy) return out;
      const end = pointAhead(out[out.length - 1], courseDeg(rwy.start.lat, rwy.start.lon, rwy.end.lat, rwy.end.lon), rolloutNm);
      return [...out, { ...out[out.length - 1], lat: end.lat, lon: end.lon }];
    };
    let pathOf = navRouteRef.current;
    let path = roundedRoute(withRoll(pathOf), turnRadiusNm(cruise));
    const plan = {
      totalNm: routeLengthNm(path), rolloutNm: landingRef.current ? rolloutNm : 0, depFt: trip.departure.elevationFt ?? 0, arrFt: trip.arrival.elevationFt ?? 0,
      cruiseFt: cruiseAltFt, cruiseKt: cruise,
      climbKt: climb && climb.kt > 30 ? climb.kt : Math.round(cruise * 0.7), climbFpm: climb && climb.fpm > 0 ? climb.fpm : 600,
      approachKt: approach,
    };
    let st = demoStart(plan);
    let last = Date.now();
    // Along a taxi route shown: speeding up to taxiing speed, slowing to a stop at its end.
    let taxiOf: TaxiRoute | null = null, taxiM = 0, taxiKt = 0, taxiTrk: number | null = null;
    const taxiAlong = (route: TaxiRoute, dtMs: number, now: number, altFt: number) => {
      if (route !== taxiOf) { taxiOf = route; taxiM = 0; taxiKt = 0; }
      const left = route.lengthM - taxiM;
      taxiKt = Math.max(0, Math.min(DEMO_TAXI_KT, taxiKt + 2 * (dtMs / 1000), left / 4));
      taxiM = Math.min(route.lengthM, taxiM + taxiKt * (1852 / 3600) * (dtMs / 1000));
      const p = positionAlong(route.points.map(([lat, lon]) => ({ lat, lon })), taxiM / 1852);
      if (taxiKt > 1) taxiTrk = p.trackDeg;
      setFix({ lat: p.lat, lon: p.lon, speedKt: Math.round(taxiKt), trackDeg: taxiTrk, altFt, accuracyM: 5, at: now, vsFpm: 0 });
      return taxiM >= route.lengthM - 1 && taxiKt < 0.5;
    };
    // Before the takeoff: parked on the departure apron until given a taxi clearance (written in,
    // or the "tower's" after a while), taxied to the holding point, then lined up on the runway.
    // The field's layout can still be on its way as the flight starts: waited for, a moment, at the runway.
    let depLayoutNow: AirportLayout | null = null, dep: HorizonRunway | null = null, rwyName: string | null = null;
    let parkedAt: [number, number] | null = null;
    let out: 'waiting' | 'parked' | 'taxi' | 'hold' | 'lineup' | 'done' = 'waiting';
    let outSince = Date.now();
    let lineup: TaxiRoute | null = null;
    // Stopped after landing (real time): then the "tower" clears it to the apron.
    let stoppedAt: number | null = null, cleared = false;
    const tick = () => {
      if (pathOf !== navRouteRef.current) {
        // Another way in, or a direct-to (or back from one): on along the new route from where it is.
        const was = positionAlong(path, st.nm);
        pathOf = navRouteRef.current;
        path = roundedRoute(withRoll(pathOf), turnRadiusNm(cruise));
        plan.totalNm = routeLengthNm(path);
        plan.rolloutNm = landingRef.current ? rolloutNm : 0;
        // Still on the ground before the takeoff (the cleared runway moved the start): from the new start.
        st = { ...st, nm: out !== 'done' ? 0 : activeLeg(path, was)?.alongNm ?? 0 };
      }
      const now = Date.now();
      const dtMs = (now - last) * demoSpeedRef.current;
      last = now;
      demoClock.current = { real: now, demo: demoClock.current.demo + dtMs };
      if (out === 'waiting') {
        depLayoutNow = layoutsRef.current[trip.departure.code] ?? null;
        dep = takeoffRef.current;
        rwyName = takeoffRwyRef.current;
        parkedAt = depLayoutNow && dep && rwyName
          ? demoParking(depLayoutNow, [dep.start.lat, dep.start.lon], new URLSearchParams(window.location.search).get('demoApron'))
          : null;
        if (parkedAt) { out = 'parked'; outSince = now; }
        else if (layoutsAnswered.current.has(trip.departure.code) || now - outSince > DEMO_LAYOUT_WAIT_MS) out = 'done';
        else {
          const p = positionAlong(path, 0);
          setFix({ lat: p.lat, lon: p.lon, speedKt: 0, trackDeg: p.trackDeg, altFt: plan.depFt, accuracyM: 5, at: now, vsFpm: 0 });
          return;
        }
      }
      if (out !== 'done' && parkedAt && depLayoutNow && rwyName) {
        const depFt = plan.depFt;
        const shown = taxiRef.current?.code === trip.departure.code ? taxiRef.current.route : null;
        if (out === 'parked') {
          if (shown) { out = 'taxi'; outSince = now; }
          else {
            if (now - outSince >= DEMO_OUT_CLEARANCE_MS && sheetRef.current !== 'taxi') {
              const text = demoClearance(depLayoutNow, parkedAt, { kind: 'runway', runway: rwyName });
              const route = text ? taxiRoute(depLayoutNow, parkedAt, parseClearance(text, depLayoutNow)) : null;
              if (text && route) setTaxi({ code: trip.departure.code, text, route });
              else out = 'done';
            }
            setFix({ lat: parkedAt[0], lon: parkedAt[1], speedKt: 0, trackDeg: null, altFt: depFt, accuracyM: 5, at: now, vsFpm: 0 });
            return;
          }
        }
        if (out === 'taxi') {
          if (!shown) { out = 'parked'; outSince = now; return; }
          if (taxiAlong(shown, dtMs, now, depFt)) { out = 'hold'; outSince = now; }
          return;
        }
        if (out === 'hold') {
          if (now - outSince < DEMO_HOLD_MS) return;
          // The runway the clearance gave (it may not be the wind's).
          dep = takeoffRef.current ?? dep;
          rwyName = takeoffRwyRef.current ?? rwyName;
          // Onto the runway square to it and along to where the roll starts (backtracking if need be).
          const from = taxiOf?.points[taxiOf.points.length - 1];
          const r0 = path[0];
          const axis = dep ? courseDeg(dep.start.lat, dep.start.lon, dep.end.lat, dep.end.lon) : 0;
          if (!from || !dep) { out = 'done'; setTaxi(null); return; }
          const back = distanceNm(from[0], from[1], r0.lat, r0.lon) * 1852;
          const brg = courseDeg(r0.lat, r0.lon, from[0], from[1]);
          const along = back * Math.cos(((brg - axis) * Math.PI) / 180);
          const foot = pointAhead(r0, axis, along / 1852);
          const points: Array<[number, number]> = [from, [foot.lat, foot.lon], [r0.lat, r0.lon]];
          const lengthM = distanceNm(from[0], from[1], foot.lat, foot.lon) * 1852 + Math.abs(along);
          lineup = { points, refs: [null, null], lengthM, crosses: [], endName: `RWY ${rwyName}`, holdGuessed: false };
          setTaxi(null);
          out = 'lineup';
        }
        if (out === 'lineup' && lineup) {
          if (taxiAlong(lineup, dtMs, now, depFt)) { out = 'done'; outSince = now; }
          return;
        }
      }
      if (st.phase === 'landed' && st.kt === 0 && !cleared && !taxiRef.current) {
        stoppedAt = stoppedAt ?? now;
        const layout = layoutsRef.current[trip.arrival.code];
        const here = positionAlong(path, st.nm);
        if (now - stoppedAt >= DEMO_CLEARANCE_MS && layout && sheetRef.current !== 'taxi') {
          cleared = true;
          // To the field's usual apron (Västerås: apron 4), else the nearest.
          const text = demoClearance(layout, [here.lat, here.lon], parseClearance(arrivalApron(trip.arrival.code, layout), layout).to ?? { kind: 'apron' });
          const route = text ? taxiRoute(layout, [here.lat, here.lon], parseClearance(text, layout)) : null;
          if (text && route) setTaxi({ code: trip.arrival.code, text, route });
        }
      }
      const taxiing = taxiRef.current?.route ?? null;
      if (st.phase === 'landed' && st.kt === 0 && taxiing) {
        taxiAlong(taxiing, dtMs, now, plan.arrFt);
        return;
      }
      st = demoStep(st, dtMs / 1000, plan);
      const p = positionAlong(path, st.nm);
      setFix({ lat: p.lat, lon: p.lon, speedKt: Math.round(st.kt), trackDeg: p.trackDeg, altFt: st.altFt, accuracyM: 5, at: now, vsFpm: st.vsFpm });
    };
    tick();
    const id = setInterval(tick, 500);
    return () => clearInterval(id);
  }, [started, canDemo]);

  // The map.
  const container = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<L.Map | null>(null);
  /** Holds the map's controls, outside the element that turns in track-up. */
  const chrome = React.useRef<HTMLDivElement>(null);
  // The map's tile layers, redrawn once the offline save is done: a tile the server refused while
  // the flight started (too many requests) is never asked for again, so it would stay blank.
  const tileLayers = React.useRef<{ redraw: () => void }[]>([]);
  /** The map's frame, to size the turning square. */
  const frame = React.useRef<HTMLDivElement>(null);
  const [frameSize, setFrameSize] = React.useState<{ w: number; h: number } | null>(null);
  React.useLayoutEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => setFrameSize(s => (s && s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [started]);
  /** The reporting points, a layer of their own so they can be switched off; it outlives a redrawn map. */
  const vrpLayer = React.useRef(L.layerGroup());
  const fixLayer = React.useRef(L.layerGroup());
  const navaidLayer = React.useRef(L.layerGroup());
  /** The airspace borders, drawn closer in than openAIP's picture goes. */
  const borderLayer = React.useRef(L.layerGroup());
  const obstacleLayer = React.useRef(L.layerGroup());
  const spotLayer = React.useRef(L.layerGroup());
  const trafficLayer = React.useRef(L.layerGroup());
  const groupLayer = React.useRef(L.layerGroup());
  /** The last leg and the way in to the runway: drawn by itself, as it changes with the runway. */
  const arrivalLayer = React.useRef(L.layerGroup());
  const dtoLayer = React.useRef(L.layerGroup());
  const taxiLayer = React.useRef(L.layerGroup());
  /** After a go-around: the circuit to fly round again. */
  const circuitLayer = React.useRef(L.layerGroup());
  /** The fields' runways and taxiways (OpenStreetMap), drawn when zoomed in. */
  const layoutLayer = React.useRef(L.layerGroup());
  const [layouts, setLayouts] = React.useState<Record<string, AirportLayout>>({});
  const layoutsRef = React.useRef(layouts);
  /** The fields the server has answered for once (with a layout or without): the demo waits for its departure's. */
  const layoutsAnswered = React.useRef(new Set<string>());
  /** Counts the maps made, so what's set on the map is set again on a new one. */
  const [mapGen, setMapGen] = React.useState(0);
  layoutsRef.current = layouts;
  // The runway on the artificial horizon: the landing one within 10 NM of it, else the takeoff one
  // while on it or just past it (each drawn only when ahead).
  const landingOnHorizon = React.useMemo(() => (trip && arrival
    ? horizonRunwayOf(trip.arrival, arrival.landing, arrival.points[arrival.points.length - 1], layouts[trip.arrival.code] ?? null)
    : null), [trip, arrival, layouts]);
  const landingRef = React.useRef(landingOnHorizon);
  landingRef.current = landingOnHorizon;
  const takeoffRef = React.useRef<HorizonRunway | null>(null);
  const takeoffRwyRef = React.useRef<string | null>(null);
  const sheetRef = React.useRef(sheet);
  sheetRef.current = sheet;
  const takeoffOnHorizon = React.useMemo(() => (trip && takeoff && rollStart
    ? horizonRunwayOf(trip.departure, takeoff, rollStart, depLayout)
    : null), [trip, takeoff, rollStart, depLayout]);
  takeoffRef.current = takeoffOnHorizon;
  takeoffRwyRef.current = takeoff?.runway ?? null;
  // The flight director (optional, on the horizon): the route as flown, at the planned vertical path.
  const vertical = React.useMemo(() => (trip && flown.length > 1 ? verticalPlan(flown, {
    depFt: trip.departure.elevationFt ?? 0, arrFt: trip.arrival.elevationFt ?? 0, cruiseFt: cruiseAltFt,
    climbFpm: climb && climb.fpm > 0 ? climb.fpm : 600, climbKt: climb && climb.kt > 30 ? climb.kt : Math.round((cruiseKt > 40 ? cruiseKt : 100) * 0.7),
    cruiseKt: cruiseKt > 40 ? cruiseKt : 100,
  }) : null), [trip, flown, cruiseAltFt, climb, cruiseKt]);
  /** The map zooms itself by the phase of flight until the pilot zooms. */
  const autoZoom = React.useRef(true);
  /** Set while the map zooms itself, so its own zoom isn't taken for the pilot's. */
  const zooming = React.useRef(false);
  /** Close in when slow (on the ground), closer when low near the departure or arrival; 10 en route. */
  const zoomFor = (f: Fix): number => {
    if ((f.speedKt ?? 0) < AUTO_ZOOM_SLOW_KT) {
      // Taxiing, rolling or landing at a field whose layout is drawn: close enough to read the taxiways.
      const atField = Object.values(layoutsRef.current).some(l => {
        const p = l.features.find(x => x.kind === 'runway')?.points[0];
        return p && distanceNm(p[0], p[1], f.lat, f.lon) <= TAXI_ZOOM_NM;
      });
      return atField ? TAXI_ZOOM : 13;
    }
    // Taking off (until past the runway's end or 300 ft up) and low on the way in: the field's layout in view.
    const fieldAt = Object.values(layoutsRef.current).find(l => {
      const p = l.features.find(x => x.kind === 'runway')?.points[0];
      return p && distanceNm(p[0], p[1], f.lat, f.lon) <= TAXI_ZOOM_NM;
    });
    const elevation = fieldAt ? [...route, ...airfields].find(a => a.code === fieldAt.code)?.elevationFt : null;
    if (fieldAt && elevation != null && f.altFt != null) {
      const z = runwayZoom({ aglFt: f.altFt - elevation, vsFpm: f.vsFpm, overRunway: overRunway([fieldAt], f) });
      if (z != null) return z;
    }
    const fields = route.length ? [route[0], route[route.length - 1]] : [];
    const nearField = fields.find(a => distanceNm(a.lat, a.lon, f.lat, f.lon) <= AUTO_ZOOM_NEAR_NM);
    if (nearField && f.altFt != null && f.altFt - (nearField.elevationFt ?? 0) < AUTO_ZOOM_LOW_FT) return 12;
    return 10;
  };
  const own = React.useRef<{
    marker: L.Marker; glide: L.Polygon; direct: L.Polyline; trail: L.Polyline; trend: L.Polyline; ticks: L.Marker[];
  } | null>(null);
  /** Where the aircraft has been, for the trail on the map. */
  const trailRef = React.useRef<TrackPoint[]>([]);
  /** Off block, takeoff, landing and on block, as the fixes come (kept on the device for a reload). */
  const blockRef = React.useRef<BlockLog>(newBlockLog());
  const [blockLog, setBlockLog] = React.useState<BlockLog>(blockRef.current);
  /** What the server has: the airspace overlay, and the self-hosted base map (undefined until asked). */
  const [status, setStatus] = React.useState<MapStatus | null | undefined>(undefined);
  React.useEffect(() => {
    let live = true;
    Promise.resolve().then(() => fetchMapStatus()).then(s => { if (live) setStatus(s ?? null); }, () => { if (live) setStatus(null); });
    return () => { live = false; };
  }, []);
  const ownBasemap = basemapCovers(status, route);
  React.useEffect(() => {
    if (!started || !container.current || status === undefined) return;
    const map = L.map(container.current, { zoomSnap: 0.5, minZoom: 5, maxZoom: 18, attributionControl: false, zoomControl: false });
    L.control.attribution({ prefix: false, position: 'bottomleft' }).addTo(map);
    L.control.zoom({ position: 'topright' }).addTo(map);
    // The zoom buttons and credits stay put when the map turns: their box moves out of the map's element.
    const controls = (map as unknown as { _controlContainer?: HTMLElement })._controlContainer;
    if (controls && chrome.current) chrome.current.appendChild(controls);
    let live = true;
    const airspace = () => {
      if (live && status?.airspace) {
        const layer = cachedTileLayer(AIRSPACE_TILE_URL, {
          minZoom: status.minZoom, maxZoom: Math.min(status.maxZoom, AIRSPACE_MAX_ZOOM), attribution: OPENAIP_CREDIT,
          className: 'airspace-tiles',
        }).addTo(map);
        tileLayers.current.push({ redraw: () => layer.redraw() });
      }
    };
    const osm = () => {
      if (live) L.tileLayer(OSM_URL, { maxZoom: 19, attribution: OSM_CREDIT, className: 'basemap-tiles' }).addTo(map);
    };
    // Our own vector base map where it covers the route (kept offline); else OpenStreetMap's, online only.
    if (ownBasemap && status?.basemap) {
      const { maxZoom } = status.basemap;
      import('protomaps-leaflet')
        .then(({ leafletLayer }) => {
          if (!live) return;
          const base = leafletLayer({
            url: BASEMAP_TILE_URL, maxDataZoom: maxZoom, maxZoom: 19, lang: 'en', attribution: PROTOMAPS_CREDIT,
            flavor: document.documentElement.classList.contains('dark') ? 'dark' : 'light',
            className: document.documentElement.classList.contains('dark') ? 'basemap-tiles basemap-dark' : 'basemap-tiles',
          }) as unknown as L.Layer & { rerenderTiles: () => void };
          base.addTo(map);
          tileLayers.current.push({ redraw: () => base.rerenderTiles() });
          // Its data goes to zoom 11: closer in (at a field), OpenStreetMap's own tiles over it when online (credited above).
          L.tileLayer(OSM_URL, { minZoom: CLOSE_TILES_ZOOM, maxZoom: 19, className: 'basemap-tiles' }).addTo(map);
        }, osm)
        .then(airspace);
    } else {
      osm();
      airspace();
    }
    labelsByZoom(map, container.current);
    const pts = flownBase.map(a => L.latLng(a.lat, a.lon));
    // Without a route the map starts over Sweden, and follows the aircraft once the GPS has it.
    const startAt = pts[0] ?? L.latLng(fix?.lat ?? 62, fix?.lon ?? 16);
    // Up to the last point before the arrival: the way in is drawn by itself (it changes with the runway).
    const body = pts.slice(0, -1);
    if (body.length > 1) {
      L.polyline(body, { color: '#ffffff', weight: 7, opacity: 0.8, interactive: false, className: 'nav-route-casing' }).addTo(map);
      L.polyline(body, { color: ROUTE_COLOR, weight: 4, interactive: false, className: 'nav-route-line' }).addTo(map);
    }
    flownBase.slice(0, -1).forEach((a, i) => L.circleMarker([a.lat, a.lon], { radius: a.type === 'point' && i === 1 && climbOut ? 4 : 6, color: '#ffffff', weight: 2, fillColor: ROUTE_COLOR, fillOpacity: 1 })
      .bindTooltip(upright(baseLabels[i]), { permanent: true, direction: 'right', offset: [8, 0], className: 'route-map-label' }).addTo(map));
    // Closer in than openAIP's picture: the airspace borders, under the route.
    const borders = () => {
      if (map.getZoom() > AIRSPACE_MAX_ZOOM) borderLayer.current.addTo(map); else borderLayer.current.remove();
    };
    borders();
    map.on('zoomend', borders);
    arrivalLayer.current.addTo(map);
    dtoLayer.current.addTo(map);
    taxiLayer.current.addTo(map);
    circuitLayer.current.addTo(map);
    addLayoutPanes(map);
    layoutLayer.current.addTo(map);
    map.on('zoomend', () => drawAirportLayouts(layoutLayer.current, Object.values(layoutsRef.current), map.getZoom()));
    obstacleLayer.current.addTo(map);
    spotLayer.current.addTo(map);
    trafficLayer.current.addTo(map);
    groupLayer.current.addTo(map);
    map.attributionControl?.addAttribution(TRAFFIC_CREDIT);
    navaidLayer.current.addTo(map);
    fixLayer.current.addTo(map);
    vrpLayer.current.addTo(map);
    const trail = L.polyline(trailRef.current.map(p => [p.lat, p.lon] as [number, number]),
      { color: '#1e3a8a', weight: 3, opacity: 0.75, interactive: false }).addTo(map);
    const glide = L.polygon([], { color: '#16a34a', weight: 2, dashArray: '6 6', fill: false, interactive: false }).addTo(map);
    const direct = L.polyline([], { color: '#dc2626', weight: 4, dashArray: '10 8', interactive: false }).addTo(map);
    const marker = L.marker(startAt, {
      icon: L.divIcon({ className: 'nav-ownship', iconSize: [32, 32], html: AIRPLANE_SVG }),
      keyboard: false, interactive: false, zIndexOffset: 1000,
    }).addTo(map);
    // Where the aircraft will be on this track at this ground speed: a line to 3 minutes, ticks at each minute.
    const trend = L.polyline([], { color: '#0f172a', weight: 2.5, opacity: 0.8, dashArray: '6 6', interactive: false, className: 'nav-trend' }).addTo(map);
    const ticks = TREND_MINUTES.map(() => L.marker(startAt, {
      icon: L.divIcon({ className: 'trend-tick', iconSize: [12, 12], html: '<span></span>' }),
      keyboard: false, interactive: false, opacity: 0,
    }).addTo(map));
    own.current = { marker, glide, direct, trail, trend, ticks };
    if (pts.length > 1) map.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 10 });
    else map.setView(startAt, fix ? 10 : 6);
    // The AIP's noise-sensitive areas, from the app's own data (offline too; not in openAIP's tiles): once the map has its view.
    noiseLayer().addTo(map);
    drawAirportLayouts(layoutLayer.current, Object.values(layoutsRef.current), map.getZoom());
    map.on('dragstart', () => setFollow(false));
    // A zoom the pilot made (not ours) stops the automatic one until Centre.
    map.on('zoomstart', () => { if (!zooming.current) autoZoom.current = false; });
    map.on('zoomend', () => { zooming.current = false; });
    mapRef.current = map;
    setMapGen(g => g + 1);
    // The map's box changes when a page opens below it or the tablet turns: Leaflet must measure again.
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => map.invalidateSize());
    resized?.observe(container.current);
    return () => { live = false; resized?.disconnect(); map.remove(); mapRef.current = null; own.current = null; tileLayers.current = []; };
  }, [started, status, ownBasemap, route, flownBase, baseLabels, climbOut]);

  // The last leg and the way in to the runway, redrawn when the runway changes.
  React.useEffect(() => {
    const group = arrivalLayer.current;
    group.clearLayers();
    if (!mapRef.current || flownBase.length < 2) return;
    const from = flownBase.length - 2;
    const tail = flown.slice(from), names = flownLabels.slice(from);
    const line = tail.map(a => L.latLng(a.lat, a.lon));
    L.polyline(line, { color: '#ffffff', weight: 7, opacity: 0.8, interactive: false, className: 'nav-route-casing' }).addTo(group);
    L.polyline(line, { color: ROUTE_COLOR, weight: 4, interactive: false, className: 'nav-route-line' }).addTo(group);
    tail.slice(1).forEach((a, j) => {
      const i = j + 1, end = i === tail.length - 1, join = i === 1 && tail.length > 2;
      L.circleMarker([a.lat, a.lon], { radius: end ? 6 : join ? 4 : 3, color: '#ffffff', weight: 2, fillColor: ROUTE_COLOR, fillOpacity: 1 })
        .bindTooltip(upright(names[i]), { permanent: true, direction: 'right', offset: [8, 0], className: `route-map-label${end || join ? '' : ' nav-arrival-turn'}` })
        .addTo(group);
    });
  }, [flown, flownLabels, flownBase, mapGen]);

  // Visual reporting points: the route's airports' (given), and every other one near the route. Shown or not, as the pilot likes.
  const [nearVrps, setNearVrps] = React.useState<Vrp[]>(() => resumed?.nearVrps ?? []);
  React.useEffect(() => {
    let live = true;
    if (area.length === 0) return;
    Promise.resolve().then(() => reportingPointsNear(area)).then(list => { if (live && list.length) setNearVrps(list); }, () => undefined);
    return () => { live = false; };
  }, [route]);
  const vrps = React.useMemo(() => {
    const seen = new Set<string>();
    return [...reportingPoints, ...nearVrps].filter(p => {
      const key = `${p.name}@${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
      return !seen.has(key) && !!seen.add(key);
    });
  }, [reportingPoints, nearVrps]);
  const [showVrp, toggleVrp] = useShown(SHOW_VRP_KEY, true);
  const [nightSetting, cycleNight] = useNightSetting();
  // The AIP's IFR/GNSS fixes near the route.
  const [showFix, toggleFix] = useShown(SHOW_FIX_KEY, true);
  const fixes = React.useMemo(() => fixesNear(area, VRP_CORRIDOR_NM), [area]);
  React.useEffect(() => {
    const layer = fixLayer.current;
    layer.clearLayers();
    if (!showFix) return;
    fixes.forEach(p => L.marker([p.lat, p.lon], {
      icon: L.divIcon({ className: 'fix-marker', iconSize: [9, 9] }), keyboard: false, interactive: false,
    }).bindTooltip(upright(p.name), { permanent: true, direction: 'right', offset: [4, 0], className: 'route-map-label fix-label' }).addTo(layer));
  }, [fixes, showFix]);
  React.useEffect(() => {
    const layer = borderLayer.current;
    layer.clearLayers();
    (airspacesNow ?? []).forEach(a => {
      if (a.polygon.length < 3) return;
      L.polygon(a.polygon.map(([lon, lat]) => [lat, lon] as [number, number]), { ...airspaceBorder(a), fill: false, interactive: false })
        .addTo(layer);
    });
  }, [airspacesNow]);
  // The AIP's en-route radio navaids (VOR, DME) near the route, labelled with what to tune.
  const [showNavaid, toggleNavaid] = useShown(SHOW_NAVAID_KEY, true);
  const navaids = React.useMemo(() => navaidsNear(area, NAVAID_RANGE_NM), [area]);
  React.useEffect(() => {
    const layer = navaidLayer.current;
    layer.clearLayers();
    if (!showNavaid) return;
    navaids.forEach(n => L.marker([n.lat, n.lon], {
      icon: L.divIcon({ className: 'navaid-marker', iconSize: [22, 22], html: navaidSvg(n) }), keyboard: false, title: navaidText(n),
    }).bindTooltip(upright(`${n.ident} ${n.frequency ?? n.channel ?? ''}`.trim()), { permanent: true, direction: 'right', offset: [6, 0], className: 'route-map-label navaid-label' })
      .bindPopup(navaidPopup(n), { className: 'navaid-popup', closeButton: false, autoPan: false })
      .addTo(layer));
  }, [navaids, showNavaid]);
  // The obstacles (Sweden's from the AIP, the others from openAIP): on the map near the route, and called out when one is ahead.
  const [showObstacle, toggleObstacle] = useShown(SHOW_OBSTACLE_KEY, true);
  const { data: obstacleData } = useObstacles(area, OBSTACLE_RANGE_NM);
  // Those around the aircraft, wherever it goes, for the one ahead; asked for anew only as it moves some miles.
  const nearLat = fix ? Math.round(fix.lat * 10) / 10 : null, nearLon = fix ? Math.round(fix.lon * 10) / 10 : null;
  const nearHere = React.useMemo(() => (nearLat != null && nearLon != null ? [{ lat: nearLat, lon: nearLon }] : []), [nearLat, nearLon]);
  const { data: obstaclesHere, loading: obstaclesLoading, failed: obstaclesFailed } = useObstacles(nearHere, OBSTACLE_RANGE_NM);
  const routeObstacles = React.useMemo(
    () => (obstacleData ? obstaclesAlong(obstacleData.obstacles, area, () => cruiseAltFt, OBSTACLE_RANGE_NM) : []),
    [obstacleData, area, cruiseAltFt]);
  React.useEffect(() => {
    const layer = obstacleLayer.current;
    layer.clearLayers();
    if (!showObstacle || !obstacleData) return;
    routeObstacles.forEach(o => {
      const warn = o.clearanceFt < OBSTACLE_MARGIN_FT;
      L.marker([o.lat, o.lon], {
        icon: L.divIcon({ className: warn ? 'obstacle-marker obstacle-marker--warn' : 'obstacle-marker', iconSize: [22, 22], html: obstacleSvg(o, warn) }),
        keyboard: false, title: obstacleText(o),
      }).bindPopup(obstaclePopup(o, obstacleData.dates), { className: 'navaid-popup', closeButton: false, autoPan: false }).addTo(layer);
    });
  }, [routeObstacles, showObstacle, obstacleData]);
  // Other traffic (ADS-B, online only), asked every few seconds around the aircraft.
  const [showTraffic, toggleTraffic] = useShown(SHOW_TRAFFIC_KEY, true);
  // The main view, the map or the horizon (once flying), and the other one in a small window if wanted;
  // with the map the main view, the HUD's tapes can be on it too.
  const { main: mainView, setMain: setMainView, inset: showInset, toggleInset, mapHud, toggleMapHud } = useViews();
  // Taxiing at a field whose layout is drawn: the airport map from above only, no horizon (the main view
  // chosen comes back on the takeoff roll). On the way in only once rolled past the touchdown zone, and
  // the horizon again for a go-around (see airportMapNow).
  const [taxiing, setTaxiing] = React.useState(false);
  React.useEffect(() => {
    const kt = fix?.speedKt ?? 0;
    const atField = !!fix && Object.values(layouts).some(l => l.features.some(f => (f.kind === 'runway' || f.kind === 'taxiway')
      && f.points.some(p => distanceNm(fix.lat, fix.lon, p[0], p[1]) <= TAXI_FIELD_NM)));
    const r = landingOnHorizon;
    const near = !!fix && !!r && distanceNm(fix.lat, fix.lon, r.start.lat, r.start.lon) <= 3;
    const on = near && fix && r ? alongRunway(r, fix) : null;
    setTaxiing(was => airportMapNow(was, {
      atField, kt, vsFpm: fix?.vsFpm ?? null, airborne: blockLog.phase === 'airborne',
      landing: on && r ? { ...on, halfWidthM: r.widthM / 2, touchdownZoneEndM: touchdownZoneEndM(runwayAxis(r).lengthM) } : null,
      aboveFieldFt: near && r && fix?.altFt != null ? fix.altFt - r.elevationFt : null,
    }));
  }, [fix, layouts, landingOnHorizon, blockLog.phase]);
  const horizonMain = mainView === 'horizon' && !!started && !taxiing;
  /** The horizon as the main view on a phone: the status in a row along the top, the waypoint pointer at the bottom. */
  const narrowHorizon = horizonMain && !!frameSize && frameSize.w > 0 && frameSize.w < ROSE_FULL_W;
  /** The horizon is seen: the main view, or in the window over the map. */
  const horizonOn = !!started && !taxiing && (horizonMain || showInset);
  // What the map shows, in a menu: closed on a phone unless the pilot opened it, so it doesn't cover
  // the altitude. Over the full horizon it starts closed each time, on every screen.
  const [mapMenuOpen, toggleMapMenu] = useShown(MENU_OPEN_KEY,
    typeof window === 'undefined' || (window.innerWidth >= MENU_COLUMN_W && window.innerHeight >= MENU_COLUMN_H));
  const [horizonMenuOpen, setHorizonMenuOpen] = React.useState(false);
  const menuOpen = horizonMain ? horizonMenuOpen : mapMenuOpen;
  const [trackUp, toggleTrackUp] = useShown(TRACK_UP_KEY, true);
  const [showProfile, toggleProfile] = useShown(SHOW_PROFILE_KEY, true);
  const [showFd, toggleFd] = useShown(SHOW_FD_KEY, false);
  const [groundCover, toggleGroundCover] = useShown(GROUND_COVER_KEY, true);
  const profileFits = !!profile && profile.legs.length > 0 && !!frameSize && frameSize.w >= PROFILE_MIN_W && frameSize.h >= PROFILE_MIN_H;
  const strip = profileFits && showProfile && !!started ? PROFILE_H + 12 : 0;
  /** The horizon inset's (or, swapped, the small map's) width. */
  const insetW = Math.round(Math.max(150, Math.min(280, (frameSize?.w ?? 360) * 0.42)));
  // Turned while following the aircraft; looking round (a drag) shows north up until Centre.
  const rotated = trackUp && follow && !!started && !!frameSize;
  const bearingRef = React.useRef(0);
  const bearing = React.useMemo(() => {
    bearingRef.current = rotated ? nextBearing(bearingRef.current, fix?.trackDeg ?? null) : 0;
    return bearingRef.current;
  }, [rotated, fix?.trackDeg]);
  // With the profile along the bottom, the aircraft sits low in what is left of the view above it.
  const trackUpAt = frameSize && strip ? (TRACK_UP_AT * (frameSize.h - strip)) / frameSize.h : TRACK_UP_AT;
  // In the inset the same, in its own window (inside its border).
  const insetInner = insetW - 2 * INSET_BORDER;
  const box = !rotated || !frameSize ? null
    : horizonMain ? trackUpFrame(insetInner, insetInner) : trackUpFrame(frameSize.w, frameSize.h, trackUpAt);
  // Turned, Leaflet would read a drag the wrong way round: it doesn't drag, a drag shows north up instead,
  // and pinches zoom about the aircraft.
  React.useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    container.current?.classList.toggle('nav-track-up', rotated);
    const opts = map.options as L.MapOptions;
    if (rotated) { map.dragging.disable(); map.doubleClickZoom.disable(); opts.touchZoom = 'center'; opts.scrollWheelZoom = 'center'; }
    else { map.dragging.enable(); map.doubleClickZoom.enable(); opts.touchZoom = true; opts.scrollWheelZoom = true; }
    map.invalidateSize({ pan: false });
    if (fix) map.panTo([fix.lat, fix.lon], { animate: false });
  }, [rotated, box?.size, mapGen, horizonMain]);
  const press = React.useRef<{ x: number; y: number; id: number } | null>(null);
  // The turn rate from the track as the fixes come, for the HUD's bank.
  const turn = React.useRef<TurnState | null>(null);
  const turnDps = React.useMemo(() => {
    if (!fix) return 0;
    // The demo flies faster than the clock: its turn rate is in its own seconds.
    const at = started === 'demo' && demoClock.current.real === fix.at ? demoClock.current.demo : fix.at;
    if (turn.current?.at !== at) turn.current = nextTurn(turn.current, fix.trackDeg, at, fix.speedKt);
    return turn.current.dps;
  }, [fix]);
  const [trafficList, setTrafficList] = React.useState<Traffic[] | null>(null);
  const [trafficFailed, setTrafficFailed] = React.useState(false);
  const ownship = React.useRef(newOwnship());
  const fixRef = React.useRef<Fix | null>(null);
  fixRef.current = fix;
  const hasFix = fix != null;
  // Flying together: our position sent, the others' shown (not in the demo, which only looks). Awareness
  // only: no warnings from them, their positions as old as their last connection, or their transponder's.
  const group = useActiveGroup();
  const { members: groupMembers, failed: groupFailed } = useGroupPositions(group, fixRef, started === 'gps' && hasFix, !!started && signedIn);
  const groupRef = React.useRef({ group, members: groupMembers });
  groupRef.current = { group, members: groupMembers };
  const pairing = React.useRef(newGroupPairing());
  /** The others' transponders, by call sign: they're group members, not traffic. */
  const [groupTraffic, setGroupTraffic] = React.useState<Record<string, Traffic>>({});
  React.useEffect(() => {
    // From the first position on (not before: it's asked around the aircraft).
    if (!started || !hasFix) return;
    let live = true;
    const ask = () => {
      const f = fixRef.current;
      if (!f) return;
      fetchTraffic(f.lat, f.lon, TRAFFIC_RANGE_NM).then(
        list => {
          if (!live) return;
          // Our own transponder is in the feed too: found (by registration, or flying with us) and left out.
          // So are the others' flying together with us: shown as them (see groupFlight).
          const g = groupRef.current;
          const names = [registrationRef.current, g.group?.callSign];
          pairing.current = g.group ? nextGroupPairing(pairing.current, g.members ?? [], withoutOwnship(list, ownship.current, names), fixRef.current ?? f) : newGroupPairing();
          const paired = new Set(Object.values(pairing.current.pairs));
          ownship.current = nextOwnship(ownship.current, fixRef.current ?? f, list, names, paired);
          const rest = withoutOwnship(list, ownship.current, names);
          const theirs: Record<string, Traffic> = {};
          Object.entries(pairing.current.pairs).forEach(([callSign, hex]) => {
            const t = rest.find(x => x.hex === hex);
            if (t) theirs[callSign] = t;
          });
          setGroupTraffic(theirs);
          setTrafficList(rest.filter(t => !paired.has(t.hex)));
          setTrafficFailed(false);
        },
        () => { if (live) setTrafficFailed(true); });
    };
    ask();
    const id = setInterval(ask, TRAFFIC_POLL_MS);
    return () => { live = false; clearInterval(id); };
  }, [started, hasFix]);
  const traffic = React.useMemo(() => (fix && trafficList ? trafficNear(fix, trafficList) : []), [fix, trafficList]);
  const conflict = traffic.find(t => t.conflict) ?? null;
  React.useEffect(() => {
    const layer = trafficLayer.current;
    layer.clearLayers();
    if (!showTraffic) return;
    traffic.forEach(t => {
      const near = t.dAltFt != null && Math.abs(t.dAltFt) <= TRAFFIC_ALERT_FT;
      const cls = t.conflict ? 'traffic-marker traffic-marker--conflict' : near ? 'traffic-marker traffic-marker--near' : 'traffic-marker';
      L.marker([t.lat, t.lon], {
        icon: L.divIcon({ className: cls, iconSize: [26, 26],
          html: `<svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" style="transform: rotate(${t.trackDeg ?? 0}deg)">`
            + '<path d="M13 3 L19 21 L13 17 L7 21 Z"/></svg>' }),
        keyboard: false, title: `${trafficName(t)} ${t.type ?? ''}`.trim(), zIndexOffset: 500,
      }).bindTooltip(upright(`${relativeAltText(t)} ${trafficName(t)}`.trim()), { permanent: true, direction: 'right', offset: [8, 0], className: 'route-map-label traffic-label' })
        .addTo(layer);
    });
  }, [traffic, showTraffic]);
  const groupOthers = React.useMemo(() => othersNear(fix, withTrafficPositions(groupMembers ?? [], groupTraffic)), [fix, groupMembers, groupTraffic]);
  React.useEffect(() => {
    const layer = groupLayer.current;
    layer.clearLayers();
    groupOthers.forEach(m => {
      const old = ageText(m.ageS);
      const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      L.marker([m.lat, m.lon], {
        icon: L.divIcon({ className: `group-marker${old ? ' group-marker--old' : ''}`, iconSize: [28, 28],
          html: `<svg width="28" height="28" viewBox="0 0 26 26" aria-hidden="true" style="transform: rotate(${m.trackDeg ?? 0}deg)">`
            + '<path d="M13 3 L19 21 L13 17 L7 21 Z"/></svg>' }),
        keyboard: false, title: m.callSign, zIndexOffset: 600,
      }).bindTooltip(upright(esc(`${relativeHundreds(m.dAltFt)} ${m.callSign}${old ? ` · ${old}` : ''}`.trim())),
        { permanent: true, direction: 'right', offset: [8, 0], className: 'route-map-label group-label' })
        .addTo(layer);
    });
  }, [groupOthers]);
  // On the ground (parked, taxiing, rolling out): no warnings spoken, and no obstacle "ahead" (the mast
  // by the apron is no threat to a taxiing aircraft). Ground speed too, so a flight whose takeoff
  // wasn't seen (navigation started in the air) is never taken for one on the ground.
  const quietOnGround = blockLog.phase !== 'airborne' && (fix?.speedKt ?? 0) < GROUND_MAX_KT;
  // Whatever the layer shows: the one ahead is always called out.
  // Landing (on final or over the runway, not climbing away): nothing past the threshold, which the
  // aircraft won't get to. A go-around brings them back.
  const landingNow = !!fix && !!landingOnHorizon && !directTo && landingOn(fix, landingOnHorizon);
  const ahead = React.useMemo(
    () => (fix && obstaclesHere && !quietOnGround
      ? obstacleAhead(landingNow && landingOnHorizon ? shortOfThreshold(obstaclesHere.obstacles, landingOnHorizon) : obstaclesHere.obstacles,
        fix, fix.trackDeg, fix.altFt, Math.max(OBSTACLE_AHEAD_NM, ((fix.speedKt ?? 0) * 1.5) / 60))
      : null),
    [fix, obstaclesHere, quietOnGround, landingNow, landingOnHorizon]);
  const aipStale = (showFix && fixes.length > 0 && fixesOutOfDate()) ? fixesAiracText()
    : (showNavaid && navaids.length > 0 && navaidsOutOfDate()) ? navaidsAiracText() : null;
  React.useEffect(() => {
    const layer = vrpLayer.current;
    layer.clearLayers();
    if (!showVrp) return;
    vrps.forEach(p => L.marker([p.lat, p.lon], {
      icon: L.divIcon({ className: p.compulsory ? 'vrp-marker vrp-marker--compulsory' : 'vrp-marker', iconSize: [12, 11] }),
      keyboard: false, interactive: false,
    }).bindTooltip(upright(p.name), { permanent: true, direction: 'top', offset: [0, -4], className: 'route-map-label vrp-label nav-vrp-label' }).addTo(layer));
  }, [vrps, showVrp]);

  // A GPS flight keeps what it shows on the device as it loads, for carrying on after a reload.
  React.useEffect(() => {
    if (started === 'gps') updateNavSession({ airfields, nearVrps });
  }, [started, airfields, nearVrps]);

  // On start, the route's map is kept for flying without a connection.
  const [offline, setOffline] = React.useState<OfflineProgress | null>(null);
  React.useEffect(() => {
    // Without a route: everything within OFFLINE_AREA_NM of where the aircraft is (again as it goes on).
    if (!started || status === undefined || !canKeepOffline()) return;
    const keep = trip ? route : areaCenter ? [areaCenter] : null;
    if (!keep) return;
    const buffer = trip ? undefined : () => OFFLINE_AREA_NM;
    const urls = offlineUrls(keep, status, buffer);
    if (!urls.length) return;
    const abort = new AbortController();
    setOffline({ done: 0, total: urls.length, failed: 0 });
    keepOffline(urls, setOffline, abort.signal).then(p => {
      setOffline(p);
      if (!abort.signal.aborted) tileLayers.current.forEach(l => l.redraw());
    }, () => undefined);
    return () => abort.abort();
  }, [started, trip, status, ownBasemap, route, areaCenter]);

  // The direct-to on the map: from where it was chosen to the point and back to the route, in the direct-to's colour.
  React.useEffect(() => {
    const group = dtoLayer.current;
    group.clearLayers();
    if (!mapRef.current || !dtoPlan || !dto) return;
    const line = dtoPlan.route.slice(0, dto.point.kind === 'route' ? 2 : 3).map(a => L.latLng(a.lat, a.lon));
    L.polyline(line, { color: '#ffffff', weight: 7, opacity: 0.8, interactive: false }).addTo(group);
    L.polyline(line, { color: '#c026d3', weight: 4, dashArray: '10 6', interactive: false }).addTo(group);
    if (dto.point.kind !== 'route') {
      L.circleMarker([dto.point.lat, dto.point.lon], { radius: 6, color: '#ffffff', weight: 2, fillColor: '#c026d3', fillOpacity: 1 })
        .bindTooltip(upright(`D→ ${dto.point.code}`), { permanent: true, direction: 'right', offset: [8, 0], className: 'route-map-label' })
        .addTo(group);
    }
  }, [dto, dtoPlan, mapGen]);
  // The taxi route on the map: over the field's drawing, to where to stop.
  React.useEffect(() => {
    const group = taxiLayer.current;
    group.clearLayers();
    if (!mapRef.current || !taxi) return;
    const line = taxi.route.points;
    L.polyline(line, { color: '#3b0764', weight: 9, opacity: 0.7, interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(group);
    L.polyline(line, { color: '#e879f9', weight: 5, interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(group);
    const end = line[line.length - 1];
    L.circleMarker(end, { radius: 7, color: '#ffffff', weight: 2, fillColor: '#dc2626', fillOpacity: 1 })
      .bindTooltip(upright(taxi.route.endName.replace(/^holding point /, 'HP ').toUpperCase()), { permanent: true, direction: 'right', offset: [8, 0], className: 'route-map-label' })
      .addTo(group);
  }, [taxi, mapGen]);
  // What direct-to can find without a connection: the airfields, VRPs, IFR fixes and navaids.
  const allFixes = React.useMemo(() => fixesIn(-90, -180, 90, 180), []);
  const dtoPoints = React.useMemo((): DtoPoint[] => [
    ...airfields.map(a => ({ kind: 'airport' as const, code: a.code, name: [a.name, a.municipality].filter(Boolean).join(', '), lat: a.lat, lon: a.lon, elevationFt: a.elevationFt })),
    ...vrps.map(v => ({ kind: 'vrp' as const, code: v.name, name: v.compulsory ? 'compulsory' : '', lat: v.lat, lon: v.lon })),
    ...allFixes.map(f => ({ kind: 'fix' as const, code: f.name, name: f.routes, lat: f.lat, lon: f.lon })),
    ...NAVAIDS.map(n => ({ kind: 'navaid' as const, code: n.ident, name: `${n.name} ${n.type}${n.frequency ? ` ${n.frequency}` : ''}`, lat: n.lat, lon: n.lon })),
  ], [airfields, vrps, allFixes]);
  /** Choose a direct-to: from here, the route's next waypoint (as planned, not as any earlier direct-to has it) kept to go back to. */
  const pickDto = (point: DtoPoint) => {
    if (!fix) return;
    const planned = flown.length > 1 ? activeLeg(flown, fix) : null;
    setDto({ from: { lat: fix.lat, lon: fix.lon }, point, next: planned ? planned.index + 1 : 0 });
    setDirectTo(null);
    setDiverting(false);
    setFollow(true);
    setSheet(null);
  };

  // On the ground at a field whose layout is loaded: a taxi clearance can be drawn on it.
  const onGround = !!fix && (fix.speedKt ?? 0) < TAXI_MAX_KT;
  const taxiField = React.useMemo(() => {
    if (!fix) return null;
    let best: { code: string; layout: AirportLayout; nm: number } | null = null;
    for (const [code, l] of Object.entries(layouts)) {
      const pts = l.features.filter(f => f.kind === 'runway' || f.kind === 'taxiway').flatMap(f => f.points);
      if (!pts.length) continue;
      const nm = Math.min(...pts.map(p => distanceNm(fix.lat, fix.lon, p[0], p[1])));
      if (nm <= TAXI_FIELD_NM && (!best || nm < best.nm)) best = { code, layout: l, nm };
    }
    return best;
  }, [fix, layouts]);
  // Where to park after landing: the field's usual apron (Västerås: apron 4, GA), else the nearest.
  const parkAt = taxiField ? arrivalApron(taxiField.code, taxiField.layout) : 'APRON';
  const taxiAt = taxi && fix ? taxiProgress(taxi.route, [fix.lat, fix.lon]) : null;
  // Taking off (or flying away): the taxi route has done its job.
  const tooFastForTaxi = !!fix && (fix.speedKt ?? 0) > TAXI_MAX_KT + 5;
  React.useEffect(() => { if (tooFastForTaxi) setTaxi(null); }, [tooFastForTaxi]);
  // At the holding point: the way onto the runway and down it, to follow when cleared to line up.
  const atHold = !!taxi && !!taxiAt && taxiAt.toGoM < TAXI_THERE_M && taxi.route.endName.startsWith('holding point');
  const holdRunway = taxi ? /\bRWY (\d{2}[LRC]?)$/.exec(taxi.route.endName)?.[1] ?? null : null;
  const lineUpRunway = holdRunway ?? clearedRunway ?? takeoff?.runway ?? null;
  const lineUpRoute = React.useMemo(() => {
    const layout = taxi ? layouts[taxi.code] : null;
    if (!atHold || !taxi || !layout || !lineUpRunway) return null;
    return lineUp(layout, taxi.route.points[taxi.route.points.length - 1], lineUpRunway);
  }, [atHold, taxi, layouts, lineUpRunway]);
  const lineUpLayer = React.useRef(L.layerGroup());
  React.useEffect(() => {
    const group = lineUpLayer.current;
    group.clearLayers();
    const map = mapRef.current;
    if (!map || !lineUpRoute || !lineUpRunway) return;
    group.addTo(map);
    L.polyline(lineUpRoute.points, { color: '#ffffff', weight: 8, opacity: 0.8, interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(group);
    L.polyline(lineUpRoute.points, { color: '#c026d3', weight: 4, dashArray: '10 8', interactive: false, lineCap: 'round', lineJoin: 'round' }).addTo(group);
    L.circleMarker(lineUpRoute.entry, { radius: 6, color: '#ffffff', weight: 2, fillColor: '#c026d3', fillOpacity: 1, interactive: false })
      .bindTooltip(upright(`LINE UP RWY ${lineUpRunway} · WHEN CLEARED`), { permanent: true, direction: 'left', offset: [-8, 0], className: 'route-map-label' })
      .addTo(group);
  }, [lineUpRoute, lineUpRunway, mapGen]);

  const arrivalMetar = trip?.points?.find(p => p.role === 'ARRIVAL')?.metar ?? null;
  // On the way in, on the horizon: the arrival's METAR wind on the landing runway, a small rose (runway
  // up) under the status in the corner, from WIND_RUNWAY_NM.
  // Narrower than ROSE_FULL_W (a phone), the full rose would cover the speed tape: one row instead.
  const landingRose = horizonMain && fix && landingOnHorizon && arrivalMetar
    && distanceNm(fix.lat, fix.lon, landingOnHorizon.start.lat, landingOnHorizon.start.lon) <= WIND_RUNWAY_NM
    ? windRose(landingOnHorizon.ident, runwayAxis(landingOnHorizon).headingDeg, arrivalMetar) : null;
  // On the way in, the arrival's METAR wind by its runway on the map: a small arrow the way it blows.
  const nearArrival = !!fix && !!landingOnHorizon
    && distanceNm(fix.lat, fix.lon, landingOnHorizon.start.lat, landingOnHorizon.start.lon) <= WIND_RUNWAY_NM;
  const mapWind = nearArrival && landingOnHorizon && arrivalMetar?.windDirTrue != null && arrivalMetar.windKt != null
    && arrivalMetar.windKt >= WIND_SHOWN_KT
    ? { runway: landingOnHorizon, fromTrue: arrivalMetar.windDirTrue, kt: arrivalMetar.windKt, gustKt: arrivalMetar.gustKt ?? null } : null;
  const mapWindKey = mapWind ? `${mapWind.runway.ident}|${mapWind.fromTrue}|${mapWind.kt}|${mapWind.gustKt}` : '';
  const windLayer = React.useRef(L.layerGroup());
  React.useEffect(() => {
    const group = windLayer.current;
    group.clearLayers();
    const map = mapRef.current;
    if (!map || !mapWind) return;
    group.addTo(map);
    const { lengthM, headingDeg } = runwayAxis(mapWind.runway);
    // Beside the touchdown zone, upwind of the centreline, so it doesn't cover the runway.
    const tdz = endAlong(mapWind.runway.start, headingDeg, Math.min(300, lengthM / 3) / 0.3048);
    const at = endAlong(tdz, mapWind.fromTrue, 120 / 0.3048);
    const to = (mapWind.fromTrue + 180) % 360;
    const words = `${pad3(mapWind.fromTrue)}°/${mapWind.kt}${mapWind.gustKt ? `G${mapWind.gustKt}` : ''}`;
    L.marker([at.lat, at.lon], {
      icon: L.divIcon({
        className: 'runway-wind', iconSize: [26, 26], iconAnchor: [13, 13],
        html: `<svg width="26" height="26" viewBox="-13 -13 26 26" aria-hidden="true" style="transform: rotate(${to}deg); opacity: .85">`
          + '<path d="M0 10 V-8 M-5 -3 L0 -9 L5 -3" fill="none" stroke="#0f172a" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/>'
          + '<path d="M0 10 V-8 M-5 -3 L0 -9 L5 -3" fill="none" stroke="#0284c7" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
      }),
      interactive: false, keyboard: false, title: `Wind ${words}`,
    }).bindTooltip(upright(words), { permanent: true, direction: 'right', offset: [10, 0], className: 'route-map-label' }).addTo(group);
  }, [mapWindKey, mapGen]);

  // Where everything is now.
  const leg = fix && navRoute.length > 1 ? activeLeg(navRoute, fix) : null;
  // On the profile: how far along the planned route (measured as the chart does) and how high.
  const routeNm = React.useMemo(() => routeLengthNm(route), [route]);
  const chartNm = React.useMemo(() => (profile ? profile.legs.flatMap(l => l.segments)
    .reduce((m, sg) => Math.max(m, sg.segment.startNm + sg.segment.distanceNm), 0) : 0), [profile]);
  const onPlan = strip && fix && route.length > 1 ? activeLeg(route, fix) : null;
  const profileAt = onPlan && routeNm > 0 ? { nm: (onPlan.alongNm / routeNm) * chartNm, ft: fix?.altFt ?? null } : null;
  /** The circuit after a go-around or a touch and go (see the approach watch below). */
  const [goAround, setGoAround] = React.useState<GoAroundCircuit | null>(null);
  // Round a circuit (after a go-around or a touch and go): its next point, not the threshold behind.
  const circuitTarget = goAround && !dto ? goAround.points[goAround.next] : null;
  const target = directTo ?? circuitTarget ?? (navRoute.length === 0 ? null : leg ? navRoute[leg.index + 1] : navRoute[navRoute.length - 1]);
  const targetLabel = directTo ? directTo.code : circuitTarget && goAround ? `${goAround.code} ${circuitTarget.label}` : navRoute.length === 0 ? 'none' : leg ? navLabels[leg.index + 1] : navLabels[navLabels.length - 1];
  const toTarget = fix && target ? bearingDistance(fix, target) : null;
  // Night colours (a dark map) after sunset where the aircraft is, unless set always on or off.
  // The app's colours: with dark ones, the horizon a little darker too (night colours: much darker).
  const { resolved: resolvedTheme } = useTheme();
  const night = nightSetting === 'on' || (nightSetting === 'auto' && !!fix && isAfterSunset(new Date(fix.at), fix.lat, fix.lon));
  // The heading to fly there, magnetic as the planner's nav log (MH): corrected for the forecast wind
  // at cruise (best glide when it's the emergency's Direct-to).
  const headingTas = directTo && !diverting ? (bestGlideKt && bestGlideKt > 30 ? bestGlideKt : cruiseKt > 30 ? cruiseKt : 70)
    : cruiseKt > 30 ? cruiseKt : 100;
  const magneticHeading = toTarget && fix
    ? Math.round(toMagnetic(headingFor(toTarget.deg, headingTas, wind), variationAt(fix.lat, fix.lon, new Date(fix.at)))) % 360 : null;
  const here = fix && airspacesNow ? airspacesHere(airspacesNow, fix, fix.altFt) : null;
  const sweden = fix ? swedenControlAt(fix.lat, fix.lon) : null;
  // The next controlled airspace within 10 NM, along the route or straight to the Direct-to field.
  const routeCrossings = React.useMemo(() => crossingsAlong(navRoute, airspacesNow ?? []), [navRoute, airspacesNow]);
  // Without a route: straight ahead on the track.
  const ahead10 = fix && navRoute.length === 0 && fix.trackDeg != null
    ? [{ code: 'here', lat: fix.lat, lon: fix.lon }, { code: 'ahead', ...pointAhead(fix, fix.trackDeg, NEXT_AIRSPACE_NM) }] : null;
  const insideIds = new Set((here?.inside ?? []).map(a => a.id));
  // A prohibited, restricted or danger area within 3 minutes, straight ahead or on the turn being flown:
  // get permission (or turn away).
  const restricted = fix && airspacesNow ? restrictedAhead(fix, airspacesNow, insideIds, turnDps) : null;
  // Once no longer ahead (entered, or turned away), its permission is forgotten: the next time warns again.
  const restrictedId = restricted?.airspace.id ?? null;
  React.useEffect(() => { if (!restrictedId) setPermittedId(null); }, [restrictedId]);
  const next = !fix || !airspacesNow ? null
    : directTo ? nextAirspace(crossingsAlong([{ code: 'here', lat: fix.lat, lon: fix.lon }, directTo], airspacesNow), 0, fix.altFt, insideIds)
      : ahead10 ? nextAirspace(crossingsAlong(ahead10, airspacesNow), 0, fix.altFt, insideIds)
        : leg ? nextAirspace(routeCrossings, leg.alongNm, fix.altFt, insideIds) : null;
  // Climbing into the airspace above, and the call due before the next controlled airspace.
  const floor = fix && here ? floorAhead(here.above, fix.altFt, fix.vsFpm) : null;
  const callMin = fix ? callDue(next, fix.speedKt) : null;
  const callId = callMin != null && next ? next.airspace.id : null;
  const [calledId, setCalledId] = React.useState<string | null>(null);
  React.useEffect(() => { if (!callId) setCalledId(null); }, [callId]);
  // To the arrival along the route: the fuel there, and whether it's before the end of daylight.
  const flownNm = React.useMemo(() => routeLengthNm(navRoute), [navRoute]);
  const toGoNm = leg ? Math.max(0, flownNm - leg.alongNm) : null;
  const fuelNow = fix && fuel ? fuelState(fuel, blockLog.takeoffAt, fix.at, toGoNm, fix.speedKt) : null;
  const fuelLow = !!fuelNow && !!fuel && (fuelNow.minutesToReserve <= FUEL_WARN_MIN
    || (fuelNow.atDestinationL != null && fuelNow.atDestinationL < fuel.reserveLiters));
  const etaAt = fix && toGoNm != null && fix.speedKt != null && fix.speedKt > 30 ? fix.at + (toGoNm / fix.speedKt) * 3_600_000 : null;
  const daylight = fix ? daylightWarning(fix.at, etaAt, trip ? trip.arrival : fix) : null;
  const [daylightSeen, setDaylightSeen] = React.useState<string | null>(null);
  // Descending to the arrival: its altimeter setting from the METAR (QNH, or inHg in the US), to set.
  const qnhDue = !!fix && !!trip && altimeterSetting(arrivalMetar) != null && (fix.vsFpm ?? 0) < -300
    && distanceNm(fix.lat, fix.lon, trip.arrival.lat, trip.arrival.lon) <= QNH_NM;
  const [qnhSet, setQnhSet] = React.useState(false);
  // On final for the planned runway: the arrival's METAR wind on it.
  const finalTo = fix && landingOnHorizon && !directTo && onFinal(fix, landingOnHorizon) ? landingOnHorizon : null;
  const windOnFinal = finalTo
    ? finalWind(arrivalMetar, courseDeg(finalTo.start.lat, finalTo.start.lon, finalTo.end.lat, finalTo.end.lon)) : null;
  const metarAgeMin = arrivalMetar?.observedAt && fix ? (fix.at - Date.parse(arrivalMetar.observedAt)) / 60_000 : null;
  // The wind on the runway in use: a tailwind or a crosswind beyond the aircraft's, before the takeoff
  // (the cleared runway may not be the wind's) and on the way in.
  const departureMetar = trip?.points?.find(p => p.role === 'DEPARTURE')?.metar ?? null;
  // Before the takeoff: the departure's QNH (its own METAR's, or the nearest station's), to set.
  const departureQnhDue = !!fix && altimeterSetting(departureMetar) != null && (blockLog.phase === 'parked' || blockLog.phase === 'taxi-out');
  const [departureQnhSet, setDepartureQnhSet] = React.useState(false);
  const ageOf = (m: typeof arrivalMetar) => (m?.observedAt && fix ? (fix.at - Date.parse(m.observedAt)) / 60_000 : null);
  const departureWind = (runway: string) => {
    const end = runwayEndFor(trip?.departure.runways ?? [], runway);
    return end ? runwayWindCheck(departureMetar, end.headingDeg, 'takeoff', maxCrosswindKt, ageOf(departureMetar)) : null;
  };
  const takeoffWind = takeoff && fix && trip && blockLog.takeoffAt == null && (fix.speedKt ?? 0) < 40
    && distanceNm(fix.lat, fix.lon, trip.departure.lat, trip.departure.lon) <= 3
    ? runwayWindCheck(departureMetar, takeoff.headingDeg, 'takeoff', maxCrosswindKt, ageOf(departureMetar)) : null;
  const landingWind = arrival ? runwayWindCheck(arrivalMetar, arrival.landing.headingDeg, 'landing', maxCrosswindKt, metarAgeMin) : null;
  // One tank at a time: switched every half hour on a flight of an hour or more.
  const [tankSwitchedAt, setTankSwitchedAt] = React.useState<number | null>(null);
  const toGoMinutes = etaAt != null && fix ? (etaAt - fix.at) / 60_000 : null;
  const switchTanks = !!fuel?.switchTanks && !!fix && tankSwitchDue(blockLog.takeoffAt, tankSwitchedAt, fix.at, toGoMinutes);
  // The DA40: the pump on for the switch, then off again a minute and a half later.
  const [pumpOn, setPumpOn] = React.useState(false);
  const pumpOffDue = pumpOn && !!fix && tankSwitchedAt != null && fix.at - tankSwitchedAt >= PUMP_OFF_AFTER_MS;
  const nearestStill = React.useMemo(() => (fix ? nearestAirfields(airfields, fix, fix.altFt, ratio, 8) : []), [fix, airfields, ratio]);
  const groundFt = nearestStill[0]?.airport.elevationFt ?? null;
  // A go-around (or a touch and go) noticed from the GPS: the circuit to fly, its side and height.
  const approachWatch = React.useRef<ApproachWatch>(newApproachWatch());
  /** The restricted area the pilot has permission for: not warned of again while it stays ahead. */
  const [permittedId, setPermittedId] = React.useState<string | null>(null);
  /** A flight plan marked as filed in the planner: reminded of after landing. */
  const [filedPlan, setFiledPlan] = React.useState<FiledPlan | null>(() => loadFiledPlan());
  const nearFix = nearestStill[0];
  React.useEffect(() => {
    if (!fix) return;
    const elev = nearFix?.airport.elevationFt;
    const near = nearFix && elev != null && fix.altFt != null ? { code: nearFix.airport.code, aglFt: fix.altFt - elev, nm: nearFix.nm } : null;
    const { watch, goAround: began } = watchApproach(approachWatch.current, fix, near);
    approachWatch.current = watch;
    // A touch and go is a landing, for the log (unless the roll was slow enough to have counted already).
    if (began?.touchAndGo) {
      const log = blockRef.current, at = began.touchAndGo.at ?? fix.at;
      if (log.landingAt == null || at - log.landingAt > TOUCH_AND_GO_SAME_MS) {
        blockRef.current = { ...log, landings: log.landings + 1, landingAt: at };
        setBlockLog(blockRef.current);
        if (started === 'gps') storeBlockLog(blockRef.current);
      }
    }
    if (began && nearFix) {
      const field = nearFix.airport, end = runwayAlong(field, began.trackDeg);
      if (!end) return;
      const controlled = isControlledField(field, airspacesNow);
      const show = (published: 'LEFT' | 'RIGHT' | null) => {
        const side = published ?? 'LEFT';
        setGoAround({
          code: field.code, runway: end.runway, side, published: published != null, controlled,
          circuitFt: circuitAltitude(field).ft, circuitKnown: circuitAltitude(field).known,
          points: circuitPattern(field, end, side, layoutsRef.current[field.code] ?? null),
          next: 1,
        });
      };
      // Without a connection (in the air), the standard left-hand one.
      loadAerodrome(field.code).then(a => show(a?.code === field.code ? a.circuits.find(c => c.runway === end.runway)?.direction ?? null : null),
        () => show(null));
    }
    // Round the circuit: the next point once one is reached or passed.
    if (goAround) {
      const next = circuitNext(goAround.points, goAround.next, fix);
      if (next !== goAround.next) setGoAround({ ...goAround, next });
    }
    // Landed, or gone from the field: the circuit is put away.
    if (goAround && ((fix.speedKt ?? 0) < 35 || !nearFix || nearFix.airport.code !== goAround.code || nearFix.nm > 5)) setGoAround(null);
  }, [fix]);
  React.useEffect(() => {
    const group = circuitLayer.current;
    group.clearLayers();
    if (!goAround) return;
    const line = goAround.points.map(p => L.latLng(p.lat, p.lon));
    L.polyline(line, { color: '#ffffff', weight: 6, opacity: 0.7, interactive: false }).addTo(group);
    L.polyline(line, { color: '#d97706', weight: 3, dashArray: '8 6', interactive: false }).addTo(group);
    goAround.points.slice(1, -1).forEach(p => L.circleMarker([p.lat, p.lon], { radius: 3, color: '#ffffff', weight: 2, fillColor: '#d97706', fillOpacity: 1 })
      .bindTooltip(upright(p.label), { permanent: true, direction: 'right', offset: [6, 0], className: 'route-map-label' }).addTo(group));
  }, [goAround, mapGen]);

  // The layouts of the departure and arrival, and of any field the aircraft is at (landing elsewhere).
  const atFieldCode = nearestStill[0] && nearestStill[0].nm <= TAXI_ZOOM_NM ? nearestStill[0].airport.code : null;
  const layoutCodes = React.useMemo(() => {
    const ends = route.length ? [route[0], route[route.length - 1]].filter(a => a.type !== 'point').map(a => a.code) : [];
    return Array.from(new Set([...ends, ...(atFieldCode ? [atFieldCode] : [])])).filter(Boolean).join(',');
  }, [route, atFieldCode]);
  React.useEffect(() => {
    if (!started || !layoutCodes) return;
    // Asked again every few minutes until the server has it (its map source is often busy).
    return keepLoadingLayouts(layoutCodes.split(',').filter(c => !layoutsRef.current[c]),
      (code, l) => setLayouts(all => ({ ...all, [code]: l })), undefined, code => layoutsAnswered.current.add(code));
  }, [started, layoutCodes]);
  React.useEffect(() => {
    const map = mapRef.current;
    if (map) drawAirportLayouts(layoutLayer.current, Object.values(layouts), map.getZoom());
  }, [layouts]);
  // The glide in the wind at this altitude and over the terrain, where they're known.
  const glideIn = React.useMemo<GlideInput | null>(() => (fix?.altFt != null ? {
    at: fix, altFt: fix.altFt, ratio, tasKt: bestGlideKt && bestGlideKt > 30 ? bestGlideKt : 70, wind, terrain, groundFt: groundFt ?? 0,
  } : null), [fix, ratio, bestGlideKt, wind, terrain, groundFt]);
  const glideEdge = React.useMemo(() => (glideIn ? glideArea(glideIn) : []), [glideIn]);
  const glideReach = React.useMemo(() => {
    if (!glideIn || glideEdge.length === 0) return null;
    const nm = glideEdge.map(p => bearingDistance(glideIn.at, p).nm);
    return { min: Math.min(...nm), max: Math.max(...nm) };
  }, [glideIn, glideEdge]);
  const nearest = React.useMemo(() => (glideIn
    ? nearestStill.map(n => ({ ...n, reachable: reachesField(glideIn, n.airport, n.nm, n.deg, ARRIVAL_MARGIN_FT) }))
    : nearestStill), [nearestStill, glideIn]);
  const glideNm = fix?.altFt != null && groundFt != null ? glideRangeNm(fix.altFt - groundFt, ratio) : null;
  // What the ground is (fields, forest, water, built-up), from the base map's tiles (kept offline along
  // the route): for the horizon's ground, the landing spots in an emergency, and the ditching checklist.
  // For the horizon: a circle ahead, as far out as the ground is drawn at this height (further, higher up).
  const horizonFarNm = fix?.altFt != null ? groundFarNm(fix.altFt - (groundFt ?? 0)) : 11;
  const horizonCover = sheet !== 'emergency' && horizonOn && groundCover;
  const coverRadiusNm = sheet === 'emergency' ? Math.max(6, Math.min(15, (glideReach?.max ?? 5) + 1))
    : horizonCover ? Math.ceil(horizonFarNm / 2 + 2) : 2;
  const coverCenter = React.useMemo(() => {
    if (!started || !fix) return null;
    if (!horizonCover || fix.trackDeg == null) return fix;
    // Moved on in whole steps, so the tiles wanted change only now and then.
    const p = pointAhead(fix, fix.trackDeg, horizonFarNm / 2);
    return { lat: Math.round(p.lat * 50) / 50, lon: Math.round(p.lon * 25) / 25 };
  }, [started, fix, horizonCover, horizonFarNm]);
  const cover = useCover(coverCenter, coverRadiusNm);
  // In an emergency: the best places to put down off an airfield, worked out again as the aircraft
  // moves (every few seconds at most) or more of the map comes in.
  const [spots, setSpots] = React.useState<LandingSpot[] | null>(null);
  const spotsFor = React.useRef<{ at: number; lat: number; lon: number; cover: unknown } | null>(null);
  React.useEffect(() => {
    if (sheet !== 'emergency') { spotsFor.current = null; return undefined; }
    if (!glideIn || !cover) return undefined;
    const last = spotsFor.current;
    if (last && last.cover === cover && Date.now() - last.at < 5000 && distanceNm(last.lat, last.lon, glideIn.at.lat, glideIn.at.lon) < 0.3) return undefined;
    const t = setTimeout(() => {
      spotsFor.current = { at: Date.now(), lat: glideIn.at.lat, lon: glideIn.at.lon, cover };
      setSpots(landingSpots(glideIn, cover, new Date()));
    }, 0);
    return () => clearTimeout(t);
  }, [sheet, glideIn, cover]);
  const iceNow = fix ? iceSeason(fix.lat, new Date()) : false;
  // Too close to the ground away from an airfield, or rising ground ahead (with the terrain loaded).
  const terrainNow = React.useMemo(
    () => (fix ? terrainAlert(fix, fix.trackDeg, fix.altFt, fix.speedKt, fix.vsFpm ?? null, terrain, airfields) : null),
    [fix, terrain, airfields]);
  const fineRoute = React.useMemo(() => finely(route), [route]);
  // Off the route line, the ground close around the aircraft (finer than the route's grid), fetched as it flies.
  const nearGround = useGroundNear(started ? fix : null);
  const aglFt = React.useMemo(() => {
    if (fix?.altFt == null) return null;
    // The best estimate, not the highest ground around (that is for the warnings): the readout is a height.
    const under = groundEstimate(fix, offRoute(fineRoute, fix), ground, nearGround) ?? groundEstimate(fix, null, null, terrain);
    return under == null ? null : Math.max(0, Math.floor((fix.altFt - under) / 50) * 50);
  }, [fix, fineRoute, ground, nearGround, terrain]);
  // Low is expected at an airfield: no colours there.
  const aglClass = aglFt == null || (fix && airfields.some(f => distanceNm(fix.lat, fix.lon, f.lat, f.lon) <= NEAR_FIELD_NM)) ? 'text-slate-300'
    : aglFt < LOW_AGL_FT ? 'font-bold text-red-400' : aglFt < CAUTION_AGL_FT ? 'font-bold text-amber-300' : 'text-slate-300';
  // Low over water and coming down, away from an airfield: the ditching checklist (or, frozen in its season, the ice).
  const coverHere = cover && fix ? cover(fix) : null;
  // Over water the surface is flat: the nearest terrain sample will do where the finer ground isn't known.
  const surfaceFt = fix ? terrainAt(terrain, fix) : null;
  const aglWater = aglFt ?? (fix?.altFt != null && surfaceFt != null ? fix.altFt - surfaceFt : null);
  const ditching = !!fix && (coverHere === Cover.LAKE || coverHere === Cover.SEA) && aglWater != null && aglWater < DITCHING_AGL_FT
    && (fix.vsFpm ?? 0) < -100 && (fix.speedKt ?? 0) > 30
    && !airfields.some(f => distanceNm(fix.lat, fix.lon, f.lat, f.lon) <= NEAR_FIELD_NM);
  const onIce = ditching && coverHere === Cover.LAKE && iceNow;

  // The emergency track (lib/emergencyUpload): on a GPS flight, while the emergency page is open (and
  // ten minutes after), every fix and what the pilot does there go to the server. With consent (these
  // terms from version 2) and the setting on; nothing to tap.
  const [shareEmergency] = useEmergencyTrack();
  const [flightId, setFlightId] = React.useState<string | null>(null);
  const [emergencyTrack, setEmergencyTrack] = React.useState<EmergencyState | null>(null);
  const uploader = React.useRef<EmergencyUploader | null>(null);
  // Read when sending, so a settings change doesn't start the flight's uploader again.
  const userRef = React.useRef(user);
  userRef.current = user;
  const registrationRef = React.useRef(registration);
  registrationRef.current = registration;
  const emergencyAllowed = !!user && shareEmergency && ((user.navTermsVersion ?? 0) >= NAV_TERMS_VERSION || acceptedHere(user.id));
  React.useEffect(() => {
    if (started !== 'gps' || !flightId) return undefined;
    const api: EmergencyApi = {
      start: async (id, reg) => {
        try {
          return await startEmergencyTrack(id, reg);
        } catch (e) {
          // Accepted on this device while offline: the account learns of it first.
          const u = userRef.current;
          if (e instanceof ApiError && e.status === 403 && u && acceptedHere(u.id)) {
            await acceptNavTerms(NAV_TERMS_VERSION);
            return startEmergencyTrack(id, reg);
          }
          throw e;
        }
      },
      send: sendEmergencyBatch,
      end: endEmergencyTrack,
    };
    const up = new EmergencyUploader({ flightId, registration: registrationRef.current?.trim() || null, api, onChange: setEmergencyTrack });
    uploader.current = up;
    const timer = setInterval(() => up.tick(), 1000);
    return () => { clearInterval(timer); up.tick(); if (uploader.current === up) uploader.current = null; };
  }, [started, flightId]);
  React.useEffect(() => { uploader.current?.setAllowed(emergencyAllowed); }, [emergencyAllowed, started, flightId]);
  React.useEffect(() => {
    if (started === 'gps' && fix) {
      uploader.current?.record({
        lat: fix.lat, lon: fix.lon, altFt: fix.altFt, speedKt: fix.speedKt, trackDeg: fix.trackDeg, vsFpm: fix.vsFpm ?? null,
        accuracyM: fix.accuracyM, at: fix.at,
      });
    }
  }, [started, fix]);
  const sheetWas = React.useRef(sheet);
  React.useEffect(() => {
    if (sheet === 'emergency' && sheetWas.current !== 'emergency') uploader.current?.open();
    if (sheet !== 'emergency' && sheetWas.current === 'emergency') uploader.current?.close();
    sheetWas.current = sheet;
  }, [sheet]);
  const directToWas = React.useRef(directTo);
  React.useEffect(() => {
    const up = uploader.current;
    if (directTo) {
      up?.event(directTo.type === 'landing_spot' ? 'LANDING_SPOT' : 'DIRECT_TO',
        `${directTo.code} ${directTo.name} ${directTo.lat.toFixed(4)},${directTo.lon.toFixed(4)}`);
    } else if (directToWas.current) {
      up?.event('DIRECT_TO_CLEARED');
    }
    directToWas.current = directTo;
  }, [directTo]);
  React.useEffect(() => { if (ditching) uploader.current?.event('WARNING', onIce ? 'over ice' : 'ditching'); }, [ditching, onIce]);
  const terrainKind = terrainNow?.kind ?? null;
  React.useEffect(() => { if (terrainKind) uploader.current?.event('WARNING', `terrain: ${terrainKind}`); }, [terrainKind]);
  const checklistOpened = (title: string) => (e: React.SyntheticEvent<HTMLDetailsElement>) => {
    if (e.currentTarget.open) uploader.current?.event('CHECKLIST', title);
  };
  // The landing spots on the map while the emergency page is open, or one is flown to: each its run, landed along the arrow.
  const spotsShown = sheet === 'emergency' || directTo?.type === 'landing_spot' ? spots : null;
  React.useEffect(() => {
    const layer = spotLayer.current;
    layer.clearLayers();
    (spotsShown ?? []).forEach((sp, i) => {
      const run: Array<[number, number]> = [[sp.start.lat, sp.start.lon], [sp.end.lat, sp.end.lon]];
      L.polyline(run, { color: '#0f172a', weight: 9, opacity: 0.7, interactive: false }).addTo(layer);
      L.polyline(run, { color: sp.kind === 'water' ? '#38bdf8' : sp.kind === 'ice' ? '#e0f2fe' : '#4ade80', weight: 5, interactive: false }).addTo(layer);
      const tip = pointAhead(sp.end, sp.headingDeg + 180, 0.06);
      [-150, 150].forEach(side => {
        const barb = pointAhead(sp.end, sp.headingDeg + side, 0.06);
        L.polyline([[barb.lat, barb.lon], [sp.end.lat, sp.end.lon]], { color: '#f8fafc', weight: 3, interactive: false }).addTo(layer);
      });
      L.marker([tip.lat, tip.lon], { icon: L.divIcon({ className: 'spot-label', html: '', iconSize: [0, 0] }), interactive: false, keyboard: false })
        .bindTooltip(`${i + 1} ${spotName(sp.kind)}`, { permanent: true, direction: 'right', offset: [8, 0], className: 'route-map-label' })
        .addTo(layer);
    });
  }, [spotsShown, mapGen]);
  // The horizon's picture: the ground by what it is, obstacles, traffic and the next waypoint.
  // (Without the colours, one plain ground: the obstacles, traffic and waypoint are still drawn on it.)
  // Worked out again for each frame the horizon draws (LiveAttitude), from where the aircraft is then.
  // In the air, the view looks where the nose points (the track less the crab into the wind), as out of
  // the windscreen; the flight path marker shows the track. Near a field, its METAR's wind (the surface
  // wind, on final); elsewhere the forecast's at this height.
  const airborne = blockLog.phase === 'airborne';
  const viewWind = React.useMemo(() => {
    if (!airborne || !fix) return null;
    const lowNear = (p: { lat: number; lon: number; elevationFt?: number | null } | null | undefined) => !!p
      && distanceNm(fix.lat, fix.lon, p.lat, p.lon) <= VIEW_METAR_NM && (fix.altFt == null || fix.altFt - (p.elevationFt ?? 0) <= VIEW_METAR_AGL_FT);
    const near = trip && lowNear(trip.arrival) ? arrivalMetar : trip && lowNear(trip.departure) ? departureMetar : null;
    const m = near ? metarWind(near) : null;
    if (m && near) return { wind: m, from: `${near.station} METAR` };
    return wind ? { wind, from: 'forecast' } : null;
  }, [airborne, fix, trip, arrivalMetar, departureMetar, wind]);
  const winter = React.useMemo(() => { const d = forecast ? snowNow(forecast.f) : null; return d != null && d >= WINTER_SNOW_M; }, [forecast]);
  const horizonAt = React.useCallback((f: LiveFix): HorizonPicture => {
    // Not in the flare and on the runway (lower than CRAB_MIN_AGL_FT): the nose is straightened along it there.
    // Near the landing runway its own elevation (the terrain grid can be tens of feet off at a field).
    const nearRunway = landingOnHorizon && distanceNm(f.lat, f.lon, landingOnHorizon.start.lat, landingOnHorizon.start.lon) <= 3;
    const heightFt = nearRunway && f.altFt != null ? f.altFt - landingOnHorizon.elevationFt : aglFt;
    const crab = viewWind && (heightFt == null || heightFt >= CRAB_MIN_AGL_FT) ? headingFromWind(f.trackDeg, f.speedKt, viewWind.wind) : null;
    const eye = eyeOf((crab ? { ...f, trackDeg: crab.headingDeg } : f) as Fix);
    const landing = eye && landingOnHorizon ? runwayPicture(landingOnHorizon, eye) : null;
    const runway = (() => {
      if (!eye) return null;
      if (landing) return landing;
      const out = takeoffOnHorizon ? runwayPicture(takeoffOnHorizon, eye) : null;
      return out && out.nm <= 3 ? out : null;
    })();
    const elevation = target ? (target as { elevationFt?: number | null }).elevationFt : null;
    // On final with the runway in view, the runway is the guidance: no flight director bars over it, and
    // no second marker and name on its threshold (the pointer along the top still says where and how far).
    const onFinal = !!landing && landing.nm <= FINAL_CLEAR_NM && !!landing.threshold && Math.abs(landing.threshold[0]) <= FINAL_AHEAD_DEG;
    const waypoint = eye && target ? waypointSeen(eye, target, elevation ?? terrainAt(terrain, target) ?? groundFt ?? 0, targetLabel) : null;
    return {
      runway,
      fd: showFd && vertical && !directTo && !dto && !onFinal ? flightDirector(flown, vertical, f) : null,
      ground: eye && groundCover && cover ? groundPicture(eye, cover, p => terrainAt(terrain, p) ?? groundFt ?? 0) : [],
      lines: eye && groundCover && cover?.lines ? linesSeen(eye, cover.lines, p => terrainAt(terrain, p) ?? groundFt ?? 0) : [],
      obstacles: eye && showObstacle && obstaclesHere ? obstaclesSeen(eye, obstaclesHere.obstacles, OBSTACLE_MARGIN_FT) : [],
      traffic: eye && showTraffic ? trafficSeen(eye, traffic) : [],
      waypoint: waypoint && onFinal ? { ...waypoint, at: null } : waypoint,
      taxi: taxi && f.trackDeg != null ? taxiSeen(taxi.route, { lat: f.lat, lon: f.lon, trackDeg: f.trackDeg }) : [],
      driftDeg: crab?.driftDeg ?? null,
      windFrom: crab ? viewWind?.from ?? null : null,
    };
  }, [landingOnHorizon, takeoffOnHorizon, showFd, vertical, directTo, dto, flown, groundCover, cover, terrain, groundFt,
    showObstacle, obstaclesHere, showTraffic, traffic, target, targetLabel, taxi, viewWind, arrivalMetar, aglFt]);
  // Dismissed warnings: hidden and quiet until it changes (another aircraft, obstacle or airspace, the fuel
  // down to the reserve) or clears and comes back; terrain comes back after a minute if still there.
  const warningKey: Record<DismissKind, string | null> = {
    traffic: conflict ? conflict.hex : null,
    floor: floor ? floor.airspace.id : null,
    fuel: fuelLow && fuelNow ? (fuelNow.minutesToReserve <= FUEL_WARN_MIN ? 'reserve' : 'destination') : null,
    terrain: terrainNow ? terrainNow.kind : null,
    // By where it is: many have the same name, or none.
    obstacle: ahead ? obstacleKey(ahead) : null,
    water: ditching ? 'water' : null,
  };
  const [dismissed, setDismissed] = React.useState<Partial<Record<DismissKind, { key: string; at: number }>>>({});
  const warningSig = DISMISS_KINDS.map(k => warningKey[k] ?? '').join('|');
  React.useEffect(() => {
    setDismissed(d => {
      const kept = DISMISS_KINDS.filter(k => d[k] && d[k]?.key === warningKey[k]);
      return kept.length === Object.keys(d).length ? d : Object.fromEntries(kept.map(k => [k, d[k]]));
    });
  }, [warningSig]);
  const showWarning = (kind: DismissKind): boolean => {
    const key = warningKey[kind], d = dismissed[kind];
    if (key == null) return false;
    if (!d || d.key !== key) return true;
    return kind === 'terrain' && !!fix && fix.at - d.at >= TERRAIN_REARM_MS;
  };
  const dismiss = (kind: DismissKind) => {
    const key = warningKey[kind];
    if (key != null) setDismissed(d => ({ ...d, [kind]: { key, at: fix?.at ?? Date.now() } }));
  };
  const showTrafficWarning = showWarning('traffic'), showFloor = showWarning('floor'), showFuel = showWarning('fuel');
  const showTerrain = showWarning('terrain'), showObstacleWarning = showWarning('obstacle'), showDitching = showWarning('water');

  React.useEffect(() => {
    const map = mapRef.current, o = own.current;
    if (!map || !o || !fix) return;
    const at = L.latLng(fix.lat, fix.lon);
    o.marker.setLatLng(at);
    // The logged times: shown when one changes, kept on the device in a GPS flight.
    const before = blockRef.current, after = nextBlockLog(before, fix);
    blockRef.current = after;
    if (after.phase !== before.phase || after.landings !== before.landings || after.offBlockAt !== before.offBlockAt) {
      setBlockLog(after);
    }
    if (started === 'gps' && after !== before) storeBlockLog(after);
    const last = trailRef.current[trailRef.current.length - 1];
    if (!last || at.distanceTo([last.lat, last.lon]) >= TRAIL_STEP_M) {
      trailRef.current = thinned([...trailRef.current, { lat: fix.lat, lon: fix.lon, altFt: fix.altFt == null ? null : Math.round(fix.altFt), at: fix.at }]);
      o.trail.addLatLng(at);
      // A GPS flight is kept on the device as it goes (every few points), so a reload doesn't lose it.
      if (started === 'gps' && trailRef.current.length % 5 === 0) storeTrack(trailRef.current);
    }
    const svg = o.marker.getElement()?.querySelector('svg');
    if (svg) {
      // Turned the short way round: from 350° to 10° is 20° right, not 340° left.
      const before = Number(svg.dataset.rotation ?? fix.trackDeg ?? 0);
      const delta = ((((fix.trackDeg ?? before) - before) % 360) + 540) % 360 - 180;
      svg.dataset.rotation = String(before + delta);
      svg.style.transform = `rotate(${before + delta}deg)`;
      svg.style.opacity = fix.trackDeg == null ? '0.6' : '1';
    }
    o.glide.setLatLngs(glideEdge.map(p => [p.lat, p.lon] as [number, number]));
    o.direct.setLatLngs(directTo ? [at, [directTo.lat, directTo.lon]] : []);
    o.direct.setStyle({ color: diverting ? '#0284c7' : '#dc2626' });
    const moving = fix.trackDeg != null && (fix.speedKt ?? 0) > TREND_MIN_KT;
    const ahead = (min: number) => (moving ? pointAhead(fix, fix.trackDeg as number, ((fix.speedKt as number) * min) / 60) : fix);
    const end = ahead(TREND_MINUTES[TREND_MINUTES.length - 1]);
    o.trend.setLatLngs(moving ? [at, [end.lat, end.lon]] : []);
    o.ticks.forEach((t, i) => {
      const min = TREND_MINUTES[i];
      const p = ahead(min);
      t.setLatLng([p.lat, p.lon]).setOpacity(moving ? 1 : 0);
      // "2 min · 2.6 NM" on the later ticks; the first is a dot (the labels would crowd).
      const label = t.getElement()?.querySelector('span');
      if (label) label.textContent = moving && min > 1 ? `${min} min · ${nmText(((fix.speedKt as number) * min) / 60)} NM` : '';
    });
    // Closer in when slow or low near the departure or arrival (rolling, taking off, landing), unless the pilot zoomed.
    if (follow && autoZoom.current) {
      const z = zoomFor(fix);
      if (z !== map.getZoom()) { zooming.current = true; map.setZoom(z, { animate: true }); }
    }
    if (follow) map.panTo(at, { animate: true });
  }, [fix, glideEdge, directTo, diverting, follow, started]);

  const recenter = () => {
    setFollow(true);
    autoZoom.current = true;
    if (fix && mapRef.current) mapRef.current.panTo([fix.lat, fix.lon]);
  };

  /** Starts, the terms accepted first: saved to the account, and on this device in case there's no connection. */
  // Spoken warnings: each said once when it appears (again if it goes and comes back).
  // Kept with the account (Profile → Settings) when signed in, so it follows the pilot.
  const [voiceOn, setVoiceOn] = useVoiceWarnings();
  const toggleVoice = () => setVoiceOn(!voiceOn);
  // The corner status in words, or as icons: icons on a phone unless the pilot chose otherwise.
  const [statusOpen, toggleStatusOpen] = useShown(STATUS_OPEN_KEY, typeof window === 'undefined' || window.innerWidth >= 640);
  const spoken: Array<{ key: string; message: Clip[] }> = [];
  if (conflict && showTrafficWarning) spoken.push({ key: 'traffic', message: ['traffic', clockClip(conflict.clock)] });
  if (terrainNow && showTerrain) spoken.push({ key: `terrain:${terrainNow.kind}`, message: [terrainNow.kind === 'ahead' ? 'terrain-ahead' : 'too-low'] });
  // One of unknown height is shown, not spoken: there can be one after another.
  if (ditching && showDitching) spoken.push({ key: 'water', message: [onIce ? 'over-ice' : 'ditching'] });
  if (ahead && showObstacleWarning && !heightUnknown(ahead)) spoken.push({ key: `obstacle:${obstacleKey(ahead)}`, message: ['obstacle-ahead'] });
  if (restricted && restricted.airspace.id !== permittedId) {
    const kind: Clip = restricted.prohibited ? 'prohibited-ahead' : restricted.airspace.type === 'D' ? 'danger-ahead'
      : restricted.airspace.type === 'NOISE' ? 'noise-ahead' : 'restricted-ahead';
    spoken.push({ key: `restricted:${restricted.airspace.id}`,
      message: restricted.prohibited ? [kind] : [kind, inMinutesClip(restricted.minutes), 'get-permission'] });
  }
  if (floor && showFloor) spoken.push({ key: `floor:${floor.airspace.id}`, message: ['level-off'] });
  if (callMin != null && next && next.airspace.id !== calledId) spoken.push({ key: `call:${next.airspace.id}`, message: ['call-now', inMinutesClip(callMin)] });
  if (fuelLow && fuelNow && showFuel) spoken.push({ key: `fuel:${fuelNow.minutesToReserve <= FUEL_WARN_MIN ? 'reserve' : 'destination'}`,
    message: [fuelNow.minutesToReserve <= FUEL_WARN_MIN ? 'fuel-reserve' : 'fuel-destination'] });
  if (switchTanks) spoken.push({ key: `tanks:${tankSwitchedAt ?? 0}`, message: [fuel?.pumpForSwitch ? 'pump-on-switch-tanks' : 'switch-tanks'] });
  if (pumpOffDue) spoken.push({ key: `pump:${tankSwitchedAt ?? 0}`, message: ['pump-off'] });
  if (daylight && daylight.kind !== daylightSeen) spoken.push({ key: `daylight:${daylight.kind}`, message: [daylight.kind === 'late' ? 'daylight-late' : 'daylight-soon'] });
  // Spoken as a QNH in hPa only: an altimeter setting in inHg (the US) is shown, not said in hPa.
  if (qnhDue && !qnhSet && arrivalMetar?.qnhHpa != null && altimeterSetting(arrivalMetar)?.unit === 'hPa') spoken.push({ key: 'qnh', message: ['set-qnh', ...digitClips(arrivalMetar.qnhHpa)] });
  if (filedPlan && (blockLog.phase === 'taxi-in' || blockLog.phase === 'on-block')) spoken.push({ key: 'close-flight-plan', message: ['close-flight-plan'] });
  const spokenKeys = spoken.map(x => x.key).join('|');
  const said = React.useRef<Set<string>>(new Set());
  React.useEffect(() => {
    // On the ground only the ground's own reminders (close the flight plan); the rest stay on the screen.
    const next = toSay(spoken, said.current, quietOnGround);
    if (voiceOn && started) next.say.forEach(x => say(x.message));
    // Felt as well as heard (and felt with the voice off): once for each new warning or reminder.
    if (started && next.say.length > 0) vibrateWarning();
    said.current = next.said;
  }, [spokenKeys, voiceOn, started, quietOnGround]);
  React.useEffect(() => { if (!voiceOn) hush(); }, [voiceOn]);
  React.useEffect(() => () => hush(), []);

  const begin = (mode: 'gps' | 'demo') => {
    // This tap lets the warnings be heard later.
    unlockVoice();
    if (user && (user.navTermsVersion ?? 0) < NAV_TERMS_VERSION) {
      markAcceptedHere(user.id);
      acceptNavTerms(NAV_TERMS_VERSION).catch(() => undefined);
    }
    if (mode === 'gps') {
      // A flight recorded in the last half hour (the page reloaded) carries on.
      trailRef.current = loadTrack();
      // A new flight is counted for the statistics; one carrying on after a reload isn't.
      if (trailRef.current.length === 0) countUse('navigation');
      // The same flight carries on (its emergency track too); otherwise a new one.
      setFlightId(flightIdFor(trailRef.current.length > 0));
      blockRef.current = (trailRef.current.length ? loadBlockLog() : null) ?? newBlockLog();
      setBlockLog(blockRef.current);
      // A flight with a route carries on after a reload with what it loaded; without one it loads afresh.
      if (trip) {
        saveNavSession({
          trip, airspaces, airspacesFetchedAt, reportingPoints, swedenControl, bestGlideKt, cruiseKt, cruiseAltFt, airfields, nearVrps, climb, fuel,
          registration,
        });
      }
      fullScreen(true);
    }
    setStarted(mode);
  };

  if (!started) {
    const canStart = !!user && (termsAccepted || agreed);
    return (
      <div className="fixed inset-0 z-[2000] flex items-center justify-center overflow-y-auto bg-slate-950/95 p-4 text-slate-100" role="dialog" aria-modal="true" aria-label="Navigation mode">
        <div className="max-w-lg space-y-4">
          <h2 className="text-xl font-semibold">Navigation mode <span className="rounded bg-sky-600 px-1.5 py-0.5 text-xs font-bold text-white">BETA</span></h2>
          {resumed && trip && (
            <p className="rounded-md border border-emerald-500 p-3 text-sm font-semibold">
              Your flight {trip.departure.code} → {trip.arrival.code} was still going when the page closed: carry on with GPS,
              its track and map kept.
            </p>
          )}
          <p className="text-sm">
            A VFR navigation aid: the route on a moving map with your GPS speed, track and altitude, the airspace you&apos;re in,
            the frequencies along the way, and an emergency page with the nearest airfields.
          </p>
          {!user ? (
            <p className="rounded-md border border-amber-500 p-3 text-sm">Sign in to use navigation mode.</p>
          ) : termsAccepted ? (
            <p className="text-sm text-slate-300">
              You remain responsible for the flight: check the AIP and NOTAMs, and navigate by what you see, the official charts
              and your instruments.
            </p>
          ) : (
            <div className="space-y-2 rounded-md border border-slate-600 p-3 text-sm">
              <p className="font-semibold">Before you use it (asked once):</p>
              <ul className="list-disc space-y-1 pl-5 text-slate-300">
                {NAV_TERMS.map(t => <li key={t}>{t}</li>)}
              </ul>
              <label className="flex items-center gap-2 pt-1 font-semibold">
                <input type="checkbox" className="h-5 w-5" checked={agreed} onChange={e => setAgreed(e.target.checked)}/>
                I understand and accept this
              </label>
            </div>
          )}
          <p className="text-xs text-slate-400">
            {trip
              ? <>The route&apos;s map is saved when you start, for flying without a connection: start while you still have one.</>
              : <>No route planned: the airspace, airfields and obstacles around you load as you fly, so keep a connection.</>}
            {' '}Keep the app in front with the screen on.
          </p>
          <p className="text-xs text-slate-400">
            Height above ground (AGL) and the terrain and obstacle warnings come from GPS altitude, samples of a 90 m elevation model and lists of obstacles that are not
            complete (Sweden: the AIP&apos;s of 100 m or more; elsewhere: openAIP&apos;s, unofficial; those of unknown height are shown but not spoken): they can be late or missing. Keep a lookout and your own margins.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!canStart} className="rounded-md bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              onClick={() => begin('gps')}>
              {resumed ? 'Resume with GPS' : 'Start with GPS'}
            </button>
            {trip && (
              <button type="button" disabled={!canStart} className="rounded-md border border-slate-500 px-4 py-2 hover:bg-slate-800 disabled:opacity-40"
                onClick={() => begin('demo')}>
                Demo flight
              </button>
            )}
            <button type="button" className="rounded-md px-4 py-2 text-slate-300 hover:bg-slate-800" onClick={onClose}>Cancel</button>
          </div>
        </div>
      </div>
    );
  }

  const exit = () => {
    fullScreen(false);
    onClose();
  };
  // A GPS flight ends on its own page: save it (signed in) or let it go.
  const close = () => {
    if (started && trailRef.current.length >= 2) setSheet('end');
    else exit();
  };
  closeRef.current = close;
  const cell = 'flex flex-col items-center justify-center bg-slate-950 px-1 py-1 lg:landscape:py-2';
  const big = 'text-xl font-bold tabular-nums leading-tight sm:text-2xl lg:landscape:text-3xl';
  const small = 'text-[10px] uppercase tracking-wide text-slate-400';
  const inside = here?.inside ?? [];
  const severityClass = (a: AirspaceView) => ({
    prohibited: 'bg-red-700', restricted: 'bg-orange-600', clearance: 'bg-blue-700', contact: 'bg-amber-600', info: 'bg-slate-700',
  }[adviceFor(a).severity]);

  return (
    <div className={`safe-area fixed inset-0 z-[2000] flex flex-col bg-slate-950 text-slate-100 lg:landscape:flex-row ${night ? 'nav-night' : ''}`} role="dialog" aria-modal="true" aria-label="Navigation mode">
      {/* Portrait: everything stacked around the map. Landscape (a tablet on the knee): the map, and this panel on the right. */}
      <aside className="contents lg:landscape:order-2 lg:landscape:flex lg:landscape:w-[380px] lg:landscape:shrink-0 lg:landscape:flex-col lg:landscape:border-l lg:landscape:border-slate-700">
        {/* Speed, track, altitude and where to. */}
        <div className="order-1 grid grid-cols-[1fr_1fr_1fr_1.6fr_auto] gap-px border-b border-slate-700 bg-slate-700 lg:landscape:grid-cols-2">
          <div className={cell}><span className={small}>GS kt</span><span className={big}>{fix?.speedKt != null ? Math.round(fix.speedKt) : '-'}</span></div>
          <div className={cell}><span className={small}>TRK °T</span><span className={big}>{fix?.trackDeg != null ? pad3(fix.trackDeg) : '-'}</span></div>
          <div className={cell}><span className={`${small} whitespace-nowrap`}>GPS alt ft</span><span className={big}>{fix?.altFt != null ? ft(fix.altFt) : '-'}</span>
            <span className={`whitespace-nowrap text-[11px] tabular-nums sm:text-xs ${aglClass}`} title="Height above ground, approximate: GPS altitude less the highest ground in the elevation model around here; – where it isn't known closely enough">
              AGL {aglFt == null ? '–' : `≈ ${ft(aglFt)}`}
            </span>
            <span className="whitespace-nowrap text-[11px] tabular-nums text-slate-300 sm:text-xs" data-testid="climb-rate"
              title="Climb (+) or descent (−), ft/min, from the GPS altitude smoothed over the last few seconds">
              {vsText(fix?.vsFpm)}
            </span>
          </div>
          <div className={`${cell} ${directTo ? (diverting ? '!bg-sky-900' : '!bg-red-900') : dto ? '!bg-fuchsia-950' : ''}`}>
            <span className="flex items-center gap-1">
              <span className={small}>{directTo ? (diverting ? 'Divert to' : 'Direct to') : dto && leg?.index === 0 ? 'D→' : 'Next'} {targetLabel}</span>
              {!directTo && (
                <button type="button" aria-label="Direct to" aria-expanded={sheet === 'dto'} data-testid="dto-button"
                  className={`shrink-0 rounded px-1.5 text-xs font-bold leading-5 ${dto ? 'bg-fuchsia-600 text-white' : 'bg-slate-800 text-fuchsia-300 hover:bg-slate-700'}`}
                  onClick={() => setSheet(sheet === 'dto' ? null : 'dto')}>
                  D→
                </button>
              )}
            </span>
            <span className={big}>{toTarget ? `${nmText(toTarget.nm)} NM` : '-'}</span>
            <span className="text-xs tabular-nums text-slate-300">
              {toTarget ? `${pad3(toTarget.deg)}°T · ${eteText(toTarget.nm, fix?.speedKt ?? null)}` : ''}
            </span>
            {magneticHeading != null && (
              <span className="text-xs font-semibold tabular-nums" data-testid="heading-to-fly"
                title={`The heading to fly, magnetic, in the forecast wind${wind ? ` (${windText(wind)})` : ' (none known: the track)'} at ${headingTas} kt`}>
                MH {pad3(magneticHeading)}{wind ? '' : ' (no wind)'}
              </span>
            )}
          </div>
          <button type="button" aria-label="Close navigation mode" onClick={close}
            className="flex items-center justify-center gap-1 bg-slate-950 px-3 hover:bg-slate-800 lg:landscape:order-first lg:landscape:col-span-2 lg:landscape:justify-end lg:landscape:py-1.5 lg:landscape:text-sm">
            {started && trailRef.current.length >= 2
              ? <span className="text-xs font-semibold leading-tight lg:landscape:text-sm">End flight</span>
              : <><span className="hidden lg:landscape:inline">Close</span><X className="h-5 w-5"/></>}
          </button>
        </div>

        {/* The airspace here: one bar, in the colour of what matters most; the rest small on it. */}
        <div className="order-2 text-sm" role="status" aria-label="Airspace here">
          {!fix ? (
            <div className="bg-slate-800 px-3 py-1.5">{gpsError ?? (started === 'demo' ? 'Starting the demo…' : 'Waiting for GPS…')}</div>
          ) : airspacesNow == null ? (
            <div className="bg-slate-800 px-3 py-1.5" data-testid="airspace-not-loaded">
              {airspacesComing ? 'Loading airspace… (the first time for a country can take a few minutes)' : 'Airspace not loaded.'}
            </div>
          ) : (() => {
            const { main, others, minor } = airspaceSummary(inside);
            const classG = !inside.some(isControlled);
            const f = main ? contactFrequencies(main.frequencies)[0] : null;
            const extra = main ? atisAndGround(main.frequencies) : [];
            const below = here?.below[0];
            const above = here?.above[0];
            const nextFreq = next ? contactFrequencies(next.airspace.frequencies)[0] : null;
            const stale = airspacesAt != null && dataAgeDays(airspacesAt) > AIRAC_DAYS;
            return (
              <>
                <div className={`${main ? severityClass(main) : 'bg-emerald-800'} px-3 py-1.5`}>
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    {main ? (
                      <>
                        <strong>{main.name}</strong>
                        <span>{main.icaoClass ? `class ${main.icaoClass}` : main.type} · {main.lower.label}–{main.upper.label}</span>
                        {f && <span className="ml-auto font-semibold tabular-nums">{frequencyText(f)}</span>}
                      </>
                    ) : (
                      <>
                        <strong>Uncontrolled (class G)</strong>
                        {sweden && <span className="ml-auto font-semibold tabular-nums">{swedenControlText(sweden.sector)}</span>}
                      </>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs leading-snug opacity-90">
                    {extra.length > 0 && <span className="tabular-nums">{extra.map(x => `${x.kind} ${x.value}`).join(' · ')}</span>}
                    {others.map(a => {
                      const of = contactFrequencies(a.frequencies)[0];
                      return <span key={a.id}>Also in {a.name}{of ? <span className="tabular-nums"> {frequencyText(of)}</span> : ''}</span>;
                    })}
                    {main && classG && sweden && <span>Class G around · <span className="tabular-nums">{swedenControlText(sweden.sector)}</span></span>}
                    {classG && sweden && (sweden.sector.alternative || sweden.nearby.length > 0) && (
                      <span className="tabular-nums">or {[...(sweden.sector.alternative ? [sweden.sector.alternative] : []), ...sweden.nearby].map(swedenControlText).join(' / ')} (sector boundary)</span>
                    )}
                    {minor.map(a => (
                      <span key={a.id} className="rounded bg-black/25 px-1" title={adviceFor(a).hint}>{minorMark(a)} {a.name}</span>
                    ))}
                    {below && <span>Below: {below.name} to {below.upper.label}</span>}
                    {above && <span>Above: {above.name} from {above.lower.label}</span>}
                    {next && (
                      <span>Next in {nmText(next.inNm)} NM: {next.airspace.name}{nextFreq ? <span className="tabular-nums"> {frequencyText(nextFreq)}</span> : ''}</span>
                    )}
                    {!stale && airspacesAt != null && (
                      <span className="opacity-70">openAIP, {new Date(airspacesAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} · no NOTAMs: check them</span>
                    )}
                  </div>
                </div>
                {stale && airspacesAt != null && (
                  <div className="bg-amber-600 px-3 py-0.5 text-[11px] font-semibold text-white">
                    Airspace data is {dataAgeDays(airspacesAt)} days old: update it with a connection. No NOTAMs: check them.
                  </div>
                )}
              </>
            );
          })()}
        </div>

        {taxi && taxiAt && (() => {
          const there = taxiAt.toGoM < TAXI_THERE_M;
          const hold = taxi.route.endName.startsWith('holding point');
          const now = there ? (hold ? `HOLD SHORT · ${taxi.route.endName.replace(/^holding point /, 'HP ').toUpperCase()}` : `AT ${taxi.route.endName.toUpperCase()}`)
            : taxiAt.next ? `${taxiAt.next.turn === 'straight' ? 'STRAIGHT ON' : taxiAt.next.turn.toUpperCase()} ONTO ${taxiAt.next.ref} · ${metres(taxiAt.next.inM)}`
              : `${hold ? 'HOLD SHORT' : 'STOP'} IN ${metres(taxiAt.toGoM)}`;
          return (
            <div role="status" aria-label="Taxi" data-testid="taxi-banner"
              className={`order-2 flex flex-wrap items-center gap-x-3 px-3 py-1.5 text-white ${there && hold ? 'bg-red-800' : 'bg-fuchsia-950'}`}>
              <span className="text-lg font-bold tabular-nums">{now}</span>
              <span className="text-xs tabular-nums text-fuchsia-100">
                TAXI {taxi.text.toUpperCase()} · {metres(taxiAt.toGoM)} to go{taxiAt.offM > 40 ? ' · off the route' : ''}
                {taxi.route.crosses.length > 0 && ` · crosses RWY ${taxi.route.crosses.join(', ')}`}
                {lineUpRoute && <span data-testid="taxi-line-up">{` · then onto RWY ${lineUpRunway}${lineUpRoute.intersection ? ' (intersection)' : ''} when cleared to line up (dashed on the map)`}</span>}
              </span>
              <button type="button" className="ml-auto rounded bg-fuchsia-900 px-2 py-0.5 text-xs font-semibold" onClick={() => setSheet('taxi')}>Change</button>
            </div>
          );
        })()}
        {directTo && toTarget && fix && magneticHeading != null && (() => {
          const turn = turnTo(fix.trackDeg, toTarget.deg);
          return (
            <div role="status" aria-label="Direct to" className={`order-2 flex flex-wrap items-baseline gap-x-3 px-3 py-1.5 text-white ${diverting ? 'bg-sky-900' : 'bg-red-900'}`}>
              <span className="text-lg font-bold">{turn === 'on' ? 'ON COURSE' : `TURN ${turn.toUpperCase()}`} HEADING {pad3(magneticHeading)}°M</span>
              <span className={`text-xs tabular-nums ${diverting ? 'text-sky-100' : 'text-red-100'}`}>
                track {pad3(toTarget.deg)}°T to {directTo.code}{wind ? `, wind ${windText(wind)} at ${headingTas} kt` : ', no wind known'}
              </span>
            </div>
          );
        })()}
        {conflict && showTrafficWarning && (
          <div role="alert" aria-label="Traffic" className="order-2 flex flex-wrap items-baseline gap-x-2 bg-amber-500 px-3 py-1.5 font-bold text-slate-950">
            <TriangleAlert className="h-4 w-4 self-center"/>
            <span>TRAFFIC {conflict.clock} O&apos;CLOCK {nmText(conflict.nm)} NM</span>
            <span className="font-semibold">
              {conflict.dAltFt == null ? 'height unknown' : Math.abs(conflict.dAltFt) < 100 ? 'same height'
                : `${ft(Math.abs(conflict.dAltFt))} ft ${conflict.dAltFt > 0 ? 'above' : 'below'}`}
            </span>
            <span className="ml-auto font-normal">{trafficName(conflict)}{conflict.type ? ` ${conflict.type}` : ''}</span>
            <DismissButton what="traffic warning" onClick={() => dismiss('traffic')}/>
          </div>
        )}
        {restricted && restricted.airspace.id !== permittedId && (() => {
          const a = restricted.airspace;
          const f = contactFrequencies(a.frequencies)[0];
          const mins = Math.max(1, Math.round(restricted.minutes));
          return (
            <div role="alert" aria-label="Restricted area ahead" className="order-2 flex flex-wrap items-center gap-x-2 gap-y-1 bg-red-700 px-3 py-1.5 text-white">
              <TriangleAlert className="h-4 w-4"/>
              <span className="font-bold uppercase">{adviceFor(a).label} {a.name}</span>
              <span className="font-semibold tabular-nums">in {mins} min · {nmText(restricted.nm)} NM</span>
              <span className="w-full text-sm">
                {restricted.prohibited
                  ? 'No flight inside: turn away now.'
                  : a.type === 'NOISE'
                    ? <>Noise-sensitive: keep out below {a.upper.label}. Climb above it, or go around.</>
                    : <>Get permission before entering{f ? <>: call <strong className="tabular-nums">{frequencyText(f)}</strong></> : ''}.
                      {a.activation === 'NOTAM' ? ' Active by NOTAM: check whether it is active now.' : a.activation ? ` Active on ${a.activation}.` : ''}
                      {' '}{a.lower.label}–{a.upper.label}.</>}
              </span>
              {!restricted.prohibited && (
                <button type="button" className="rounded bg-white px-2 py-0.5 text-xs font-semibold text-red-800" onClick={() => setPermittedId(a.id)}>
                  {a.type === 'NOISE' ? 'Understood' : 'Permission obtained'}
                </button>
              )}
            </div>
          );
        })()}
        {floor && showFloor && (
          <div role="alert" aria-label="Airspace above" className="order-2 flex flex-wrap items-baseline gap-x-2 bg-red-700 px-3 py-1.5 text-white">
            <TriangleAlert className="h-4 w-4 self-center"/>
            <span className="font-bold">LEVEL OFF: {floor.airspace.name} from {floor.airspace.lower.label}</span>
            <span className="text-sm">
              {ft(floor.gapFt)} ft above you, climbing. {adviceFor(floor.airspace).severity === 'clearance' ? 'Clearance needed to enter.' : 'Permission needed to enter.'}
            </span>
            <DismissButton what="level off warning" onClick={() => dismiss('floor')} className="ml-auto"/>
          </div>
        )}
        {callMin != null && next && next.airspace.id !== calledId && (() => {
          const f = contactFrequencies(next.airspace.frequencies)[0];
          return (
            <div role="alert" aria-label="Call now" className="order-2 flex flex-wrap items-center gap-x-2 gap-y-1 bg-sky-700 px-3 py-1.5 text-white">
              <Radio className="h-4 w-4"/>
              <span className="font-bold">CALL NOW{f ? <> <span className="tabular-nums">{frequencyText(f)}</span></> : ''}</span>
              <span className="text-sm">you enter {next.airspace.name} in {Math.max(1, Math.round(callMin))} min</span>
              <button type="button" className="ml-auto rounded bg-white px-2 py-0.5 text-xs font-semibold text-sky-800" onClick={() => setCalledId(next.airspace.id)}>Called</button>
            </div>
          );
        })()}
        {fuelLow && fuelNow && fuel && showFuel && (
          <div role="alert" aria-label="Fuel" className="order-2 flex flex-wrap items-baseline gap-x-2 bg-red-700 px-3 py-1.5 text-white">
            <TriangleAlert className="h-4 w-4 self-center"/>
            <span className="font-bold">
              {fuelNow.minutesToReserve <= FUEL_WARN_MIN
                ? `FUEL: RESERVE IN ${Math.max(0, Math.round(fuelNow.minutesToReserve))} MIN`
                : `FUEL: ${Math.max(0, Math.round(fuelNow.atDestinationL ?? 0))} L AT ${trip?.arrival.code ?? 'ARRIVAL'}`}
            </span>
            <span className="text-sm">
              reserve {Math.round(fuel.reserveLiters)} L · about {Math.max(0, Math.round(fuelNow.remainingL))} L left at {Math.round(fuel.litersPerHour)} L/h from takeoff: check the gauges
            </span>
            <DismissButton what="fuel warning" onClick={() => dismiss('fuel')} className="ml-auto"/>
          </div>
        )}
        {switchTanks && fix && (
          <div role="alert" aria-label="Switch tanks" className="order-2 flex flex-wrap items-center gap-x-2 bg-amber-600 px-3 py-1 text-sm text-white">
            <span className="font-bold">{fuel?.pumpForSwitch ? 'FUEL PUMP ON → SWITCH TANKS' : 'SWITCH TANKS'}</span>
            <span className="text-xs">{fuel?.pumpForSwitch ? 'every 30 min on a longer flight; check the fuel pressure' : 'every 30 min on a longer flight: check the fuel pump and pressure after'}</span>
            <button type="button" className="ml-auto rounded bg-amber-800/60 px-2 py-0.5 text-xs font-semibold"
              onClick={() => { setTankSwitchedAt(fix.at); setPumpOn(!!fuel?.pumpForSwitch); }}>Switched</button>
          </div>
        )}
        {pumpOffDue && (
          <div role="alert" aria-label="Fuel pump off" className="order-2 flex flex-wrap items-center gap-x-2 bg-amber-600 px-3 py-1 text-sm text-white">
            <span className="font-bold">FUEL PUMP OFF</span>
            <span className="text-xs">the fuel pressure steady on the new tank</span>
            <button type="button" className="ml-auto rounded bg-amber-800/60 px-2 py-0.5 text-xs font-semibold" onClick={() => setPumpOn(false)}>Pump off</button>
          </div>
        )}
        {daylight && daylight.kind !== daylightSeen && (
          <div role="status" aria-label="Daylight" className="order-2 flex flex-wrap items-center gap-x-2 bg-amber-600 px-3 py-1 text-sm text-white">
            <span className="font-semibold">
              {daylight.kind === 'late'
                ? `Landing after the end of daylight (${daylight.dusk.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} local)`
                : `Daylight ends in ${Math.max(0, Math.round(daylight.minutesLeft))} min (${daylight.dusk.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} local)`}
            </span>
            <button type="button" className="ml-auto rounded bg-amber-800/60 px-2 py-0.5 text-xs font-semibold" onClick={() => setDaylightSeen(daylight.kind)}>OK</button>
          </div>
        )}
        {([
          [qnhDue && !qnhSet ? arrivalMetar : null, () => setQnhSet(true)],
          [departureQnhDue && !departureQnhSet ? departureMetar : null, () => setDepartureQnhSet(true)],
        ] as const).map(([m, set]) => m && (
          <div key={m === arrivalMetar ? 'arrival' : 'departure'} role="status" aria-label={`Set ${altimeterSetting(m)?.label === 'Altimeter' ? 'altimeter' : 'QNH'}`} data-testid="set-qnh"
            className="order-2 flex flex-wrap items-center gap-x-2 bg-slate-700 px-3 py-1 text-sm">
            <span className="font-bold tabular-nums">SET {altimeterSetting(m)?.label.toUpperCase()} {altimeterSetting(m)?.value}{altimeterSetting(m)?.unit === 'inHg' ? ' inHg' : ''}</span>
            <span className="text-xs text-slate-300">{m.station} METAR{m.observedAt ? ` ${new Date(m.observedAt).toISOString().slice(11, 16)}Z` : ''}</span>
            <button type="button" className="ml-auto rounded bg-slate-600 px-2 py-0.5 text-xs font-semibold" onClick={set}>Set</button>
          </div>
        ))}
        {takeoff && takeoffWind && (
          <div role={takeoffWind.level === 'warning' ? 'alert' : 'status'} aria-label="Takeoff wind" data-testid="takeoff-wind"
            className={`order-2 px-3 py-1 text-sm font-semibold text-white ${takeoffWind.level === 'warning' ? 'bg-red-700' : 'bg-amber-600'}`}>
            Takeoff RWY {takeoff.runway}: {takeoffWind.text}
          </div>
        )}
        {finalTo && windOnFinal && arrivalMetar && (
          <div role="status" aria-label="Wind on final" data-testid="final-wind"
            className="order-2 flex flex-wrap items-baseline gap-x-2 bg-slate-700 px-3 py-1 text-sm">
            <span className="font-bold tabular-nums">
              RWY {finalTo.ident} · WIND {windOnFinal.kt === 0 ? 'CALM'
                : `${windOnFinal.dirTrue == null ? 'VRB' : `${pad3(windOnFinal.dirTrue)}°`} ${windOnFinal.kt}${windOnFinal.gustKt ? `G${windOnFinal.gustKt}` : ''} kt`}
            </span>
            {windOnFinal.kt > 0 && windOnFinal.dirTrue != null && (
              <span className="tabular-nums">
                {windOnFinal.headKt >= 0 ? `${windOnFinal.headKt} kt head` : <strong className="text-amber-300">{-windOnFinal.headKt} kt TAIL</strong>}
                {windOnFinal.crossFrom ? ` · ${windOnFinal.crossKt}${windOnFinal.gustCrossKt && windOnFinal.gustCrossKt > windOnFinal.crossKt ? `–${windOnFinal.gustCrossKt}` : ''} kt cross from the ${windOnFinal.crossFrom}` : ' · no crosswind'}
              </span>
            )}
            <span className={`text-xs ${metarAgeMin != null && metarAgeMin > 60 ? 'font-semibold text-amber-300' : 'text-slate-300'}`}
              title="METAR wind is true; the tower gives it magnetic">
              {arrivalMetar.station} METAR{arrivalMetar.observedAt ? ` ${new Date(arrivalMetar.observedAt).toISOString().slice(11, 16)}Z` : ''}
              {metarAgeMin != null && metarAgeMin > 60 ? ` (${Math.round(metarAgeMin)} min old)` : ''} · °T
            </span>
          </div>
        )}
        {terrainNow && showTerrain && (
          <div role="alert" aria-label="Terrain" className="order-2 flex flex-wrap items-baseline gap-x-2 bg-red-700 px-3 py-1.5 font-semibold text-white">
            <TriangleAlert className="h-4 w-4 self-center"/>
            {terrainNow.kind === 'ahead' ? (
              <>
                <span>TERRAIN AHEAD {nmText(terrainNow.nm)} NM</span>
                <span className="font-normal tabular-nums">
                  ground {ft(terrainNow.groundFt)} ft, {terrainNow.clearFt >= 0 ? `${ft(terrainNow.clearFt)} ft below your path` : `${ft(-terrainNow.clearFt)} ft above it`}
                </span>
                <span className="ml-auto">CLIMB OR TURN</span>
              </>
            ) : (
              <>
                <span>LOW: {ft(Math.max(0, terrainNow.aglFt))} ft above the ground</span>
                <span className="ml-auto">CLIMB</span>
              </>
            )}
            <DismissButton what="terrain warning" onClick={() => dismiss('terrain')}/>
          </div>
        )}
        {ditching && showDitching && (
          <div role="alert" aria-label="Over water" className="order-2 bg-red-700 px-3 py-1.5 text-white">
            <div className="flex flex-wrap items-baseline gap-x-2 font-semibold">
              <TriangleAlert className="h-4 w-4 self-center"/>
              <span>{onIce ? 'OVER A LAKE: FROZEN?' : 'OVER WATER: DITCHING?'}</span>
              <span className="font-normal tabular-nums">{ft(Math.max(0, aglWater ?? 0))} ft above the surface, descending</span>
              <button type="button" className="ml-auto rounded bg-red-900 px-2 py-0.5 text-xs font-semibold" onClick={() => setSheet('emergency')}>Checklist</button>
              <DismissButton what="ditching warning" onClick={() => dismiss('water')}/>
            </div>
            <p className="text-xs">
              {onIce ? 'Ice: land along the longest clear stretch, away from the shore, inlets and reeds. '
                : 'Retractable gear UP · doors UNLATCHED · into wind · '}
              Hold it off, tail low, slowest safe speed: keep it flying as long as possible.
            </p>
          </div>
        )}
        {ahead && showObstacleWarning && (
          <div role="alert" aria-label="Obstacle" className={`order-2 flex flex-wrap items-baseline gap-x-2 px-3 py-1.5 font-semibold text-white ${heightUnknown(ahead) ? 'bg-amber-700' : 'bg-red-700'}`}>
            <TriangleAlert className="h-4 w-4 self-center"/>
            <span>OBSTACLE {nmText(ahead.nm)} NM {pad3(ahead.bearingDeg)}°</span>
            <span className="font-normal">{obstacleKind(ahead.type)} {ahead.name}</span>
            <span className="ml-auto tabular-nums">
              {heightUnknown(ahead) ? <>{heightText(ahead)}: top up to {ft(ahead.topFt)} ft MSL</> : (
                <>top {ahead.basis && '≈ '}{ft(ahead.topFt)} ft MSL · {ahead.clearanceFt >= 0 ? `${ft(ahead.clearanceFt)} ft below you` : `${ft(-ahead.clearanceFt)} ft above you`}</>
              )}
            </span>
            <DismissButton what="obstacle warning" onClick={() => dismiss('obstacle')}/>
          </div>
        )}
        {started && fix && (obstaclesFailed || obstaclesLoading) && (
          <div role="status" aria-label="Obstacles not loaded" className="order-2 bg-slate-700 px-3 py-0.5 text-[11px] font-semibold text-white">
            {obstaclesFailed ? 'Some obstacles here not loaded' : 'Loading obstacles here'}: those aren&apos;t warned of.
          </div>
        )}
        {aipStale && (
          <div className="order-2 bg-amber-600 px-3 py-0.5 text-[11px] font-semibold text-white">
            IFR fixes and navaids are from {aipStale}, out of date now: check the AIP before using them.
          </div>
        )}

        {/* On the way in: is the planned runway still the one? (The ATIS, the wind, the tower may say another.) */}
        {arrival && fix && trip && !directTo && blockLog.landingAt == null && (() => {
          const thr = arrival.points[arrival.points.length - 1];
          const nm = bearingDistance(fix, thr).nm;
          if (nm > LANDING_ASK_NM) return null;
          const m = trip.points?.find(p => p.role === 'ARRIVAL')?.metar;
          const wind = m?.windKt != null ? (m.windDirTrue == null ? `wind VRB/${m.windKt}` : `wind ${pad3(m.windDirTrue)}°/${m.windKt} kt`) : null;
          const choices = (small: boolean) => landingChoices.map(o => {
            const current = o.runway === arrival.landing.runway;
            return (
              <button key={o.runway} type="button" aria-pressed={current}
                className={`rounded font-semibold ${small ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs'} ${current ? 'bg-emerald-700 hover:bg-emerald-600' : 'bg-slate-700 hover:bg-slate-600'}`}
                onClick={() => { setLandingPick(o.runway); setLandingConfirmed(true); }}>
                {current ? (landingConfirmed ? `RWY ${o.runway} ✓` : `Keep ${o.runway}`) : `Change to ${o.runway}`}
              </button>
            );
          });
          if (nm <= LANDING_COMPACT_NM) {
            // Close in: one line, the runway, any wind warning, and the buttons still there for a late change.
            return (
              <div className={`order-2 flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1 text-sm ${landingConfirmed ? 'bg-slate-900' : 'bg-amber-900/70'}`}
                role="status" aria-label="Landing runway" data-testid="landing-runway-compact">
                <strong>RWY {arrival.landing.runway}</strong>
                {landingWind && (
                  <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold text-white ${landingWind.level === 'warning' ? 'bg-red-700' : 'bg-amber-600/90'}`} data-testid="landing-wind">
                    {landingWind.text}
                  </span>
                )}
                <span className="ml-auto flex gap-1">{choices(true)}</span>
              </div>
            );
          }
          return (
            <div className={`order-2 px-3 py-2 text-sm ${landingConfirmed ? 'bg-slate-900' : 'bg-amber-900/70'}`} role="status" aria-label="Landing runway">
              <p>
                <strong>Landing RWY {arrival.landing.runway}</strong>
                {arrival.kind === 'circuit'
                  ? ` · ${arrival.side === 'LEFT' ? 'left' : 'right'} circuit${arrival.sidePublished === false ? ' (standard; none published, check the chart)' : ''}, join 45° onto the downwind`
                  : ' · final as cleared'}
                {!landingConfirmed && <span className="block text-xs text-amber-100">
                  {arrival.landing.by === 'wind' ? `Planned into the wind${wind ? ` (${m?.station ?? 'METAR'} ${wind})` : ''}` : arrival.landing.by === 'course' ? 'Planned in line with the way in (no wind reported)' : 'Your choice'}.
                  {' '}Still the one? Check the ATIS or the wind sock.
                </span>}
              </p>
              {landingWind && (
                <p className={`mt-1 rounded px-2 py-1 text-xs font-semibold text-white ${landingWind.level === 'warning' ? 'bg-red-700' : 'bg-amber-600/90'}`} data-testid="landing-wind">
                  RWY {arrival.landing.runway}: {landingWind.text}
                </p>
              )}
              <div className="mt-1.5 flex flex-wrap gap-1.5">{choices(false)}</div>
            </div>
          );
        })()}
        {/* Landed with a flight plan filed: close it (at a field without ATC it isn't closed for you). */}
        {filedPlan && (blockLog.phase === 'taxi-in' || blockLog.phase === 'on-block') && (() => {
          const here = nearFix && nearFix.nm <= 3 ? nearFix.airport.code : null;
          return (
            <div role="alert" aria-label="Close your flight plan" className="order-2 flex flex-wrap items-center gap-x-2 gap-y-1 bg-sky-700 px-3 py-1.5 text-sm text-white">
              <strong>Close your flight plan</strong>
              <span className="text-sky-100">
                {here && here !== filedPlan.destination ? `Landed at ${here}, not ${filedPlan.destination}: tell ATS. ` : ''}
                {filedPlan.closePhone ? '' : 'Call the ATS reporting office, or as the AIP says for the field.'}
              </span>
              {filedPlan.closePhone && (
                <a href={`tel:${filedPlan.closePhone.replace(/[^+\d]/g, '')}`} className="rounded bg-white px-2 py-0.5 text-xs font-semibold text-sky-800">
                  Call {filedPlan.closePhone}
                </a>
              )}
              <button type="button" className="ml-auto rounded bg-sky-900/60 px-2 py-0.5 text-xs font-semibold"
                onClick={() => { storeFiledPlan(null); setFiledPlan(null); }}>Closed</button>
            </div>
          );
        })()}
        {goAround && (
          <div role="status" aria-label="Go-around" className="order-2 flex flex-wrap items-baseline gap-x-2 bg-amber-700 px-3 py-1.5 text-sm text-white">
            <strong>Go-around {goAround.code} RWY {goAround.runway}</strong>
            <span>
              {goAround.controlled ? 'Fly as ATC instructs. ' : ''}
              {goAround.side === 'LEFT' ? 'Left' : 'Right'}-hand circuit{goAround.published ? '' : ' (standard; none published)'}
              {' · '}circuit altitude {goAround.circuitKnown ? '' : '≈ '}{goAround.circuitFt.toLocaleString('en')} ft
              {!goAround.circuitKnown && <span className="text-amber-100"> ({STANDARD_CIRCUIT_AGL_FT.toLocaleString('en')} ft above the field; none published, check the AIP)</span>}
            </span>
            <button type="button" className="ml-auto rounded bg-amber-900/60 px-2 py-0.5 text-xs font-semibold" onClick={() => setGoAround(null)}>Hide</button>
          </div>
        )}
        {/* Takes the rest of the panel in landscape when no page is open, keeping the buttons at the bottom. */}
        {!sheet && <div className="order-4 hidden lg:landscape:block lg:landscape:flex-1"/>}
        {sheet === 'freq' && (
          <Sheet title="Frequencies" onClose={() => setSheet(null)}>
            <FrequencyList route={navRoute.length > 1 ? navRoute : (ahead10 ?? [])} airspaces={airspacesNow} swedenControl={swedenControl}
              alongNm={navRoute.length > 1 ? leg?.alongNm ?? null : 0}/>
          </Sheet>
        )}
        {sheet === 'end' && (
          <Sheet title="End flight" onClose={() => setSheet(null)}>
            <EndFlight points={trailRef.current} signedIn={signedIn && started === 'gps'} demo={started === 'demo'}
              log={finishBlockLog(blockRef.current, Date.now())}
              planned={trip ? flown : []} from={trip?.departure.code ?? nearest[0]?.airport.code ?? null} to={trip?.arrival.code ?? null}
              defaultName={trip ? trackName(trip.departure.code, trip.arrival.code, trailRef.current[0]?.at ?? Date.now())
                : trackName(nearest[0]?.airport.code ?? 'GPS', 'free flight', trailRef.current[0]?.at ?? Date.now())}
              onDone={() => { void uploader.current?.end(); clearFlightId(); clearTrack(); clearBlockLog(); clearNavSession(); exit(); }}
              onKeepFlying={() => setSheet(null)}/>
          </Sheet>
        )}
        {sheet === 'taxi' && (taxiField || taxi) && fix && (
          <Sheet title="Taxi" onClose={() => setSheet(null)}>
            <TaxiClearance code={taxiField?.code ?? taxi?.code ?? ''}
              layout={(taxiField?.layout ?? (taxi ? layouts[taxi.code] : null)) as AirportLayout}
              from={[fix.lat, fix.lon]} current={taxi?.text ?? null}
              trackDeg={(fix.speedKt ?? 0) >= 5 ? fix.trackDeg : null}
              suggested={blockLog.landingAt != null || (trip && taxiField?.code === trip.arrival.code && taxiField?.code !== trip.departure.code)
                ? parkAt : takeoff ? `HP RWY ${takeoff.runway}` : parkAt}
              onShow={(text, route) => { setTaxi({ code: taxiField?.code ?? taxi?.code ?? '', text, route }); setFollow(true); setSheet(null); }}
              onClear={() => { setTaxi(null); setSheet(null); }}
              windCheck={trip && (taxiField?.code ?? taxi?.code) === trip.departure.code ? departureWind : undefined}/>
          </Sheet>
        )}
        {sheet === 'dto' && (
          <Sheet title="Direct to" onClose={() => setSheet(null)}>
            <DirectToSearch points={dtoPoints} here={fix}
              routeAhead={(() => {
                const planned = fix && flown.length > 1 ? activeLeg(flown, fix) : null;
                const from = planned ? planned.index + 1 : 1;
                return flown.map((a, i) => ({ kind: 'route' as const, code: flownLabels[i], name: a.name !== flownLabels[i] ? a.name : '', lat: a.lat, lon: a.lon, index: i }))
                  .slice(from);
              })()}
              active={dto?.point ?? null} onPick={pickDto} onCancel={() => { setDto(null); setSheet(null); }}/>
          </Sheet>
        )}
        {sheet === 'divert' && (
          <Sheet title="Divert" onClose={() => setSheet(null)}>
            <div className="space-y-2 text-sm" data-testid="divert">
              {!fix && <p>Waiting for a position.</p>}
              <ul className="divide-y divide-slate-700">
                {nearest.map(n => {
                  const mh = fix ? Math.round(toMagnetic(headingFor(n.deg, cruiseKt > 30 ? cruiseKt : 100, wind), variationAt(fix.lat, fix.lon, new Date(fix.at)))) % 360 : null;
                  return (
                    <li key={n.airport.code} className="flex items-center gap-2 py-2">
                      <div className="flex-1">
                        <div><strong>{n.airport.code}</strong> <span className="text-slate-300">{n.airport.name}</span></div>
                        <div className="text-xs tabular-nums text-slate-300">
                          {nmText(n.nm)} NM · {mh != null ? `MH ${pad3(mh)}` : `${pad3(n.deg)}°T`} · {eteText(n.nm, fix?.speedKt ?? cruiseKt)}
                          {n.runway && ` · ${n.runway.lengthFt ? `${ft(n.runway.lengthFt)} ft` : 'runway'}${surfaceWords(n.runway.surface) ? ` ${surfaceWords(n.runway.surface)}` : ''}`}
                          {n.airport.elevationFt != null && ` · elev ${ft(n.airport.elevationFt)} ft`}
                        </div>
                      </div>
                      <button type="button" className="rounded-md bg-sky-700 px-3 py-1.5 font-semibold hover:bg-sky-600"
                        onClick={() => { setDirectTo(n.airport); setDiverting(true); setFollow(true); setSheet(null); }}>
                        Divert
                      </button>
                    </li>
                  );
                })}
              </ul>
              {airfieldsState === 'error' && <p className="text-xs text-amber-300">Only the route&apos;s own airports: the airfield list couldn&apos;t be loaded.</p>}
              <p className="text-xs text-slate-400">
                The nearest airfields. Heading at {cruiseKt > 30 ? cruiseKt : 100} kt{wind ? ` in the forecast wind (${windText(wind)})` : ' (no wind known)'}.
                Check the field&apos;s NOTAMs and tell ATC or the information service. An emergency? Use EMERGENCY instead.
              </p>
            </div>
          </Sheet>
        )}
        {sheet === 'emergency' && (
          <Sheet title="Emergency" tone="red" onClose={() => setSheet(null)}>
            <div className="space-y-3 text-sm">
              <p className="font-semibold">121.500 MHz · squawk 7700 · {bestGlideKt ? `best glide ${Math.round(bestGlideKt)} kt` : 'best glide speed'}</p>
              {emergencyTrack && emergencyTrackText(emergencyTrack) && (
                <p className="text-xs text-slate-300" data-testid="emergency-track-status">{emergencyTrackText(emergencyTrack)}</p>
              )}
              <label className="flex items-center gap-2 text-xs text-slate-300">
                Glide ratio
                <input type="number" min={3} max={30} step={0.5} value={ratio} onChange={e => setRatio(Number(e.target.value))}
                  className="w-16 rounded border border-slate-600 bg-slate-900 px-1 py-0.5 text-slate-100"/>
                : 1 {glideReach ? <span>· reaches {nmText(glideReach.min)}–{nmText(glideReach.max)} NM{wind ? ` in a ${windText(wind)} wind` : ''}</span>
                  : glideNm != null && <span>· about {nmText(glideNm)} NM in still air</span>}
              </label>
              {!fix && <p>Waiting for a position.</p>}
              <ul className="divide-y divide-slate-700">
                {nearest.map(n => (
                  <li key={n.airport.code} className="flex items-center gap-2 py-2">
                    <div className="flex-1">
                      <div><strong>{n.airport.code}</strong> <span className="text-slate-300">{n.airport.name}</span></div>
                      <div className="text-xs tabular-nums text-slate-300">
                        {nmText(n.nm)} NM · {pad3(n.deg)}° · {eteText(n.nm, fix?.speedKt ?? bestGlideKt)}
                        {n.runway && ` · ${n.runway.lengthFt ? `${ft(n.runway.lengthFt)} ft` : 'runway'}${surfaceWords(n.runway.surface) ? ` ${surfaceWords(n.runway.surface)}` : ''}`}
                        {n.airport.elevationFt != null && ` · elev ${ft(n.airport.elevationFt)} ft`}
                      </div>
                    </div>
                    {n.reachable != null && (
                      <span className={`rounded px-1.5 py-0.5 text-xs font-semibold ${n.reachable ? 'bg-emerald-600' : 'bg-slate-700 text-slate-300'}`}>
                        {n.reachable ? 'In glide' : 'Beyond glide'}
                      </span>
                    )}
                    <button type="button" className="rounded-md bg-red-700 px-3 py-1.5 font-semibold hover:bg-red-600"
                      onClick={() => { setDirectTo(n.airport); setDiverting(false); setFollow(true); setSheet(null); }}>
                      Direct to
                    </button>
                  </li>
                ))}
              </ul>
              {airfieldsState === 'error' && <p className="text-xs text-amber-300">Only the route&apos;s own airports: the airfield list couldn&apos;t be loaded.</p>}
              <p className="text-xs text-slate-400">
                In glide: at {ratio}:1 from GPS altitude, {wind ? `in the forecast wind at this altitude (${windText(wind)})` : 'in still air (no wind forecast)'},
                {terrain ? ' over the terrain (Copernicus elevation model)' : ' without terrain (not loaded)'}, arriving {ARRIVAL_MARGIN_FT} ft above the field.
                The green line on the map is the reach.
              </p>
              <div className="rounded-md border border-slate-600 p-2" data-testid="landing-spots">
                <p className="mb-1 font-semibold">{nearest.some(n => n.reachable) ? 'Off-airport, if it comes to that' : 'No airfield in glide: places to land'}</p>
                {!fix || fix.altFt == null ? <p className="text-xs text-slate-300">Waiting for a position and altitude.</p>
                  : !cover ? <p className="text-xs text-slate-300">Loading the map&apos;s fields and lakes… (needs the map saved offline, or a connection)</p>
                    : spots == null ? <p className="text-xs text-slate-300">Looking…</p>
                      : spots.length === 0 ? <p className="text-xs text-slate-300">No open field long enough within the glide on the map: choose one by eye, into wind.</p>
                        : (
                          <ul className="divide-y divide-slate-700">
                            {spots.map((sp, i) => (
                              <li key={`${sp.at.lat},${sp.at.lon}`} className="flex items-center gap-2 py-1.5">
                                <div className="flex-1">
                                  <div><strong>{i + 1}. {spotName(sp.kind)}</strong> <span className="tabular-nums text-slate-300">{nmText(sp.nm)} NM · {pad3(sp.bearingDeg)}°</span></div>
                                  <div className="text-xs tabular-nums text-slate-300">
                                    {sp.kind === 'water' ? 'near the shore' : `land ${pad3(sp.headingDeg)}° · ${Math.round(sp.lengthM / 10) * 10} m`}
                                    {sp.headwindKt != null && ` · headwind ${Math.round(sp.headwindKt)} kt${sp.crosswindKt != null && sp.crosswindKt >= 3 ? `, crosswind ${Math.round(sp.crosswindKt)}` : ''}`}
                                    {` · ${ft(sp.arrivalAglFt)} ft to spare`}
                                  </div>
                                </div>
                                <button type="button" className="rounded-md bg-red-700 px-3 py-1.5 font-semibold hover:bg-red-600"
                                  onClick={() => {
                                    setDirectTo({
                                      code: SPOT_CODE[sp.kind], name: spotName(sp.kind), type: 'landing_spot', lat: sp.at.lat, lon: sp.at.lon,
                                      elevationFt: terrainAt(terrain, sp.at), country: '', municipality: '', runways: [],
                                    });
                                    setDiverting(false);
                                    setFollow(true);
                                    setSheet(null);
                                  }}>
                                  Direct to
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                {spots?.some(sp => sp.kind === 'ice') && (
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-xs text-slate-200">{ICE_NOTES.map(n => <li key={n}>{n}</li>)}</ul>
                )}
                <p className="mt-1 text-[11px] text-slate-400">
                  From OpenStreetMap&apos;s land use on the base map{iceNow ? ', frozen lakes as the season makes likely' : ''}, landed into the wind:
                  it knows nothing of crops, ditches, fences, power lines or how thick the ice is. Look before you commit.
                </p>
              </div>
              <details className="rounded-md border border-slate-600 p-2" open={ditching || spots?.[0]?.kind === 'water'} onToggle={checklistOpened('Ditching')}>
                <summary className="cursor-pointer font-semibold">Ditching</summary>
                <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-xs">
                  {DITCHING_CHECKLIST.map(c => <li key={c.item}><span className="font-semibold">{c.item}</span> {c.action}</li>)}
                </ol>
              </details>
              {nearest[0] && fix && (
                <div className="rounded-md border border-red-700 p-2">
                  <p className="mb-1 font-semibold">MAYDAY</p>
                  <ol className="list-decimal space-y-0.5 pl-5 text-xs">
                    {MAYDAY_CALL.map((line, i) => (
                      <li key={i}>
                        {line}
                        {i === 4 && (
                          <span className="font-semibold">
                            {`: ${nmText(nearest[0].nm)} NM ${compass((nearest[0].deg + 180) % 360)} of ${nearest[0].airport.name}`}
                            {fix.altFt != null && `, ${ft(fix.altFt)} ft`}
                            {fix.trackDeg != null && `, track ${pad3(fix.trackDeg)}`}
                          </span>
                        )}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
              <details onToggle={checklistOpened('Generic checklists')}>
                <summary className="cursor-pointer font-semibold">Checklists (generic; your POH comes first)</summary>
                {GENERIC_EMERGENCY_CHECKLIST.map(s => (
                  <div key={s.title} className="mt-2">
                    <p className="font-semibold">{s.title}</p>
                    <ul className="text-xs">
                      {s.items.map(it => <li key={it.item} className="flex justify-between gap-2"><span>{it.item}</span><span className="font-semibold">{it.action}</span></li>)}
                    </ul>
                    {s.note && <p className="text-xs text-slate-400">{s.note}</p>}
                  </div>
                ))}
              </details>
            </div>
          </Sheet>
        )}
        <div className={`order-5 grid ${(onGround && taxiField) || taxi ? 'grid-cols-4' : 'grid-cols-3'} gap-2 border-t border-slate-700 p-2`}>
          {((onGround && taxiField) || taxi) && (
            <button type="button" className={`flex items-center justify-center gap-2 rounded-md py-3 font-semibold ${taxi ? 'bg-fuchsia-800 hover:bg-fuchsia-700' : 'bg-slate-800 hover:bg-slate-700'}`}
              aria-expanded={sheet === 'taxi'} onClick={() => setSheet(sheet === 'taxi' ? null : 'taxi')}>
              <Signpost className="h-5 w-5 max-sm:hidden"/> Taxi
            </button>
          )}
          <button type="button" className="flex items-center justify-center gap-2 rounded-md bg-slate-800 py-3 font-semibold hover:bg-slate-700"
            onClick={() => setSheet(sheet === 'freq' ? null : 'freq')}>
            <Radio className="h-5 w-5"/> Frequencies
          </button>
          {directTo ? (
            <button type="button" className="rounded-md bg-slate-800 py-3 font-semibold hover:bg-slate-700"
              onClick={() => { setDirectTo(null); setDiverting(false); }}>
              {trip ? 'Back to route' : 'Cancel direct'}
            </button>
          ) : (
            <button type="button" className="flex items-center justify-center gap-2 rounded-md bg-slate-800 py-3 font-semibold hover:bg-slate-700"
              aria-expanded={sheet === 'divert'} onClick={() => setSheet(sheet === 'divert' ? null : 'divert')}>
              <Navigation className="h-5 w-5"/> Divert
            </button>
          )}
          <button type="button" className="flex items-center justify-center gap-2 rounded-md bg-red-700 py-3 font-bold hover:bg-red-600"
            onClick={() => setSheet(sheet === 'emergency' ? null : 'emergency')}>
            <TriangleAlert className="h-5 w-5 lg:landscape:hidden"/> EMERGENCY
          </button>
        </div>
      </aside>

      <div ref={frame} className="relative order-3 min-h-0 flex-1 overflow-hidden lg:landscape:order-1"
        onPointerDownCapture={e => { press.current = rotated && !horizonMain && e.isPrimary ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null; }}
        onPointerMoveCapture={e => {
          const p = press.current;
          if (!p || p.id !== e.pointerId) return;
          if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 12) { press.current = null; setFollow(false); }
        }}
        onPointerUpCapture={() => { press.current = null; }}
        // A second finger is a pinch, not a look round.
        onTouchStartCapture={e => { if (e.touches.length > 1) press.current = null; }}>
        {/* The map's window: the whole view, or (the horizon main) the inset, which cuts off the turning square;
            hidden without the inset (Leaflet keeps its size there). */}
        <div className="absolute" data-testid="nav-map-window"
          style={horizonMain
            ? { left: 8, bottom: strip + 8, width: insetW, height: insetW, zIndex: 965, overflow: 'hidden', boxSizing: 'border-box',
              borderRadius: 10, border: `${INSET_BORDER}px solid #0f172a`, boxShadow: '0 8px 20px rgba(0,0,0,.45)',
              visibility: showInset ? undefined : 'hidden' }
            : { left: 0, top: 0, right: 0, bottom: 0 }}>
          <div ref={container} aria-label="Navigation map"
            // The class list stays as written: Leaflet adds its own to it (track-up's is set below, not here).
            className="route-map absolute"
            style={box
              ? { left: box.left, top: box.top, width: box.size, height: box.size, transform: `rotate(${-bearing}deg)`, transition: 'transform 0.6s linear',
                ['--nav-bearing' as string]: `${bearing}deg` }
              : { left: 0, top: 0, right: 0, bottom: 0 }}/>
        </div>
        <div ref={chrome} className={`nav-map-chrome leaflet-touch pointer-events-none absolute inset-x-0 top-0 z-[950] ${horizonMain ? 'invisible' : ''}`} style={{ bottom: strip }}/>
        {strip > 0 && profile && (
          <div className="dark pointer-events-none absolute inset-x-2 bottom-2 z-[960] rounded-lg bg-slate-950/70 px-1 pt-1 text-foreground shadow-lg backdrop-blur-[1px]"
            data-testid="nav-profile">
            <RouteProfileChart {...profile} compact={{ height: PROFILE_H - 4 }} aircraft={profileAt}/>
          </div>
        )}
        {!horizonMain && mapHud && started && fix && (
          <Hud speedKt={fix.speedKt} altFt={fix.altFt} vsFpm={fix.vsFpm ?? null} trackDeg={fix.trackDeg}
            bankDeg={bankFor(turnDps, fix.speedKt)} turnDps={turnDps} pathDeg={pathAngle(fix.vsFpm, fix.speedKt)} centred={follow} atY={box ? trackUpAt : 0.5}/>
        )}
        {/* The horizon: the whole view (with the map in the window, if wanted), or a window in the lower left. */}
        {horizonMain && !fix && (
          <div className="absolute inset-x-0 top-0 z-[940] flex items-center justify-center bg-slate-900 text-sm text-slate-300" style={{ bottom: strip }}>
            Waiting for GPS…
          </div>
        )}
        {horizonOn && fix && (() => {
          const attitude = (scale: number) => (
            <LiveAttitude fix={fix} turnDps={turnDps} scale={scale} timeScale={started === 'demo' ? demoSpeed : 1} picture={horizonAt}
              dim={night ? 'night' : resolvedTheme === 'dark' ? 'dark' : null} winter={winter} pointerBelow={narrowHorizon}/>
          );
          return horizonMain ? (
            <>
              <div className="absolute inset-x-0 top-0 z-[940]" style={{ bottom: strip }}>
                {attitude(attitudeScale(frameSize?.w ?? 360, (frameSize?.h ?? 600) - strip, 0.8, 1.8))}
              </div>
              {showInset && (
                <button type="button" aria-label="Map: make it the main view" title="Make the map the main view"
                  className="absolute left-2 z-[970] rounded-[10px]" style={{ bottom: strip + 8, width: insetW, height: insetW }}
                  onClick={() => setMainView('map')}/>
              )}
            </>
          ) : showInset && (
            <button type="button" aria-label="Horizon: make it the main view" title="Make the horizon the main view"
              className="absolute left-2 z-[965] overflow-hidden rounded-[10px] border-2 border-slate-900 shadow-xl"
              style={{ bottom: strip + 8, width: insetW, height: Math.round(insetW * 0.9) }}
              onClick={() => { setMainView('horizon'); setHorizonMenuOpen(false); }}>
              {attitude(attitudeScale(insetW, insetW * 0.9, 0.3, 1))}
            </button>
          );
        })()}
        {(() => {
          // The status in the corner: icons with a short value, a tap for the words (kept small on a phone).
          const chip = 'flex items-center gap-1 rounded px-1.5 py-0.5 font-semibold';
          const icon = 'h-3.5 w-3.5 shrink-0';
          const item = (key: string, cls: string, glyph: React.ReactNode, short: string, full: string, testId?: string) => (
            statusOpen
              ? <span key={key} className={`${chip} ${cls}`} data-testid={testId}>{full}</span>
              : <span key={key} className={`${chip} ${cls} tabular-nums`} data-testid={testId} title={full} aria-label={full}>{glyph}{short}</span>
          );
          const items: React.ReactNode[] = [
            item('beta', 'bg-slate-900/80 text-slate-100', <FlaskConical className={icon}/>, '', 'VFR navigation aid · beta'),
          ];
          if (offline) {
            const saving = offline.done < offline.total;
            const full = saving ? `Saving the map for offline… ${Math.round((offline.done / offline.total) * 100)}%`
              : offline.failed ? `Map offline, ${offline.failed} tiles missing`
                : ownBasemap ? 'Map saved for offline' : 'Airspace saved for offline (base map needs a connection here)';
            items.push(item('offline', `text-white ${saving ? 'bg-slate-700' : offline.failed ? 'bg-amber-600' : 'bg-emerald-700'}`,
              saving ? <CloudDownload className={icon}/> : offline.failed ? <CloudAlert className={icon}/> : <Cloud className={icon}/>,
              saving ? `${Math.round((offline.done / offline.total) * 100)}%` : offline.failed ? `−${offline.failed}` : '', full));
          }
          if (showTraffic && started) {
            items.push(item('traffic', trafficFailed ? 'bg-slate-700 text-slate-300' : 'bg-slate-900/80 text-slate-100',
              trafficFailed ? <CloudOff className={icon}/> : <Plane className={icon}/>,
              trafficFailed ? '' : trafficList == null ? '…' : String(traffic.length),
              trafficFailed ? 'Traffic: no connection' : trafficList == null ? 'Traffic: looking…'
                : `Traffic: ${traffic.length} within ${TRAFFIC_RANGE_NM} NM (ADS-B only)`));
          }
          if (group && started && signedIn) {
            const others = (groupMembers ?? []).filter(m => !m.me).length;
            items.push(item('group', groupFailed ? 'bg-slate-700 text-slate-300' : 'bg-violet-700 text-white',
              groupFailed ? <CloudOff className={icon}/> : <Users className={icon}/>,
              groupFailed ? '' : groupMembers == null ? '…' : `${groupOthers.length}/${others}`,
              groupFailed ? 'Flying together: no connection (positions shown are getting old)'
                : groupMembers == null ? 'Flying together: connecting…'
                  : `Flying together${group.name ? ` (${group.name})` : ''}: ${groupOthers.length} of ${others} seen, as ${group.callSign}`,
              'group-status'));
          }
          if (blockLog.offBlockAt != null) {
            const times: Array<[string, number | null]> = [['Off block', blockLog.offBlockAt], ['T/O', blockLog.takeoffAt],
              ['LDG', blockLog.landingAt], ['On block', blockLog.onBlockAt]];
            const known = times.filter((t): t is [string, number] => t[1] != null)
              .map(([label, at]) => `${label} ${utcTime(at)}${label === 'LDG' && blockLog.landings > 1 ? ` (${blockLog.landings})` : ''}`);
            items.push(item('block', 'bg-slate-900/80 text-slate-100 tabular-nums', <Timer className={icon}/>,
              known[known.length - 1], known.join(' · '), 'block-times'));
          }
          if (started === 'demo') {
            items.push(item('demo', 'bg-sky-600 text-white', <Play className={icon}/>, `${demoSpeed}×`, `DEMO FLIGHT (${demoSpeed}× speed)`));
          }
          return (
            // On a phone's horizon, a row along the top: a column would cover the speed tape.
            <div className={`pointer-events-none absolute left-2 top-2 z-[1000] flex gap-1 text-xs ${narrowHorizon ? 'flex-row flex-wrap items-center' : 'flex-col items-start'}`}
              style={narrowHorizon ? { maxWidth: (frameSize?.w ?? 0) - 150 } : undefined} data-testid="nav-status">
              <button type="button" onClick={toggleStatusOpen} aria-expanded={statusOpen}
                title={statusOpen ? 'Shorter: icons only' : 'Show the words'}
                className={`pointer-events-auto flex gap-1 text-left ${narrowHorizon ? 'flex-row flex-wrap items-center' : 'flex-col items-start'}`}>
                {items}
              </button>
              {started === 'demo' && (
                <div role="group" aria-label="Demo speed" className="pointer-events-auto flex overflow-hidden rounded bg-slate-900/80 font-semibold">
                  {DEMO_SPEEDS.map(v => (
                    <button key={v} type="button" aria-pressed={demoSpeed === v} onClick={() => setDemoSpeed(v)}
                      className={`px-2 py-0.5 tabular-nums ${demoSpeed === v ? 'bg-sky-600 text-white' : 'text-slate-200 hover:bg-slate-700'}`}>
                      {v}×
                    </button>
                  ))}
                </div>
              )}
              {fix?.accuracyM != null && fix.accuracyM > 50 && <span className="rounded bg-red-700 px-1.5 py-0.5 text-white">GPS ±{Math.round(fix.accuracyM)} m</span>}
              {landingRose && <WindRose rose={landingRose} compact={narrowHorizon}/>}
            </div>
          );
        })()}
        {(() => {
          // Which way up the map is always shows; the rest is in the menu. Rows along the top where a
          // column would cover the altitude tape (a phone, the full horizon) or not fit.
          const rows = horizonMain || (!!frameSize && frameSize.w > 0 && (frameSize.w < MENU_COLUMN_W || frameSize.h < MENU_COLUMN_H));
          const look = (on: boolean) => `rounded-md px-2 py-1.5 text-xs font-semibold shadow-lg ${rows ? 'min-h-[40px]' : ''} ${on ? 'bg-sky-700 text-white' : 'bg-slate-900/85 text-slate-300'}`;
          const button = (label: string, on: boolean, onClick: () => void, title: string, name?: string, word?: string) => (
            <button key={label} type="button" aria-pressed={on} aria-label={name ?? (word ? label : undefined)} onClick={onClick} title={title} className={look(on)}>
              {word ? <span className="flex flex-col items-center leading-tight">{label}<span className="text-[9px] font-normal opacity-80">{word}</span></span> : label}
            </button>
          );
          const trackButton = button(trackUp ? 'TRK↑' : 'N↑', trackUp, () => { if (!trackUp) recenter(); toggleTrackUp(); },
            trackUp ? 'Track up: the map turns with your track. Tap for north up.' : 'North up. Tap for track up: the map turns with your track.');
          return (
            <div className={`pointer-events-none absolute right-[10px] z-[1001] flex flex-col items-end gap-1 ${horizonMain ? 'top-2' : 'top-[84px]'}`}>
              <div className="pointer-events-auto flex gap-1">
                {started && (
                  <div role="group" aria-label="Main view" className="flex overflow-hidden rounded-md shadow-lg">
                    {(['map', 'horizon'] as const).map(v => (
                      <button key={v} type="button" aria-pressed={(taxiing ? 'map' : mainView) === v} aria-label={`Main view: ${v}`}
                        disabled={taxiing && v === 'horizon'}
                        title={taxiing && v === 'horizon' ? 'Taxiing: the airport map only. The horizon comes back on the takeoff roll.'
                          : v === 'map' ? 'The map as the main view' : 'The artificial horizon as the main view'}
                        onClick={() => { if (v !== mainView) { setMainView(v); setHorizonMenuOpen(false); } }}
                        className={`px-2 py-1.5 text-xs font-semibold disabled:opacity-40 ${rows ? 'min-h-[40px]' : ''} ${(taxiing ? 'map' : mainView) === v ? 'bg-sky-700 text-white' : 'bg-slate-900/85 text-slate-300'}`}>
                        {v === 'map' ? 'MAP' : 'AH'}
                      </button>
                    ))}
                  </div>
                )}
                {/* With the horizon the main view it only turns the inset map: in the options there. */}
                {!horizonMain && trackButton}
                {/* Spoken warnings on and off in one tap, in view all the flight (the banners stay either way). */}
                <button type="button" aria-pressed={!voiceOn} aria-label={voiceOn ? 'Mute spoken warnings' : 'Spoken warnings muted: tap to turn them on'}
                  title={voiceOn ? 'Mute the spoken warnings (they still show)' : 'Spoken warnings are muted: tap to turn them on'}
                  onClick={toggleVoice} data-testid="mute"
                  className={`rounded-md px-2 py-1.5 shadow-lg ${rows ? 'min-h-[40px]' : ''} flex min-w-[40px] items-center justify-center ${voiceOn ? 'bg-slate-900/85 text-slate-300' : 'bg-amber-500 text-slate-950'}`}>
                  {voiceOn ? <Volume2 className="h-4 w-4"/> : <VolumeX className="h-4 w-4"/>}
                </button>
                <button type="button" aria-expanded={menuOpen} aria-controls="nav-map-menu"
                  aria-label="Map and display options"
                  title={menuOpen ? 'Hide the options' : 'Show the options'}
                  onClick={() => { if (horizonMain) setHorizonMenuOpen(o => !o); else toggleMapMenu(); }}
                  className={`${look(false)} flex min-w-[40px] items-center justify-center gap-1`}>
                  {menuOpen ? <X className="h-4 w-4"/> : <Layers className="h-4 w-4"/>}
                </button>
              </div>
              {menuOpen && (
                <div id="nav-map-menu" role="group" aria-label="Map and display options"
                  className={rows ? 'pointer-events-auto grid grid-cols-4 gap-1 rounded-lg bg-slate-950/80 p-1' : 'pointer-events-auto flex flex-col gap-1'}>
                  {button('VRP', showVrp, toggleVrp, 'Visual reporting points', undefined, 'Points')}
                  {button('IFR', showFix, toggleFix, 'IFR/GNSS fixes (AIP ENR 4.4)', undefined, 'Fixes')}
                  {button('NAV', showNavaid, toggleNavaid, 'Radio navaids: VOR, DME (AIP ENR 4.1)', undefined, 'Navaids')}
                  {button('OBS', showObstacle, toggleObstacle, 'Obstacles (Sweden: 100 m or more, AIP ENR 5.4; elsewhere openAIP, unofficial)', undefined, 'Obstacles')}
                  {button('TFC', showTraffic, toggleTraffic, 'Traffic: aircraft sending ADS-B (online)', undefined, 'Traffic')}
                  {profileFits && button('PRF', showProfile, toggleProfile, 'The route from the side along the bottom: terrain, cloud, the planned path and where you are', undefined, 'Profile')}
                  {button('NGT', night, cycleNight,
                    'Night colours: a dark map. Auto: after sunset where you are. Tap for auto → on → off.',
                    `Night colours: ${nightSetting}`, nightSetting === 'auto' ? 'Auto' : nightSetting === 'on' ? 'On' : 'Off')}
                  {button('INSET', showInset, toggleInset,
                    horizonMain ? 'The map in a small window over the horizon (tap it to make it the main view)'
                      : 'The artificial horizon in a small window over the map (tap it to make it the main view)',
                    `Inset: ${horizonMain ? 'map' : 'horizon'}`, horizonMain ? 'Map' : 'Horizon')}
                  {horizonMain && trackButton}
                  {!horizonMain && button('HUD', mapHud, toggleMapHud,
                    'HUD on the map: speed and altitude tapes, bank and horizon round the aircraft (worked out from the GPS: no gyro)', undefined, 'Tapes')}
                  {horizonOn && button('GND', groundCover, toggleGroundCover,
                    'The ground on the horizon coloured by what it is (fields, forest, water, built-up, from the map); off: one plain colour', undefined, 'Ground')}
                  {horizonOn && trip && button('FD', showFd, toggleFd,
                    'Flight director on the horizon: magenta bars for the bank and climb that follow the planned route and altitudes, and the route ahead. From the GPS only: for orientation.', undefined, 'Director')}
                </div>
              )}
            </div>
          );
        })()}
        {!follow && fix && (
          <button type="button" onClick={recenter} style={{ bottom: strip + 12 }} className="absolute right-3 z-[1000] flex items-center gap-1 rounded-md bg-slate-900 px-3 py-2 text-sm shadow-lg">
            <Crosshair className="h-4 w-4"/> Centre
          </button>
        )}
      </div>
    </div>
  );
};

/**
 * Ending a flight: the logged times (off block, takeoff, landing, on block), the debriefing pack and
 * the KML (made on the device), and saving it to the account with its times (signed in).
 */
const EndFlight: React.FC<{
  points: TrackPoint[]; log: BlockLog; signedIn: boolean; demo: boolean; defaultName: string;
  planned: Array<{ lat: number; lon: number; code?: string }>; from: string | null; to: string | null;
  onDone: () => void; onKeepFlying: () => void;
}> = ({ points, log, signedIn, demo, defaultName, planned, onDone, onKeepFlying }) => {
  const [name, setName] = React.useState(defaultName);
  const [state, setState] = React.useState<'idle' | 'saving' | { id: number } | { error: string }>('idle');
  const [debrief, setDebrief] = React.useState(false);
  // Asked for feedback on the app the first time this flight's debrief opens (never after a demo).
  const [askFeedback, setAskFeedback] = React.useState<boolean | null>(null);
  const openDebrief = () => { if (askFeedback == null) setAskFeedback(!demo && flightEnded()); setDebrief(true); };
  const stats = trackStats(points);
  // Worked out once when the page opens: on block is when it stopped (or now).
  const [times] = React.useState(() => blockTimesOf(log));
  /** Saves the flight to My flights; true when it was. */
  const save = (): Promise<boolean> => {
    setState('saving');
    return saveTrack(name.trim() || defaultName, points, times).then(
      t => { clearTrack(); clearBlockLog(); clearNavSession(); setState({ id: t.id }); return true; },
      e => {
        setState({ error: e instanceof Error && e.message ? `${e.message} The flight stays on this device: try again when you have a connection.` : 'Could not save the flight.' });
        return false;
      },
    );
  };
  const kml = () => {
    saveFile(kmlFileName(points), flightKml(name.trim() || defaultName, points, times), 'application/vnd.google-earth.kml+xml')
      .catch(() => setState(s => (typeof s === 'object' && 'id' in s ? s : { error: 'Could not share the KML.' })));
  };
  const btn = 'rounded-md px-4 py-2 font-semibold';
  const saved = typeof state === 'object' && 'id' in state ? state.id : null;
  /** Out of the flight from the debriefing pack: saved first when it can be; a failed save stays on this page to retry. */
  const exitFlight = () => {
    if (!signedIn || saved != null) { onDone(); return; }
    void save().then(ok => { if (ok) onDone(); else setDebrief(false); });
  };
  return (
    <div className="space-y-3 text-sm">
      {demo && <p className="rounded bg-sky-900 px-2 py-1 text-xs">Demo flight: its times run faster than the clock, and it isn&apos;t saved.</p>}
      <TimesTable times={times} dark/>
      <p className="tabular-nums text-slate-300">{nmText(stats.nm)} NM flown, {points.length} points. Times from the GPS: check them against the tech log.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${btn} bg-sky-700 hover:bg-sky-600`} onClick={openDebrief}>Debriefing pack</button>
        <button type="button" className={`${btn} bg-slate-700 hover:bg-slate-600`} onClick={kml}>Download KML (Google Earth)</button>
      </div>
      {saved != null ? (
        <>
          <p className="font-semibold text-emerald-400">Saved to My flights, with its times.</p>
          <button type="button" className={`${btn} bg-emerald-600 hover:bg-emerald-500`} onClick={onDone}>Close navigation mode</button>
        </>
      ) : signedIn ? (
        <>
          <label className="block text-xs text-slate-300">
            Name
            <input value={name} maxLength={100} onChange={e => setName(e.target.value)}
              className="mt-1 block w-full rounded border border-slate-600 bg-slate-950 px-2 py-1.5 text-sm text-slate-100"/>
          </label>
          {typeof state === 'object' && 'error' in state && <p className="text-amber-300" role="alert">{state.error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${btn} bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60`} disabled={state === 'saving'} onClick={save}>
              {state === 'saving' ? 'Saving…' : 'Save to My flights'}
            </button>
            <button type="button" className={`${btn} bg-slate-700 hover:bg-slate-600`} onClick={onKeepFlying}>Keep flying</button>
            <button type="button" className={`${btn} text-slate-300 hover:bg-slate-800`} onClick={onDone}>Close without saving</button>
          </div>
        </>
      ) : (
        <>
          {!demo && <p className="text-slate-300">Sign in to keep your flights and their times in My flights.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${btn} bg-slate-700 hover:bg-slate-600`} onClick={onKeepFlying}>Keep flying</button>
            <button type="button" className={`${btn} text-slate-300 hover:bg-slate-800`} onClick={onDone}>Close</button>
          </div>
        </>
      )}
      {debrief && (
        <DebriefPack name={name.trim() || defaultName} points={points} times={times} planned={planned} demo={demo} onClose={() => setDebrief(false)}
          askFeedback={askFeedback === true}
          onExit={exitFlight}
          exitNote={signedIn && saved == null ? 'Saves the flight to My flights and closes navigation mode.'
            : saved != null ? 'Closes navigation mode.' : demo ? 'Closes navigation mode (a demo flight isn\'t saved).'
              : 'Closes navigation mode. Sign in to keep your flights.'}/>
      )}
    </div>
  );
};

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** "south-west": where the aircraft is from the airfield. */
const compass = (deg: number) => POINTS[Math.round(deg / 45) % 8];

/** An airspace in the strip: its name, class and limits, whom to call, and for a tower's zone its ATIS and ground. */
/** A small mark for a minor airspace (gliding sector, sport area…) instead of a bar of its own. */
function minorMark(a: AirspaceView): string {
  return a.type === 'GLIDING' ? '⌇ Gliding' : a.type === 'SPORT' ? '◇ Sport' : `◇ ${adviceFor(a).label}`;
}

const Sheet: React.FC<{ title: string; tone?: 'red'; onClose: () => void; children: React.ReactNode }> = ({ title, tone, onClose, children }) => (
  <div className={`order-4 max-h-[55%] shrink-0 overflow-y-auto border-t-4 bg-slate-900 p-3 lg:landscape:max-h-none lg:landscape:min-h-0 lg:landscape:flex-1 lg:landscape:shrink ${tone === 'red' ? 'border-red-600' : 'border-slate-500'}`}
    role="region" aria-label={title}>
    <div className="mb-2 flex items-center justify-between">
      <h3 className="text-lg font-bold">{title}</h3>
      <button type="button" aria-label={`Close ${title.toLowerCase()}`} className="rounded p-1 hover:bg-slate-800" onClick={onClose}><X className="h-5 w-5"/></button>
    </div>
    {children}
  </div>
);

/** The frequencies along the route in order: airspaces with their own or an airport's, and Sweden Control's sectors. */
const FrequencyList: React.FC<{
  route: RoutePosition[]; airspaces: AirspaceView[] | null; swedenControl: SwedenControlLeg[]; alongNm: number | null;
}> = ({ route, airspaces, swedenControl, alongNm }) => {
  const rows = React.useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ key: string; name: string; fromNm: number; toNm: number; freqs: string[] }> = [];
    for (const c of crossingsAlong(route, airspaces ?? [])) {
      const freqs = contactFrequencies(c.airspace.frequencies).slice(0, 2).map(frequencyText);
      if (!freqs.length || seen.has(c.airspace.id)) continue;
      seen.add(c.airspace.id);
      list.push({ key: c.airspace.id, name: `${c.airspace.name} (${c.airspace.lower.label}–${c.airspace.upper.label})`, fromNm: c.fromNm, toNm: c.toNm, freqs });
    }
    swedenControl.forEach((s, i) => list.push({
      key: `sc-${i}`, name: `Class G: ${s.sector.sector}`, fromNm: s.fromNm, toNm: s.toNm, freqs: [swedenControlText(s.sector)],
    }));
    return list.sort((a, b) => a.fromNm - b.fromNm);
  }, [route, airspaces, swedenControl]);
  return (
    <div className="space-y-2 text-sm">
      <p className="font-semibold tabular-nums">Emergency 121.500</p>
      {airspaces == null && <p className="text-slate-400">Airspace not loaded.</p>}
      <ul className="divide-y divide-slate-700">
        {rows.map(r => {
          const now = alongNm != null && alongNm >= r.fromNm && alongNm <= r.toNm;
          const passed = alongNm != null && alongNm > r.toNm;
          return (
            <li key={r.key} className={`py-1.5 ${passed ? 'opacity-50' : ''} ${now ? 'border-l-4 border-emerald-500 pl-2' : ''}`}>
              <div className="flex justify-between gap-2">
                <span>{r.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-slate-400">
                  {now ? 'now' : passed ? 'passed' : alongNm != null ? `in ${nmText(r.fromNm - alongNm)} NM` : `at ${nmText(r.fromNm)} NM`}
                </span>
              </div>
              <div className="font-semibold tabular-nums">{r.freqs.join(' · ')}</div>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default NavigationMode;

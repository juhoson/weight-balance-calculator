import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { isAfterSunset } from '../lib/flightWarnings';
import { statusBarOn } from '../lib/native';

/**
 * light / dark: always. auto: dark from sunset to sunrise where the flight starts (the planned
 * departure), like navigation mode's night colours; with nothing planned, as the device is set.
 * system: as the device is set (stored by earlier versions; treated as auto).
 */
export type Theme = 'dark' | 'light' | 'system' | 'auto'

type Place = { lat: number; lon: number }

type ThemeProviderProps = {
    children: React.ReactNode
    defaultTheme?: Theme
}

type ThemeProviderState = {
    theme: Theme
    setTheme: (theme: Theme) => void
    /** The colours in use now. */
    resolved: 'dark' | 'light'
    /** Where the sun is looked at for auto: the planned departure, or null. */
    setPlace: (place: Place | null) => void
}

const initialState: ThemeProviderState = {
  theme: 'auto',
  setTheme: () => null,
  resolved: 'light',
  setPlace: () => null,
};

const ThemeProviderContext = createContext<ThemeProviderState>(initialState);

const systemDark = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-color-scheme: dark)').matches;

/** The colours a setting gives now. */
export function resolveTheme(theme: Theme, place: Place | null, now: Date, deviceDark: boolean): 'dark' | 'light' {
  if (theme === 'dark' || theme === 'light') return theme;
  if (place) return isAfterSunset(now, place.lat, place.lon) ? 'dark' : 'light';
  return deviceDark ? 'dark' : 'light';
}

export function ThemeProvider({
  children,
  defaultTheme = 'auto',
  ...props
}: ThemeProviderProps) {
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem('theme') as Theme) || defaultTheme
  );
  const [place, setPlaceState] = useState<Place | null>(null);
  const setPlace = useCallback((p: Place | null) =>
    setPlaceState(prev => (prev?.lat === p?.lat && prev?.lon === p?.lon ? prev : p)), []);
  // Ticks a minute at a time, and with the device's setting, so auto turns dark at sunset by itself.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (theme === 'dark' || theme === 'light') return;
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const changed = () => setNow(Date.now());
    media?.addEventListener?.('change', changed);
    return () => { window.clearInterval(id); media?.removeEventListener?.('change', changed); };
  }, [theme]);
  const resolved = resolveTheme(theme, place, new Date(now), systemDark());

  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove('light', 'dark');
    root.classList.add(resolved);
    statusBarOn(resolved);
  }, [resolved]);

  const value: ThemeProviderState = {
    theme,
    resolved,
    setTheme: (next: Theme) => {
      localStorage.setItem('theme', next);
      setTheme(next);
    },
    setPlace,
  };

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

export const useTheme = () => {
  const context = useContext(ThemeProviderContext);

  if (context === undefined)
    throw new Error('useTheme must be used within a ThemeProvider');

  return context;
};

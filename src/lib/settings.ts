/**
 * Settings that follow the pilot: kept with the account when signed in (so every device has them),
 * and on this device too (signed out, offline, or before the account answers).
 */
import React from 'react';
import { saveSettings } from '../api/backend';
import { session, type UserSettings } from '../api/session';
import { useAuth } from '../api/useAuth';

/** Where this device kept the voice switch before it followed the account. */
export const VOICE_KEY = 'nav.voice';
/** This device's copy of the emergency track switch (signed out of the account's answer, offline). */
export const EMERGENCY_TRACK_KEY = 'nav.emergencyTrack';

function readLocal(key: string, initial: boolean): boolean {
  try { const v = localStorage.getItem(key); return v == null ? initial : v === 'yes'; } catch { return initial; }
}
function writeLocal(key: string, on: boolean): void {
  try { localStorage.setItem(key, on ? 'yes' : 'no'); } catch { /* private mode */ }
}

/** Changes one setting: on this device at once, and with the account when signed in. */
export async function changeSetting<K extends keyof UserSettings>(key: K, value: UserSettings[K]): Promise<void> {
  if (key === 'voice') writeLocal(VOICE_KEY, value as boolean);
  if (key === 'emergencyTrack') writeLocal(EMERGENCY_TRACK_KEY, value as boolean);
  const user = session.getState().user;
  if (!user) return;
  const next = { ...(user.settings ?? {}), [key]: value };
  // Shown at once; the account's answer follows.
  session.updateUser({ ...user, settings: next });
  await saveSettings(next).catch(() => undefined);
}

/** Spoken warnings in navigation mode: the account's choice when it has one, else this device's. */
export function useVoiceWarnings(): [boolean, (on: boolean) => void] {
  const { user } = useAuth();
  const [local, setLocal] = React.useState(() => readLocal(VOICE_KEY, true));
  const on = user?.settings?.voice ?? local;
  const set = React.useCallback((value: boolean) => {
    setLocal(value);
    void changeSetting('voice', value);
  }, []);
  return [on, set];
}

/** The emergency track (sent while the emergency page is open, lib/emergencyUpload): on unless turned off. */
export function useEmergencyTrack(): [boolean, (on: boolean) => void] {
  const { user } = useAuth();
  const [local, setLocal] = React.useState(() => readLocal(EMERGENCY_TRACK_KEY, true));
  const on = user?.settings?.emergencyTrack ?? local;
  const set = React.useCallback((value: boolean) => {
    setLocal(value);
    void changeSetting('emergencyTrack', value);
  }, []);
  return [on, set];
}

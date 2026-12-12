/**
 * Spoken warnings in navigation mode: short clips recorded once (scripts/voice/generate.py, the
 * phrases in data/voicePhrases.json) and shipped with the app, so they play offline; a clip that
 * can't be played is spoken by the device's own speech instead. One message at a time, in order.
 */
import phrases from '../data/voicePhrases.json';

export type Clip = keyof typeof phrases;
const TEXT = phrases as Record<Clip, string>;

/** Where the clips are: next to the app's files (PUBLIC_URL is '.' in the apps, '' on the web). */
const clipUrl = (clip: Clip) => `${process.env.PUBLIC_URL || ''}/voice/${clip}.mp3`;

let queue: Clip[][] = [];
let playing = false;

function speakText(text: string): Promise<void> {
  return new Promise(resolve => {
    try {
      const synth = window.speechSynthesis;
      if (!synth || typeof SpeechSynthesisUtterance === 'undefined') { resolve(); return; }
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-GB';
      u.onend = () => resolve();
      u.onerror = () => resolve();
      synth.speak(u);
    } catch {
      resolve();
    }
  });
}

function playClip(clip: Clip): Promise<void> {
  return new Promise(resolve => {
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    try {
      const audio = new Audio(clipUrl(clip));
      audio.onended = finish;
      audio.onerror = () => { speakText(TEXT[clip]).then(finish); };
      const started = audio.play();
      if (started && typeof started.catch === 'function') started.catch(() => { speakText(TEXT[clip]).then(finish); });
      // Never stuck on a clip that neither ends nor fails.
      setTimeout(finish, 6000);
    } catch {
      speakText(TEXT[clip]).then(finish);
    }
  });
}

async function pump(): Promise<void> {
  if (playing) return;
  playing = true;
  while (queue.length) {
    const message = queue.shift() as Clip[];
    for (const clip of message) await playClip(clip);
  }
  playing = false;
}

/** Says a message (clips in order) after any already being said. */
export function say(message: Clip[]): void {
  if (message.length === 0) return;
  queue.push(message);
  void pump();
}

/** Drops what hasn't been said yet (muted, or navigation mode closed). */
export function hush(): void {
  queue = [];
}

/**
 * Lets the page play sound later without a tap (browsers allow it after one): called from the tap
 * that starts navigation mode.
 */
export function unlockVoice(): void {
  try {
    const a = new Audio(clipUrl('traffic'));
    a.muted = true;
    const p = a.play();
    if (p && typeof p.then === 'function') p.then(() => { a.pause(); }, () => undefined);
  } catch {
    // No audio: the warnings stay on screen.
  }
}

const CLOCK: Clip[] = ['clock-1', 'clock-2', 'clock-3', 'clock-4', 'clock-5', 'clock-6', 'clock-7', 'clock-8', 'clock-9', 'clock-10', 'clock-11', 'clock-12'];
const DIGITS: Clip[] = ['digit-0', 'digit-1', 'digit-2', 'digit-3', 'digit-4', 'digit-5', 'digit-6', 'digit-7', 'digit-8', 'digit-9'];

/** "two o'clock" for a clock position 1–12. */
export const clockClip = (clock: number): Clip => CLOCK[((Math.round(clock) - 1) % 12 + 12) % 12];

/** "in two minutes" (1–3). */
export const inMinutesClip = (minutes: number): Clip => (minutes <= 1.5 ? 'in-1-min' : minutes <= 2.5 ? 'in-2-min' : 'in-3-min');

/** A number said digit by digit, as on the radio: 1012 → "one zero one two". */
export const digitClips = (n: number): Clip[] => String(Math.round(Math.abs(n))).split('').map(d => DIGITS[Number(d)]);

/** Spoken on the ground all the same: reminders that belong there. */
export const GROUND_SPOKEN = new Set(['close-flight-plan']);

/**
 * Which of the warnings showing now are to be said: the new ones (not said while they stayed). On the
 * ground only GROUND_SPOKEN; the others stay unsaid, so one still there after the takeoff is said then.
 */
export function toSay<W extends { key: string }>(showing: W[], said: ReadonlySet<string>, onGround: boolean): { say: W[]; said: Set<string> } {
  const fresh = showing.filter(x => !said.has(x.key));
  const heard = onGround ? fresh.filter(x => GROUND_SPOKEN.has(x.key)) : fresh;
  const keys = showing.map(x => x.key).filter(k => !onGround || GROUND_SPOKEN.has(k));
  return { say: heard, said: new Set(keys) };
}

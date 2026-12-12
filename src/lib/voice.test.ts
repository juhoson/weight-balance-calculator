import phrases from '../data/voicePhrases.json';
import { clockClip, digitClips, inMinutesClip, toSay } from './voice';
import fs from 'fs';
import path from 'path';

test('every phrase has its recorded clip in public/voice', () => {
  const missing = Object.keys(phrases).filter(k => !fs.existsSync(path.join(__dirname, '..', '..', 'public', 'voice', `${k}.mp3`)));
  expect(missing).toEqual([]);
});

test('clock positions, minutes and digits as clips', () => {
  expect(clockClip(2)).toBe('clock-2');
  expect(clockClip(12)).toBe('clock-12');
  expect(clockClip(0)).toBe('clock-12');
  expect(inMinutesClip(0.8)).toBe('in-1-min');
  expect(inMinutesClip(2.2)).toBe('in-2-min');
  expect(inMinutesClip(2.9)).toBe('in-3-min');
  expect(digitClips(1012)).toEqual(['digit-1', 'digit-0', 'digit-1', 'digit-2']);
  expect(digitClips(998)).toEqual(['digit-9', 'digit-9', 'digit-8']);
});

describe('what is said, in the air and on the ground', () => {
  const obstacle = { key: 'obstacle:mast' }, close = { key: 'close-flight-plan' };
  it('on the ground: only the ground reminders; a warning is kept for after the takeoff', () => {
    const ground = toSay([obstacle, close], new Set(), true);
    expect(ground.say).toEqual([close]);
    // Airborne with it still there: said now, once.
    const air = toSay([obstacle], ground.said, false);
    expect(air.say).toEqual([obstacle]);
    expect(toSay([obstacle], air.said, false).say).toEqual([]);
  });
  it('in the air: each new one once, again if it goes and comes back', () => {
    const a = toSay([obstacle], new Set(), false);
    expect(a.say).toEqual([obstacle]);
    const gone = toSay([], a.said, false);
    expect(toSay([obstacle], gone.said, false).say).toEqual([obstacle]);
  });
});

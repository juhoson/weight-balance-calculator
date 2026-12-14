import React from 'react';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { type FeedbackIssue, sendFeedback, type TrackPoint } from '../../api/backend';
import { stopAsking } from '../../lib/feedbackPrompt';
import { isNative, nativePlatform } from '../../lib/native';

const FLIGHT_ISSUES: Array<[FeedbackIssue, string]> = [
  ['map', 'Map'], ['horizon', 'Horizon view'], ['warnings', 'Warnings'], ['taxi', 'Taxi and airport map'],
  ['weather', 'Weather and NOTAMs'], ['gps', 'GPS and position'], ['other', 'Something else'],
];
/** From the footer, not after a flight: the planner's parts too. */
const APP_ISSUES: Array<[FeedbackIssue, string]> = [
  ['wb', 'Weight and balance'], ['planning', 'Route planning'], ['weather', 'Weather and NOTAMs'], ['map', 'Map'],
  ['navigation', 'Navigation'], ['other', 'Something else'],
];

async function appVersion(): Promise<string | null> {
  if (!isNative()) return null;
  try {
    const { App } = await import('@capacitor/app');
    const info = await App.getInfo();
    return `${info.version} (${info.build})`;
  } catch {
    return null;
  }
}

/**
 * How the app did on this flight, under the debrief: open when asked (the first flights, then every
 * fifth), a link otherwise. The track is sent only if ticked.
 */
const FeedbackCard: React.FC<{
  asked: boolean; flightName: string | null; points: TrackPoint[]; demo?: boolean;
  /** From the footer: about the whole app, always open, never "don't ask after flights". */
  anywhere?: boolean; onSent?: () => void;
}> = ({ asked, flightName, points, demo, anywhere = false, onSent }) => {
  const [open, setOpen] = React.useState(asked || anywhere);
  const ISSUES = anywhere ? APP_ISSUES : FLIGHT_ISSUES;
  const [rating, setRating] = React.useState<'good' | 'bad' | null>(null);
  const [issues, setIssues] = React.useState<FeedbackIssue[]>([]);
  const [message, setMessage] = React.useState('');
  const [withTrack, setWithTrack] = React.useState(false);
  const [state, setState] = React.useState<'idle' | 'sending' | 'sent' | 'failed' | 'off'>('idle');
  const empty = rating == null && issues.length === 0 && !message.trim();

  if (state === 'off') return <p className="no-print mx-auto max-w-[186mm] px-4 pb-4 text-xs text-neutral-500">We won't ask after flights again. You can still send feedback from the link under the debrief.</p>;
  if (state === 'sent') return <p className="no-print mx-auto max-w-[186mm] px-4 pb-4 text-sm font-semibold text-emerald-700" role="status">Thanks: your feedback was sent.</p>;
  if (!open) {
    return (
      <div className="no-print mx-auto max-w-[186mm] px-4 pb-4">
        <button type="button" className="text-sm font-semibold text-sky-700 underline" onClick={() => setOpen(true)}>Feedback on the app</button>
      </div>
    );
  }
  const toggle = (i: FeedbackIssue) => setIssues(was => (was.includes(i) ? was.filter(x => x !== i) : [...was, i]));
  const send = async () => {
    setState('sending');
    try {
      await sendFeedback({
        rating, issues, message: message.trim() || null, platform: nativePlatform(), appVersion: await appVersion(),
        flightName: flightName ? flightName.slice(0, 100) : null, demo: !!demo, track: withTrack && points.length >= 2 ? points : null,
      });
      setState('sent');
      onSent?.();
    } catch {
      setState('failed');
    }
  };
  const chip = (on: boolean) => `rounded-full border px-3 py-1 text-sm ${on ? 'border-sky-700 bg-sky-700 text-white' : 'border-neutral-300 hover:bg-neutral-100'}`;
  return (
    <section className="no-print mx-auto mb-4 max-w-[186mm] px-4" aria-label="Feedback on the app" data-testid="feedback-card">
      <div className="space-y-3 rounded-lg border border-neutral-200 bg-neutral-50 p-4">
        <h2 className="text-sm font-bold uppercase tracking-wide text-neutral-500">{anywhere ? 'How is the app working for you?' : 'How did the app do on this flight?'}</h2>
        <div className="flex gap-2">
          <button type="button" aria-pressed={rating === 'good'} className={`${chip(rating === 'good')} flex items-center gap-1`}
            onClick={() => setRating(rating === 'good' ? null : 'good')}><ThumbsUp className="h-4 w-4"/> Went well</button>
          <button type="button" aria-pressed={rating === 'bad'} className={`${chip(rating === 'bad')} flex items-center gap-1`}
            onClick={() => setRating(rating === 'bad' ? null : 'bad')}><ThumbsDown className="h-4 w-4"/> Something wasn't right</button>
        </div>
        <div>
          <p className="mb-1 text-sm text-neutral-600">What didn't work? (optional)</p>
          <div className="flex flex-wrap gap-2">
            {ISSUES.map(([k, label]) => (
              <button key={k} type="button" aria-pressed={issues.includes(k)} className={chip(issues.includes(k))} onClick={() => toggle(k)}>{label}</button>
            ))}
          </div>
        </div>
        <textarea aria-label="Anything else" placeholder="Anything else? What happened, and where?" maxLength={4000} rows={3}
          className="w-full rounded-md border border-neutral-300 bg-white p-2 text-sm" value={message} onChange={e => setMessage(e.target.value)}/>
        {points.length >= 2 && (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={withTrack} onChange={e => setWithTrack(e.target.checked)}/>
            <span>Include this flight's track (positions and altitudes), so we can see where it happened</span>
          </label>
        )}
        {state === 'failed' && <p className="text-sm text-red-600" role="alert">Could not send it. Check your connection and try again.</p>}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={empty || state === 'sending'} onClick={send}
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">
            {state === 'sending' ? 'Sending…' : 'Send feedback'}
          </button>
          {asked && !anywhere && (
            <button type="button" className="text-xs text-neutral-500 underline" onClick={() => { stopAsking(); setState('off'); }}>
              Don't ask after flights
            </button>
          )}
        </div>
      </div>
    </section>
  );
};

export default FeedbackCard;

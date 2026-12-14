import React from 'react';
import { deleteFeedback, downloadFeedbackTrack, type FeedbackView, listFeedback } from '../../api/backend';

const ISSUE_NAMES: Record<string, string> = {
  map: 'Map', horizon: 'Horizon', warnings: 'Warnings', taxi: 'Taxi', weather: 'Weather/NOTAMs', gps: 'GPS', other: 'Other',
  wb: 'Weight and balance', planning: 'Route planning', navigation: 'Navigation',
};

/** Site admins: the feedback pilots sent from the app, newest first, with the track when they included it. */
const FeedbackAdmin: React.FC = () => {
  const [items, setItems] = React.useState<FeedbackView[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    listFeedback().then(setItems).catch(() => setError('Could not load the feedback.'));
  }, []);
  const remove = (id: number) => {
    if (!window.confirm('Delete this feedback?')) return;
    deleteFeedback(id).then(() => setItems(was => was?.filter(f => f.id !== id) ?? null)).catch(() => setError('Could not delete it.'));
  };
  if (error) return <p className="text-sm text-destructive" role="alert">{error}</p>;
  if (!items) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (items.length === 0) return <p className="text-sm text-muted-foreground">No feedback yet.</p>;
  return (
    <ul className="space-y-3" data-testid="feedback-list">
      {items.map(f => (
        <li key={f.id} className="rounded-lg border p-3 text-sm">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <strong>{f.rating === 'good' ? '👍 Went well' : f.rating === 'bad' ? '👎 Not right' : 'No rating'}</strong>
            <span className="text-muted-foreground">{new Date(f.createdAt).toLocaleString('en-GB')}</span>
            <span className="text-muted-foreground">{f.from ?? 'Not signed in'}</span>
            <span className="text-muted-foreground">{f.platform}{f.appVersion ? ` ${f.appVersion}` : ''}</span>
            {f.flightName && <span className="text-muted-foreground">{f.flightName}{f.demo ? ' (demo)' : ''}</span>}
          </div>
          {f.issues.length > 0 && <p className="mt-1">Not working: {f.issues.map(i => ISSUE_NAMES[i] ?? i).join(', ')}</p>}
          {f.message && <p className="mt-1 whitespace-pre-wrap">{f.message}</p>}
          <div className="mt-2 flex gap-3">
            {f.trackPoints > 0 && (
              <button type="button" className="text-primary underline" onClick={() => downloadFeedbackTrack(f.id).catch(() => setError('Could not download the track.'))}>
                Track (KML, {f.trackPoints} points)
              </button>
            )}
            <button type="button" className="text-destructive underline" onClick={() => remove(f.id)}>Delete</button>
          </div>
        </li>
      ))}
    </ul>
  );
};

export default FeedbackAdmin;

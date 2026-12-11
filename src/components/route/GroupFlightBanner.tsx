import React from 'react';
import { Loader2, Users, X } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { fetchGroupFlight, type GroupFlight, joinGroupFlight, leaveGroupFlight } from '../../api/backend';
import { clearIncomingLink, incomingLink, onIncomingLink } from '../../lib/incomingLink';
import { GROUP_PARAM, lastCallSign, rememberCallSign, setActiveGroup, toActive, useActiveGroup } from '../../lib/groupFlight';
import { track } from '../../lib/analytics';

interface Props {
  signedIn: boolean;
  /** The aircraft's registration, offered as the call sign. */
  registration?: string | null;
}

/** "14:00Z", or "tomorrow 14:00Z" (a group lasts a day), in UTC as the rest of the app. */
export function utcTime(iso: string, now = Date.now()): string {
  const at = new Date(iso).toISOString();
  const day = (t: string) => t.slice(0, 10);
  const today = new Date(now).toISOString();
  const tomorrow = new Date(now + 86_400_000).toISOString();
  const prefix = day(at) === day(today) ? '' : day(at) === day(tomorrow) ? 'tomorrow ' : `${day(at)} `;
  return `${prefix}${at.slice(11, 16)}Z`;
}

/** What the group flight is about, and that it is awareness only. */
export const GROUP_FLIGHT_NOTE = 'In navigation, everyone in the group sees the others on the map: only the latest position, '
  + 'as old as the last mobile connection, and gone when you leave or the group ends after a day. '
  + 'Not for avoiding each other: keep looking out and talking on the radio.';

/**
 * Flying together, in the planner: joining a group flight from its link (?g=CODE), and once in one,
 * which it is and leaving it.
 */
const GroupFlightBanner: React.FC<Props> = ({ signedIn, registration }) => {
  const active = useActiveGroup();
  const [search, setSearch] = React.useState(incomingLink);
  React.useEffect(() => onIncomingLink(setSearch), []);
  const code = new URLSearchParams(search).get(GROUP_PARAM)?.trim().toUpperCase() || null;
  return (
    <>
      {code && code !== active?.code && <JoinGroup key={code} code={code} signedIn={signedIn} registration={registration}/>}
      {active && <ActiveGroupBar/>}
    </>
  );
};

const JoinGroup: React.FC<Props & { code: string }> = ({ code, signedIn, registration }) => {
  const [group, setGroup] = React.useState<GroupFlight | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [callSign, setCallSign] = React.useState(() => lastCallSign() || registration || '');
  const [busy, setBusy] = React.useState(false);
  const [dismissed, setDismissed] = React.useState(false);

  React.useEffect(() => {
    if (!signedIn) return;
    let live = true;
    fetchGroupFlight(code).then(g => { if (live) setGroup(g); })
      .catch((e: unknown) => { if (live) setError(e instanceof Error ? e.message : 'Could not open the group flight.'); });
    return () => { live = false; };
  }, [code, signedIn]);

  if (dismissed) return null;
  const close = () => { setDismissed(true); clearIncomingLink([GROUP_PARAM]); };
  const join = async () => {
    const c = callSign.trim();
    if (!c) return;
    setBusy(true);
    setError(null);
    try {
      const g = await joinGroupFlight(code, c);
      rememberCallSign(c);
      setActiveGroup(toActive(g, c));
      track('group-flight-join');
      clearIncomingLink([GROUP_PARAM]);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not join.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2 rounded-xl border border-violet-400/60 bg-violet-50 p-4 dark:bg-violet-950/40" role="status" data-testid="group-join">
      <div className="flex items-start gap-3">
        <Users className="mt-0.5 h-5 w-5 shrink-0 text-violet-600 dark:text-violet-300"/>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold">Fly together{group?.name ? `: ${group.name}` : ''}</p>
          {group && (
            <p className="text-xs text-muted-foreground">
              {group.createdBy ? `Started by ${group.createdBy} · ` : ''}{group.memberCount} pilot{group.memberCount === 1 ? '' : 's'} · until {utcTime(group.expiresAt)}
            </p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">{GROUP_FLIGHT_NOTE}</p>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label="Dismiss" onClick={close}><X className="h-4 w-4"/></Button>
      </div>
      {!signedIn && <p className="text-sm">Sign in to join the group flight.</p>}
      {signedIn && !group && !error && <p className="flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin"/> Opening…</p>}
      {signedIn && group && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); void join(); }}>
          <div className="min-w-[10rem] flex-1">
            <label htmlFor="group-call-sign" className="text-xs text-muted-foreground">Your call sign, as the others see you</label>
            <Input id="group-call-sign" value={callSign} maxLength={20} onChange={e => setCallSign(e.target.value)}
              placeholder="e.g. SE-ABC" className="bg-background"/>
          </div>
          <Button type="submit" disabled={busy || !callSign.trim()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin"/> : 'Join'}
          </Button>
        </form>
      )}
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
    </div>
  );
};

/** In a group flight: which, as whom, and leaving it. */
export const ActiveGroupBar: React.FC = () => {
  const active = useActiveGroup();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  if (!active) return null;
  const leave = async () => {
    setBusy(true);
    setError(null);
    try {
      await leaveGroupFlight(active.code);
      setActiveGroup(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Could not leave.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-violet-400/60 bg-violet-50 px-4 py-2 text-sm dark:bg-violet-950/40"
      data-testid="group-active">
      <Users className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300"/>
      <p className="min-w-0 flex-1">
        <span className="font-semibold">Flying together{active.name ? `: ${active.name}` : ''}</span>
        <span className="text-muted-foreground"> · as {active.callSign} · until {utcTime(active.expiresAt)}</span>
      </p>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={leave}>Leave</Button>
      {error && <p className="w-full text-xs text-red-600" role="alert">{error}</p>}
    </div>
  );
};

export default GroupFlightBanner;

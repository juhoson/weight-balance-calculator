/**
 * In navigation, in a group flight: our position sent every GROUP_POLL_MS, the others' coming back
 * (or only fetched, when there's nothing to send: no fix yet, or the demo flight). A group that has
 * ended (or was left elsewhere) is let go; a failed connection keeps the last positions, ageing.
 */
import React from 'react';
import { ApiError, fetchGroupFlight, type GroupMember, sendGroupPosition } from '../api/backend';
import { type ActiveGroup, GROUP_POLL_MS, setActiveGroup } from './groupFlight';

export interface GroupFix {
  lat: number;
  lon: number;
  altFt: number | null;
  trackDeg: number | null;
  speedKt: number | null;
  at: number;
}

export function useGroupPositions(group: ActiveGroup | null, fixRef: React.MutableRefObject<GroupFix | null>, send: boolean, on: boolean) {
  const [members, setMembers] = React.useState<GroupMember[] | null>(null);
  const [failed, setFailed] = React.useState(false);
  const code = group?.code ?? null;
  React.useEffect(() => {
    setMembers(null);
    setFailed(false);
    if (!code || !on) return;
    let live = true;
    const tick = () => {
      const f = send ? fixRef.current : null;
      const call = f
        ? sendGroupPosition(code, { lat: f.lat, lon: f.lon, altFt: f.altFt, trackDeg: f.trackDeg, gsKt: f.speedKt, at: f.at })
        : fetchGroupFlight(code);
      call.then(g => { if (live) { setMembers(g.members); setFailed(false); } }, (e: unknown) => {
        if (!live) return;
        // Ended, or no longer in it: let it go.
        if (e instanceof ApiError && (e.status === 404 || e.status === 403)) setActiveGroup(null);
        else setFailed(true);
      });
    };
    tick();
    const id = setInterval(tick, GROUP_POLL_MS);
    return () => { live = false; clearInterval(id); };
    // The ref is read at each tick: what it holds may change, the ref itself isn't a reason to start again.
  }, [code, send, on]);
  return { members, failed };
}

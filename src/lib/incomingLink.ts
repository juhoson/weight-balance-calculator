/**
 * The link the planner was opened with: in a browser the page's address; in the apps the link that
 * opened them (a universal link on iOS, an app link on Android), at launch or while running. The
 * shared-route banner listens here, so a link tapped while the app is open shows its route too.
 */
import { isNative } from './native';

type Listener = (search: string) => void;
/** In the apps: the link that opened them (their own address is the app's). */
let current = '';
const listeners = new Set<Listener>();

function receive(url: string): void {
  const q = url.indexOf('?');
  if (q < 0) return;
  current = url.slice(q).split('#')[0];
  listeners.forEach(l => l(current));
}

let started = false;
function start(): void {
  if (started || !isNative()) return;
  started = true;
  import('@capacitor/app').then(async ({ App }) => {
    App.addListener('appUrlOpen', e => receive(e.url));
    try {
      const launch = await App.getLaunchUrl();
      if (launch?.url) receive(launch.url);
    } catch { /* none */ }
  }).catch(() => { /* not in this build */ });
}

/** The query (?r=…) of the latest link; listened to until the returned function is called. */
export function onIncomingLink(listener: Listener): () => void {
  start();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const incomingLink = (): string => (isNative() ? current : window.location.search);

/** Done with the link: a reload (or the banner closed) doesn't show it again. */
export function clearIncomingLink(params: string[]): void {
  try {
    const url = new URL(window.location.href);
    params.forEach(p => url.searchParams.delete(p));
    window.history.replaceState(null, '', url.toString());
  } catch { /* ignore */ }
  const rest = new URLSearchParams(current);
  params.forEach(p => rest.delete(p));
  current = rest.toString() ? `?${rest.toString()}` : '';
}

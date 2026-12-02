// Usage counts for /status: one row per real request, page view or download. No addresses, nothing typed, no account id.
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export type Event = { action: string; target?: string | null; ok: boolean; status?: number | null; ms?: number | null };

function deviceId() {
  try {
    let id = localStorage.getItem('novella-device');
    if (!id) localStorage.setItem('novella-device', (id = crypto.randomUUID()));
    return id;
  } catch { return 'nostore-' + Math.random().toString(36).slice(2, 12); } // private mode: one id per visit
}
let device = '';

/** Sends one event. Never throws, never blocks, and never goes through timedFetch (so it can't count itself). */
export function track(e: Event) {
  if (!url || !key || typeof window === 'undefined') return;
  device ||= deviceId();
  fetch(`${url}/rest/v1/events`, {
    method: 'POST', keepalive: true,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ app: 'site', device, action: e.action.slice(0, 40), target: e.target?.slice(0, 80) ?? null, ok: e.ok, status: e.status ?? null, ms: e.ms == null ? null : Math.min(600000, Math.round(e.ms)) }),
  }).catch(() => {});
}

/** "/auth/v1/token?grant_type=password" → "sign in"; anything else keeps its route, e.g. "GET /rest/profiles". */
export function actionFor(method: string, path: string) {
  const p = path.replace(/\/v1\//, '/');
  const named: Record<string, string> = { '/auth/token': 'sign in', '/auth/signup': 'sign up', '/auth/logout': 'sign out', '/auth/recover': 'reset password', '/auth/user': method === 'GET' ? 'account check' : 'account update' };
  return named[p] || `${method} ${p}`.slice(0, 40);
}

/** fetch for the Supabase client: times every request it makes. */
export const timedFetch: typeof fetch = async (input, init) => {
  const t = performance.now();
  const req = new Request(input, init);
  const { pathname } = new URL(req.url);
  const action = actionFor(req.method, pathname);
  try {
    const res = await fetch(input, init);
    track({ action, target: pathname.split('/')[3] || null, ok: res.ok, status: res.status, ms: performance.now() - t });
    return res;
  } catch (err) {
    track({ action, ok: false, status: 0, ms: performance.now() - t });
    throw err;
  }
};

/** First load: the real time the page took to arrive. Later views happen in the page, so they carry no time. */
let first = true;
export function pageView(path: string) {
  if (first) {
    first = false;
    const nav = performance.getEntriesByType('navigation')[0] as (PerformanceNavigationTiming & { responseStatus?: number }) | undefined;
    const status = nav?.responseStatus || 200;
    return track({ action: 'page load', target: path, ok: status < 400, status, ms: nav ? nav.responseEnd - nav.startTime : null });
  }
  track({ action: 'page view', target: path, ok: true });
}

/** While a tab is visible it counts as an active device. */
export function heartbeat() {
  const beat = () => document.visibilityState === 'visible' && track({ action: 'heartbeat', ok: true });
  beat();
  const t = setInterval(beat, 60_000);
  document.addEventListener('visibilitychange', beat);
  return () => { clearInterval(t); document.removeEventListener('visibilitychange', beat); };
}

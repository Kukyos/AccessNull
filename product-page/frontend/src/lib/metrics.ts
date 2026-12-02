// Everything /status shows, worked out from the raw event rows. No number here is stored or typed in.
export type Row = { id: number; at: string; app: 'site' | 'novella'; device: string; action: string; target: string | null; ok: boolean; status: number | null; ms: number | null };
export type Minute = { t: number; ok: number; failed: number; avg: number | null; p95: number | null };

const MIN = 60_000;
export const ACTIVE_FOR = 2 * MIN; // a device that sent anything (a heartbeat counts) in the last 2 minutes is active

/** Nearest-rank percentile of a list of times. */
export function percentile(xs: number[], p: number) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Requests are every event but heartbeats; an error is a request that failed. */
export function summarize(rows: Row[], now: number, minutes = 30) {
  const from = now - minutes * MIN;
  const seen = rows.filter(r => Date.parse(r.at) > from);
  const reqs = seen.filter(r => r.action !== 'heartbeat');
  const lastMin = reqs.filter(r => Date.parse(r.at) > now - MIN);
  const times = reqs.flatMap(r => (r.ms == null ? [] : [r.ms]));
  const failed = reqs.filter(r => !r.ok).length;
  const start = Math.floor(now / MIN) * MIN - (minutes - 1) * MIN;
  const perMinute: Minute[] = Array.from({ length: minutes }, (_, i) => {
    const t = start + i * MIN, inIt = reqs.filter(r => { const a = Date.parse(r.at); return a >= t && a < t + MIN; });
    const ms = inIt.flatMap(r => (r.ms == null ? [] : [r.ms]));
    return { t, ok: inIt.filter(r => r.ok).length, failed: inIt.filter(r => !r.ok).length, avg: mean(ms), p95: percentile(ms, 95) };
  });
  return {
    perMinute,
    rpm: lastMin.length,
    requests: reqs.length,
    failed,
    errorRate: reqs.length ? failed / reqs.length : 0,
    avg: mean(times),
    p95: percentile(times, 95),
    active: new Set(rows.filter(r => Date.parse(r.at) > now - ACTIVE_FOR).map(r => r.device)).size,
    activeByApp: { site: new Set(rows.filter(r => r.app === 'site' && Date.parse(r.at) > now - ACTIVE_FOR).map(r => r.device)).size, novella: new Set(rows.filter(r => r.app === 'novella' && Date.parse(r.at) > now - ACTIVE_FOR).map(r => r.device)).size },
  };
}

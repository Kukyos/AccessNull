// Usage counts for the live status page (<site>/status): each real request Novella makes, its result and time.
// Never a page address, nothing typed or said, no account id. Off with Settings, Privacy, "Send usage counts".
// Table: product-page/backend/supabase/migrations/20261202120000_events.sql

/** Which service a request went to, by host only. */
export function actionForUrl(u) {
  let host = '';
  try { host = new URL(u).hostname; } catch { return { action: 'request', target: null }; }
  const named = [[/elevenlabs\.io$/, 'voice'], [/speko\.(dev|ai)$/, 'nova brain'], [/openrouter\.ai$|airouter|anthropic\.com$/, 'nova brain'], [/supabase\.co$/, 'account'], [/googleapis\.com$|gstatic\.com$/, 'fonts']];
  return { action: named.find(([re]) => re.test(host))?.[1] || 'web request', target: host.slice(0, 80) };
}

/** track(e) queues an event and sends the queue once a second (or at 50). Never throws. */
export function createUsage({ url, key, fetch, device, on = () => true, every = 1000 }) {
  let q = [], timer = null;
  const flush = () => {
    timer = null;
    if (!q.length) return;
    const body = JSON.stringify(q); q = [];
    fetch(`${url}/rest/v1/events`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body }).catch(() => {});
  };
  const track = e => {
    try {
      if (!url || !key || !on()) return;
      q.push({ app: 'novella', device: device(), action: String(e.action).slice(0, 40), target: e.target == null ? null : String(e.target).slice(0, 80), ok: !!e.ok, status: e.status ?? null, ms: e.ms == null ? null : Math.min(600000, Math.max(0, Math.round(e.ms))) });
      if (q.length >= 50) flush(); else timer ||= setTimeout(flush, every);
    } catch {}
  };
  return { track, flush };
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { type Minute, type Row, summarize } from '../lib/metrics';

// Live status: every number is worked out in the page from the raw events the site and Novella send (lib/metrics.ts).
const WINDOW = 30; // minutes
const KEEP = 5000;
const C = { ok: '#6284F5', failed: '#F0566F', avg: '#6284F5', p95: '#C08A00' }; // checked with the dataviz validator on #111113
type App = 'all' | 'site' | 'novella';

const fmtMs = (ms: number | null) => (ms == null ? '–' : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);
const fmtTime = (t: number | string) => new Date(t).toLocaleTimeString('en-IN', { hour12: false });
const hm = (t: number) => new Date(t).toLocaleTimeString('en-IN', { hour12: false, hour: '2-digit', minute: '2-digit' });

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** A bar with a 4px rounded top and a square foot. */
const bar = (x: number, y: number, w: number, h: number, r = 4) => {
  if (h <= 0) return '';
  r = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
};

function Legend({ items }: { items: [string, string][] }) {
  return <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">{items.map(([c, l]) => <li key={l} className="flex items-center gap-2"><i className="inline-block size-3 rounded-full" style={{ background: c }} aria-hidden="true" />{l}</li>)}</ul>;
}

function Tip({ x, w, children }: { x: number; w: number; children: React.ReactNode }) {
  return <div className="pointer-events-none absolute top-2 z-10 rounded-xl border border-line bg-panel px-3 py-2 text-sm whitespace-nowrap shadow-lg" style={x > w / 2 ? { right: w - x + 12 } : { left: x + 12 }}>{children}</div>;
}

const H = 220, PAD = { l: 44, r: 12, t: 12, b: 28 };
function scaleMax(v: number) { const steps = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 60000]; return steps.find(s => s >= v) ?? v; }

function RequestsChart({ data }: { data: Minute[] }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const max = scaleMax(Math.max(1, ...data.map(d => d.ok + d.failed)));
  const iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b, band = iw / data.length, bw = Math.min(24, band * 0.7);
  const y = (v: number) => PAD.t + ih - (v / max) * ih;
  const total = data.reduce((s, d) => s + d.ok + d.failed, 0);
  const d = hover == null ? null : data[hover];
  return (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      <svg width={W} height={H} role="img" aria-label={`Requests per minute, last ${WINDOW} minutes: ${total} in total. The table below lists each one.`}>
        {[0, max / 2, max].map(v => <g key={v}><line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="#26262B" /><text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="#B3B2BC">{v}</text></g>)}
        {data.map((m, i) => {
          const x = PAD.l + i * band + (band - bw) / 2, okH = (m.ok / max) * ih, fH = (m.failed / max) * ih, gap = m.ok && m.failed ? 2 : 0;
          return <g key={m.t} opacity={hover == null || hover === i ? 1 : 0.45}>
            <path d={m.failed ? `M${x},${y(0)}h${bw}v${-okH}h${-bw}Z` : bar(x, y(0) - okH, bw, okH)} fill={C.ok} />
            <path d={bar(x, y(0) - okH - gap - fH, bw, fH)} fill={C.failed} />
          </g>;
        })}
        {data.map((m, i) => i % 5 === 4 && <text key={m.t} x={PAD.l + i * band + band / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="#B3B2BC">{hm(m.t)}</text>)}
        {data.map((m, i) => <rect key={m.t} x={PAD.l + i * band} y={PAD.t} width={band} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} />)}
      </svg>
      {d && hover != null && <Tip x={PAD.l + hover * band + band / 2} w={W}><b>{hm(d.t)}</b><br />{d.ok} succeeded · {d.failed} failed<br />avg {fmtMs(d.avg)} · P95 {fmtMs(d.p95)}</Tip>}
    </div>
  );
}

function LatencyChart({ data }: { data: Minute[] }) {
  const [ref, W] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const max = scaleMax(Math.max(100, ...data.map(d => d.p95 ?? 0)));
  const iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b, band = iw / data.length;
  const x = (i: number) => PAD.l + i * band + band / 2, y = (v: number) => PAD.t + ih - (v / max) * ih;
  const line = (k: 'avg' | 'p95') => data.map((m, i) => (m[k] == null ? '' : `${i && data[i - 1][k] != null ? 'L' : 'M'}${x(i)},${y(m[k]!)}`)).join('');
  const lastI = data.map(m => m.avg != null).lastIndexOf(true);
  const d = hover == null ? null : data[hover];
  return (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      <svg width={W} height={H} role="img" aria-label={`Average and P95 response time per minute, last ${WINDOW} minutes.`}>
        {[0, max / 2, max].map(v => <g key={v}><line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} stroke="#26262B" /><text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" fontSize="12" fill="#B3B2BC">{fmtMs(v).replace(' ', '')}</text></g>)}
        {data.map((m, i) => i % 5 === 4 && <text key={m.t} x={x(i)} y={H - 8} textAnchor="middle" fontSize="12" fill="#B3B2BC">{hm(m.t)}</text>)}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={PAD.t + ih} stroke="#74747F" />}
        {(['p95', 'avg'] as const).map(k => <g key={k}>
          <path d={line(k)} fill="none" stroke={C[k]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {data.map((m, i) => m[k] != null && (i === lastI || i === hover || data[i - 1]?.[k] == null && data[i + 1]?.[k] == null) && <circle key={i} cx={x(i)} cy={y(m[k]!)} r="4" fill={C[k]} stroke="#111113" strokeWidth="2" />)}
        </g>)}
        {data.map((m, i) => <rect key={m.t} x={PAD.l + i * band} y={PAD.t} width={band} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} />)}
      </svg>
      {d && hover != null && <Tip x={x(hover)} w={W}><b>{hm(d.t)}</b><br />avg {fmtMs(d.avg)} · P95 {fmtMs(d.p95)}<br />{d.ok + d.failed} requests</Tip>}
    </div>
  );
}

function Tile({ label, value, sub, hot }: { label: string; value: string; sub: string; hot?: boolean }) {
  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-panel p-5">
      <h2 className="text-base font-semibold text-muted">{label}</h2>
      <p className="mt-1 text-5xl font-extrabold tabular-nums tracking-tight" style={hot ? { color: '#FF9C93' } : undefined}>{value}</p>
      <p className="mt-1 text-sm text-muted tabular-nums">{sub}</p>
    </div>
  );
}

export default function Status() {
  const [rows, setRows] = useState<Row[]>([]);
  const [app, setApp] = useState<App>('all');
  const [beats, setBeats] = useState(false);
  const [live, setLive] = useState<'connecting' | 'live' | 'offline'>('connecting');
  const [now, setNow] = useState(Date.now());
  const fresh = useRef(new Set<number>());

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!supabase) { setLive('offline'); return; }
    const sb = supabase;
    const load = () => sb.from('events').select('*').gte('at', new Date(Date.now() - WINDOW * 60_000).toISOString()).order('at', { ascending: false }).limit(KEEP)
      .then(({ data }) => data && setRows(data as Row[]));
    const ch = sb.channel('status-events')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'events' }, p => {
        const r = p.new as Row;
        fresh.current.add(r.id); setTimeout(() => fresh.current.delete(r.id), 1500);
        setRows(rs => (rs.some(x => x.id === r.id) ? rs : [r, ...rs].slice(0, KEEP)));
      })
      .subscribe(s => { if (s === 'SUBSCRIBED') { setLive('live'); load(); } else if (s !== 'CLOSED') setLive('offline'); });
    return () => { sb.removeChannel(ch); };
  }, []);

  const shown = useMemo(() => (app === 'all' ? rows : rows.filter(r => r.app === app)), [rows, app]);
  const s = useMemo(() => summarize(shown, now, WINDOW), [shown, now]);
  const all = useMemo(() => summarize(rows, now, WINDOW), [rows, now]);
  const feed = shown.filter(r => beats || r.action !== 'heartbeat').slice(0, 60);
  const newest = rows[0] ? Math.round((now - Date.parse(rows[0].at)) / 1000) : null;

  return (
    <div className="px-5 pt-14 pb-28 sm:px-8 sm:pt-20">
      <title>Live status: Novella</title>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h1 className="display">Live status</h1>
          <p className="mt-4 max-w-[60ch] text-lg text-muted">Every request the Novella site and the Novella browser make, as it happens. Worked out here from raw events; nothing is typed in or simulated.</p>
        </div>
        <div className="flex flex-col items-end gap-3">
          <p role="status" className="flex items-center gap-2 text-base font-semibold">
            <i className={`inline-block size-3 rounded-full ${live === 'live' ? 'bg-mint animate-pulse' : live === 'connecting' ? 'bg-sun' : 'bg-hot'}`} aria-hidden="true" />
            {live === 'live' ? 'Live' : live === 'connecting' ? 'Connecting…' : 'Not connected'}{newest != null && <span className="font-normal text-muted"> · last event {newest}s ago</span>}
          </p>
          <div role="group" aria-label="Which app" className="flex rounded-full border-2 border-line p-1">
            {(['all', 'site', 'novella'] as App[]).map(a => <button key={a} type="button" aria-pressed={app === a} onClick={() => setApp(a)} className={`min-h-10 rounded-full px-4 font-semibold ${app === a ? 'bg-ink text-night' : 'text-muted'}`}>{a === 'all' ? 'Both' : a === 'site' ? 'Site' : 'Novella'}</button>)}
          </div>
        </div>
      </div>

      <section aria-label="Right now" className="mt-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label="Requests per minute" value={String(s.rpm)} sub={`in the last 60 s · ${s.requests} in ${WINDOW} min`} />
        <Tile label="Failed requests" value={String(s.failed)} hot={s.failed > 0} sub={`${(s.errorRate * 100).toFixed(1)}% error rate of ${s.requests}`} />
        <Tile label="Response time" value={fmtMs(s.avg)} sub={`average · P95 ${fmtMs(s.p95)}`} />
        <Tile label="Active devices" value={String(app === 'all' ? s.active : s.activeByApp[app])} sub={`last 2 min · ${all.activeByApp.site} on the site · ${all.activeByApp.novella} in Novella`} />
      </section>

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <section className="rounded-[var(--radius-card)] border border-line bg-panel p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-xl font-bold">Requests per minute</h2><Legend items={[[C.ok, 'Succeeded'], [C.failed, 'Failed']]} /></div>
          <RequestsChart data={s.perMinute} />
        </section>
        <section className="rounded-[var(--radius-card)] border border-line bg-panel p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-xl font-bold">Response time</h2><Legend items={[[C.avg, 'Average'], [C.p95, 'P95']]} /></div>
          <LatencyChart data={s.perMinute} />
        </section>
      </div>

      <section className="mt-4 rounded-[var(--radius-card)] border border-line bg-panel p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold">Latest activity</h2>
          <label className="flex min-h-11 items-center gap-2 text-base text-muted"><input type="checkbox" checked={beats} onChange={e => setBeats(e.target.checked)} className="size-5" />Show heartbeats</label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left tabular-nums">
            <caption className="sr-only">The newest 60 events, newest first</caption>
            <thead className="text-sm text-muted"><tr>{['Time', 'App', 'Action', 'Where', 'Result', 'Took', 'Device'].map(h => <th key={h} scope="col" className="border-b border-line py-2 pr-4 font-semibold">{h}</th>)}</tr></thead>
            <tbody>
              {feed.map(r => (
                <tr key={r.id} className={`transition-colors duration-1000 ${fresh.current.has(r.id) ? 'bg-wash' : ''} ${r.action === 'heartbeat' ? 'text-dim' : ''}`}>
                  <td className="border-b border-line py-2 pr-4">{fmtTime(r.at)}</td>
                  <td className="border-b border-line py-2 pr-4">{r.app === 'site' ? 'Site' : 'Novella'}</td>
                  <td className="border-b border-line py-2 pr-4 font-semibold">{r.action}</td>
                  <td className="border-b border-line py-2 pr-4 break-all">{r.target ?? '–'}</td>
                  <td className="border-b border-line py-2 pr-4">{r.ok ? <span>✓ {r.status ?? 'ok'}</span> : <span style={{ color: '#FF9C93' }}>✕ {r.status || 'failed'}</span>}</td>
                  <td className="border-b border-line py-2 pr-4">{fmtMs(r.ms)}</td>
                  <td className="border-b border-line py-2 pr-4 font-mono text-sm text-muted">{r.device.slice(0, 8)}</td>
                </tr>
              ))}
              {!feed.length && <tr><td colSpan={7} className="py-6 text-muted">{live === 'offline' ? 'Not connected to the event store.' : 'Nothing yet in the last 30 minutes. Open a page or ask Nova something.'}</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

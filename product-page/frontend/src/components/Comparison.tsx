import { type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { CHECKED, type Rival, rivals, rows } from '../data/comparison';
import { detectBrowser, orderBrowsers } from '../lib/detectBrowser';

const yours = detectBrowser(navigator);
const order = orderBrowsers(rivals, yours);

// The pinned stage needs room. Small or short windows, and reduced motion, get a plain list instead.
const query = matchMedia('(min-width: 900px) and (min-height: 600px) and (prefers-reduced-motion: no-preference)');
const usePinned = () => useSyncExternalStore(cb => { query.addEventListener('change', cb); return () => query.removeEventListener('change', cb); }, () => query.matches);

const cardCls = 'rounded-card border-2 bg-panel p-6';

function NovellaCard() {
  return (
    <div className={`${cardCls} border-accent`}>
      <h3 className="flex items-center gap-2 text-2xl"><span className="orb" aria-hidden="true" />Novella</h3>
      <p className="text-sm text-muted">Built around a voice assistant</p>
      <dl className="mt-3">{rows.map(r => <Row key={r.id} label={r.label}><span className={r.behind ? '' : 'font-bold'}>{r.novella}</span></Row>)}</dl>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="cmp-row border-t border-line py-2 lg:min-h-[4.1rem]"><dt className="text-sm text-muted">{label}</dt><dd className="leading-snug">{children}</dd></div>;
}

function RivalCard({ rival }: { rival: Rival }) {
  return (
    <div className={`${cardCls} border-line`}>
      <h3 className="text-2xl">{rival.name}</h3>
      <p className="text-sm text-muted">{rival.id === yours ? `You’re using ${rival.name}` : 'Another browser you might use'}</p>
      <dl className="mt-3">
        {rows.map(r => {
          const c = rival.cells[r.id];
          return <Row key={r.id} label={r.label}>{c
            ? <a href={c.source} target="_blank" rel="noreferrer" className="decoration-line underline underline-offset-4 hover:decoration-ink">{c.text}<span className="sr-only"> (source for {rival.name}, opens in a new tab)</span></a>
            : <span className="text-muted">Not compared</span>}</Row>;
        })}
      </dl>
    </div>
  );
}

function Pinned() {
  const track = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);

  useEffect(() => {
    const update = () => {
      const box = track.current!.getBoundingClientRect();
      const done = -box.top / (box.height - innerHeight);
      setI(Math.min(order.length - 1, Math.max(0, Math.floor(done * order.length))));
    };
    update();
    addEventListener('scroll', update, { passive: true });
    addEventListener('resize', update);
    return () => { removeEventListener('scroll', update); removeEventListener('resize', update); };
  }, []);

  // Buttons move the page to that browser's stretch of scroll, so scroll and buttons never disagree.
  const go = (n: number) => {
    const box = track.current!.getBoundingClientRect();
    scrollTo({ top: scrollY + box.top + (box.height - innerHeight) * ((n + 0.5) / order.length) });
  };

  return (
    <div ref={track} style={{ height: `calc(100vh + ${order.length * 55}vh)` }}>
      <div className="sticky top-[4.2rem] pt-3" data-stage>
        <div className="wrap">
          <div className="mb-3 flex gap-2" role="group" aria-label="Compare Novella with">
            {order.map((b, n) => (
              <button key={b.id} type="button" aria-pressed={n === i} onClick={() => go(n)}
                className="min-h-11 rounded-full px-4 aria-pressed:bg-ink aria-pressed:font-bold aria-pressed:text-white">{b.name}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-5">
            <NovellaCard />
            <div key={order[i].id} className="swap" data-rival={order[i].id}><RivalCard rival={order[i]} /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Comparison() {
  const pinned = usePinned();
  const mine = order[0].id === yours ? order[0].name : null;
  return (
    <section id="compare" className="border-t border-line bg-wall pt-16 pb-12">
      <div className="wrap">
        <h2 className="text-4xl">{mine ? `You’re using ${mine}. Here’s how Novella differs.` : 'How Novella differs from your browser'}</h2>
        <p className="mt-3 max-w-[62ch] text-muted">Your browser is recognised on this page and nothing is sent anywhere. Other browsers’ details come from their makers’ own pages, checked {CHECKED}; select one to see its source.</p>
      </div>
      {pinned ? <Pinned /> : (
        <div className="wrap mt-6 grid gap-5 md:grid-cols-2">
          <NovellaCard />{order.map(b => <div key={b.id} data-rival={b.id}><RivalCard rival={b} /></div>)}
        </div>
      )}
    </section>
  );
}

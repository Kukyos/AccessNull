import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type Rival, rivals, rows } from '../../data/comparison';
import { type BrowserId, orderBrowsers } from '../../lib/detectBrowser';
import { pageY, scrollToY, useWideStage } from '../../lib/motion';

const card = 'rounded-card border-2 bg-panel p-6';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div className="cmp-row border-t border-line py-2 lg:min-h-[4.6rem]"><dt className="text-sm text-muted">{label}</dt><dd className="leading-snug">{children}</dd></div>;
}

function NovellaCard() {
  return (
    <div className="flat hue-mint rounded-card border-2 border-mint p-6 [&_.border-line]:border-mint-deep/30 [&_.text-muted]:text-mint-deep">
      <h3 className="flex items-center gap-2 text-2xl"><span className="orb" aria-hidden="true" />Novella</h3>
      <p className="text-sm text-muted">Early alpha, with rough edges</p>
      <dl className="mt-3">{rows.map(r => <Row key={r.id} label={r.label}><span className={r.behind ? '' : 'font-bold'}>{r.novella}</span></Row>)}</dl>
    </div>
  );
}

function RivalCard({ rival, yours }: { rival: Rival; yours: BrowserId | null }) {
  return (
    <div className={`${card} h-full border-line`}>
      <h3 className="text-2xl">{rival.name}</h3>
      <p className="text-sm text-muted">{rival.id === yours ? `You’re using ${rival.name}` : 'Another browser you might use'}</p>
      <dl className="mt-3">
        {rows.map(r => {
          const c = rival.cells[r.id];
          return <Row key={r.id} label={r.label}>{c
            ? <a href={c.source} target="_blank" rel="noreferrer" className="underline decoration-dim underline-offset-4 hover:decoration-mint">{c.text}<span className="sr-only"> (source for {rival.name}, opens in a new tab)</span></a>
            : <span className="text-muted">Not compared</span>}</Row>;
        })}
      </dl>
    </div>
  );
}

export function SideBySide({ yours }: { yours: BrowserId | null }) {
  const stage = useWideStage();
  const order = orderBrowsers(rivals, yours);
  const track = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!stage) return;
    const update = () => {
      const box = track.current!.getBoundingClientRect();
      const n = Math.min(order.length - 1, Math.max(0, Math.floor((-box.top / (box.height - innerHeight)) * order.length)));
      setI(n);
    };
    update();
    addEventListener('scroll', update, { passive: true });
    addEventListener('resize', update);
    return () => { removeEventListener('scroll', update); removeEventListener('resize', update); };
  }, [stage, order.length]);
  // Buttons move the page to that browser's stretch of scroll, so scroll and buttons never disagree.
  const go = (n: number) => { const el = track.current!; if (stage) scrollToY(pageY(el) + (el.offsetHeight - innerHeight) * ((n + 0.5) / order.length)); else setI(n); };

  return (
    <div ref={track} style={stage ? { height: `calc(100vh + ${order.length * 45}vh)` } : undefined}>
      <div className={stage ? 'sticky top-0 flex min-h-svh flex-col justify-center pt-4' : 'pb-24'} data-stage>
        <div className="wrap">
          <div className="mb-3 flex flex-wrap gap-2 max-md:sticky max-md:top-0 max-md:z-10 max-md:-mx-5 max-md:bg-night max-md:px-5 max-md:py-2 max-md:gap-0" role="group" aria-label="Compare Novella with">
            {order.map((b, n) => (
              <button key={b.id} type="button" aria-pressed={n === i} onClick={() => go(n)}
                className="min-h-11 rounded-full border-2 border-transparent px-3 md:px-4 transition-colors duration-300 hover:border-mint aria-pressed:bg-mint aria-pressed:font-bold aria-pressed:text-mint-deep">{b.name}</button>
            ))}
          </div>
          <dl className="md:hidden" data-paired>
            {rows.map(r => {
              const c = order[i].cells[r.id];
              return (
                <div key={r.id} className="border-t border-line py-4">
                  <dt className="font-bold">{r.label}</dt>
                  <dd className="mt-2 grid grid-cols-2 gap-3 leading-snug">
                    <span className="flat hue-mint rounded-xl p-3"><b className="block text-sm">Novella</b>{r.novella}</span>
                    <span className="rounded-xl bg-panel p-3"><b className="block text-sm">{order[i].name}</b>{c
                      ? <a href={c.source} target="_blank" rel="noreferrer" className="underline decoration-dim underline-offset-4">{c.text}<span className="sr-only"> (source, opens in a new tab)</span></a>
                      : <span className="text-muted">Not compared</span>}</span>
                  </dd>
                </div>
              );
            })}
          </dl>
          <div className="grid gap-5 max-md:hidden md:grid-cols-2">
            <NovellaCard />
            <div key={order[i].id} className="swap" data-rival={order[i].id}><RivalCard rival={order[i]} yours={yours} /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

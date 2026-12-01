import { useRef, useState } from 'react';
import { type Figure, type Measure, measures, nameOf } from '../../data/comparison';
import type { BrowserId } from '../../lib/detectBrowser';
import { pageY, scrollToY, ScrollTrigger, useScene, useWideStage } from '../../lib/motion';

function Name({ f, yours }: { f: Figure; yours: BrowserId | null }) {
  const inner = <span>{nameOf(f.id)}{f.id === yours && <span className="font-normal text-muted">{' (yours)'}</span>}</span>;
  return f.source && f.id !== 'novella'
    ? <a href={f.source} target="_blank" rel="noreferrer" className="inline-flex min-h-6 items-center underline decoration-dim underline-offset-4 hover:decoration-sun">{inner}<span className="sr-only"> (source, opens in a new tab)</span></a>
    : <span className="font-bold">{inner}</span>;
}
const tone = (f: Figure, yours: BrowserId | null) => (f.id === 'novella' ? 'bg-sun' : f.id === yours ? 'bg-ink' : 'bg-dim');

export function Chart({ m, yours }: { m: Measure; yours: BrowserId | null }) {
  const top = m.max ?? Math.max(...m.figures.map(f => f.value ?? 0));
  if (m.kind === 'prices') return (
    <ul>
      {m.figures.map((f, n) => (
        <li key={f.id} className="say grid grid-cols-[5.5rem_1fr] items-baseline gap-x-4 border-t border-line py-3 last:border-b sm:grid-cols-[8rem_auto_1fr]" style={{ animationDelay: `${n * 0.08}s` }}>
          <Name f={f} yours={yours} />
          <span className={`text-[clamp(2rem,4.2vw,3.6rem)] leading-none font-extrabold tracking-[-.04em] ${f.id === 'novella' ? 'text-sun' : ''}`}>{f.text}</span>
          <span className="text-muted max-sm:col-span-2 sm:text-right">{f.note}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <ul className="grid gap-2.5">
      {m.figures.map((f, n) => (
        <li key={f.id} className="grid grid-cols-[6.5rem_1fr] items-center gap-x-4 max-[389px]:grid-cols-1 sm:grid-cols-[8.5rem_1fr]">
          <Name f={f} yours={yours} />
          <span className="flex min-h-9 items-center gap-3">
            {m.kind === 'dots'
              ? <span aria-hidden="true" className="flex gap-2">{[...Array(top)].map((_, d) => <span key={d} className={`pip size-6 rounded-full sm:size-7 ${d < f.value! ? tone(f, yours) : 'border-2 border-dim'}`} style={{ '--n': n + d } as React.CSSProperties} />)}</span>
              : f.value != null && <span aria-hidden="true" className={`bar h-6 rounded-r-[4px] ${tone(f, yours)}`} style={{ width: `calc((100% - 5.5rem) * ${f.value / top})`, minWidth: 3, '--n': n } as React.CSSProperties} />}
            <span className={`whitespace-nowrap tabular-nums ${f.id === 'novella' ? 'font-extrabold' : ''}`}>{f.text}{m.kind === 'dots' && <span className="sr-only"> of {top}</span>}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

const Panel = ({ m, yours, big }: { m: Measure; yours: BrowserId | null; big?: boolean }) => (
  <div className="measure grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-6 lg:grid-cols-[.8fr_1fr] lg:items-center">
    <div>
      <h3 className="text-xl">{m.title}</h3>
      <p className={`mt-2 leading-[1] font-extrabold tracking-[-.04em] text-balance ${big ? 'text-[clamp(2.4rem,4.6vw,4.4rem)]' : 'text-4xl'}`}>{m.verdict}</p>
      <p className="mt-4 max-w-[36ch] text-lg leading-snug">{m.lead}</p>
      <p className="mt-4 max-w-[56ch] text-sm text-muted">{m.how}</p>
    </div>
    <Chart m={m} yours={yours} />
  </div>
);

/** The measured comparison, one figure at a time. The ones we lose are here too. */
export function Numbers({ yours }: { yours: BrowserId | null }) {
  const stage = useWideStage();
  const track = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  useScene(track, stage, el => {
    ScrollTrigger.create({ trigger: el, start: 'top top', end: 'bottom bottom', onUpdate: t => setI(Math.min(measures.length - 1, Math.floor(t.progress * measures.length))) });
  });
  if (!stage) return <div ref={track} className="wrap grid gap-20 pt-12 pb-24">{measures.map(m => <Panel key={m.id} m={m} yours={yours} />)}</div>;
  const go = (n: number) => { const el = track.current!; scrollToY(pageY(el) + (el.offsetHeight - innerHeight) * ((n + 0.5) / measures.length)); };
  return (
    <div ref={track} style={{ height: `${100 + measures.length * 75}vh` }}>
      <div className="sticky top-0 flex h-svh flex-col justify-center">
        <div className="wrap">
          <div role="group" aria-label="Figures" className="mb-10 flex flex-wrap gap-2">
            {measures.map((m, n) => <button key={m.id} type="button" aria-pressed={n === i} onClick={() => go(n)} className="min-h-11 rounded-full border-2 border-line px-4 transition-colors duration-300 hover:border-sun aria-pressed:border-sun aria-pressed:bg-sun aria-pressed:font-bold aria-pressed:text-sun-deep">{m.title}</button>)}
          </div>
          <div className="min-h-[24rem]"><Panel key={measures[i].id} m={measures[i]} yours={yours} big /></div>
        </div>
      </div>
    </div>
  );
}

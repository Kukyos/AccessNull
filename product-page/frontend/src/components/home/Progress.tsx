import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { gsap, pageY, ScrollTrigger, scrollToY, useMotion, useWideStage } from '../../lib/motion';

/** Where you are: a rail of sections on the right and a pill below. */
export function Progress({ count }: { count: number }) {
  const on = useMotion(), stage = useWideStage();
  const [secs, setSecs] = useState<{ id: string; name: string }[]>([]);
  const [i, setI] = useState(0);
  const [tail, setTail] = useState(false);
  const fill = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const els = [...document.querySelectorAll<HTMLElement>('[data-sec]')];
    setSecs(els.map(e => ({ id: e.id, name: e.dataset.sec! })));
    const ctx = gsap.context(() => {
      els.forEach((el, n) => ScrollTrigger.create({ trigger: el, start: 'top 55%', end: 'bottom 55%', onToggle: t => { if (!t.isActive) return; setI(n); } }));
      ScrollTrigger.create({ start: 0, end: 'max', onUpdate: t => { if (fill.current) fill.current.style.transform = `scaleY(${t.progress})`; } });
    });
    const end = new IntersectionObserver(([e]) => setTail(e.isIntersecting), { rootMargin: '0px 0px -5% 0px' });
    end.observe(document.querySelector('footer')!);
    return () => { ctx.revert(); end.disconnect(); };
  }, [on, count]);

  const hidden = i === 0 || tail;
  return (
    <>
      <nav aria-label="Sections of this page" className={`fixed top-1/2 right-4 z-30 -translate-y-1/2 rounded-full border border-line bg-bar/70 px-1 py-3 backdrop-blur-md transition-opacity duration-500 max-[1399px]:hidden ${hidden ? 'invisible opacity-0' : ''}`}>
        <span aria-hidden="true" className="absolute inset-y-6 left-1/2 w-0.5 -translate-x-1/2 rounded bg-line"><span ref={fill} className="block h-full origin-top rounded bg-ink" style={{ transform: 'scaleY(0)' }} /></span>
        <ul className="relative">
          {secs.map((s, n) => (
            <li key={s.id}><button type="button" aria-current={n === i ? 'true' : undefined} onClick={() => scrollToY(pageY(document.getElementById(s.id)!))} className="group relative grid size-8 place-items-center rounded-full">
              <span aria-hidden="true" className={`block rounded-full transition-all duration-300 ${n === i ? 'size-4' : 'size-2.5 bg-ink group-hover:size-3.5'}`} style={n === i ? { background: 'var(--wheel)' } : undefined} />
              <span className="pointer-events-none absolute right-full mr-3 rounded-full bg-ink px-3 py-1 text-sm whitespace-nowrap text-night opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">{s.name}</span>
            </button></li>
          ))}
        </ul>
      </nav>
      {stage && <div className={`fixed bottom-4 left-1/2 z-30 -translate-x-1/2 transition-[translate,opacity] duration-500 max-[1399px]:hidden [@media(max-height:819px)]:hidden ${hidden ? 'invisible translate-y-[200%] opacity-0' : ''}`}>
        <Link to="/download" className="flex min-h-11 items-center gap-3 rounded-full border border-line bg-bar/80 backdrop-blur-md pr-1.5 pl-4 text-base shadow-[0_8px_30px_rgb(22_21_27/.14)]">
          <span aria-hidden="true" className="text-muted tabular-nums">{secs[i]?.name}</span>
          <span className="rounded-full bg-sun px-4 py-1 font-bold text-sun-deep transition-colors hover:bg-ink">Download</span>
        </Link>
      </div>}
    </>
  );
}

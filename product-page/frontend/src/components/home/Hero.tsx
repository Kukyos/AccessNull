import { type CSSProperties, type ReactNode, useRef } from 'react';
import { Link } from 'react-router';
import { detectSystem, systemNames } from '../../lib/detectSystem';
import { useAuth } from '../../lib/auth';
import { gsap, useMotion, useScene } from '../../lib/motion';
import { Goo } from '../Goo';
import { Nova } from '../Nova';

const Bars = () => <span className="bars text-rose">{[...Array(9)].map((_, i) => <i key={i} />)}</span>;
const Sq = ({ c, w = '2.4rem', h = '1.8rem' }: { c: string; w?: string; h?: string }) => <span className="block rounded-md" style={{ background: c, width: w, height: h }} />;

/** Pieces of the browser, scattered. d is depth: nearer pieces (bigger d) move more as you scroll or point. */
const tiles: { x: string; y: string; d: number; small?: boolean; el: ReactNode }[] = [
  { x: '5%', y: '13%', d: 0.6, small: true, el: <span className="chip"><Bars /> Listening</span> },
  { x: '28%', y: '16%', d: 0.25, el: <Sq c="var(--color-sky)" /> },
  { x: '41%', y: '12%', d: 0.5, el: <span className="chip">Timer, 5 minutes</span> },
  { x: '62%', y: '16%', d: 0.8, small: true, el: <span className="chip flat hue-violet border-transparent!" lang="hi">नमस्ते</span> },
  { x: '93%', y: '37%', d: 0.3, el: <Sq c="var(--color-amber)" w="1.6rem" h="2.2rem" /> },
  { x: '1.5%', y: '45%', d: 0.35, el: <Sq c="var(--color-sun)" w="2rem" h="1.5rem" /> },
  { x: '78%', y: '71%', d: 1.1, el: <span className="flat hue-sun block w-64 rotate-3 rounded-2xl p-4"><b className="block leading-snug">Should I place the order?</b><span className="mt-3 flex gap-2 text-sm font-bold"><i className="rounded-full bg-sun-deep px-4 py-1 text-sun not-italic">Yes</i><i className="rounded-full border-2 border-sun-deep px-4 py-0.5 not-italic">No</i></span></span> },
  { x: '52%', y: '74%', d: 0.7, el: <span className="chip flat hue-mint border-transparent!" lang="ta">வணக்கம்</span> },
  { x: '70%', y: '74%', d: 0.2, el: <Sq c="var(--color-violet)" /> },
  { x: '30%', y: '73%', d: 0.95, el: <span className="chip"><span className="size-3 rounded-full bg-sky" />Checking your mail</span> },
  { x: '95%', y: '84%', d: 0.45, el: <Sq c="var(--color-rose)" w="1.5rem" h="1.5rem" /> },
];

const system = detectSystem(navigator);
const label = system ? `Download for ${systemNames[system]}` : 'Download Novella';

export function Hero() {
  const { session } = useAuth();
  const on = useMotion();
  const ref = useRef<HTMLElement>(null);

  useScene(ref, on, el => {
    const q = gsap.utils.selector(el);
    gsap.timeline({ delay: 0.15 })
      .from(q('[data-tile] > *'), { scale: 0, rotation: () => gsap.utils.random(-25, 25), duration: 0.8, stagger: { each: 0.06, from: 'random' }, ease: 'back.out(1.8)' }, 1.7)
      .from(q('[data-foot] > *'), { y: 30, opacity: 0, duration: 0.8, stagger: 0.1, ease: 'power3.out' }, 1.5);
    for (const t of q('[data-tile]')) {
      const d = Number((t as HTMLElement).dataset.d);
      gsap.to(t, { yPercent: 0, y: () => -innerHeight * d * 1.1, ease: 'none', scrollTrigger: { trigger: el, start: 'top top', end: 'bottom top', scrub: 0.3, invalidateOnRefresh: true } });
    }
    if (!matchMedia('(pointer: fine)').matches) return;
    const movers = q('[data-tile]').map(t => ({ d: Number((t as HTMLElement).dataset.d), x: gsap.quickTo(t.firstElementChild, 'x', { duration: 1, ease: 'power3' }), y: gsap.quickTo(t.firstElementChild, 'y', { duration: 1, ease: 'power3' }) }));
    el.addEventListener('pointermove', e => { const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5; for (const m of movers) { m.x(x * m.d * -60); m.y(y * m.d * -40); } });
  });

  return (
    <section ref={ref} id="top" data-sec="Start" className="relative -mt-[4.6rem] flex min-h-svh flex-col overflow-clip pt-[4.6rem]">
      <div className="pointer-events-none absolute inset-0 z-10" aria-hidden="true">
        {tiles.map((t, i) => <div key={i} data-tile data-d={t.d} className={`tile [@media(max-height:619px)]:hidden ${parseInt(t.y) > 70 ? 'max-lg:hidden [@media(max-height:779px)]:hidden' : ''} ${t.small ? 'max-sm:scale-75' : 'max-md:hidden'}`} style={{ '--x': t.x, '--y': t.y } as CSSProperties}><div>{t.el}</div></div>)}
      </div>
      <div className="m-auto flex w-fit flex-col pt-24 pb-6 text-[min(14.6vw,27svh)]">
        <div className="relative">
          <Nova delay={2300} className="absolute right-[.02em] bottom-[calc(100%-.29em)] z-0 w-[1.3em] max-sm:w-[2em]" />
          <Goo as="h1" text={'The browser\nyou talk to.'} delay={0.55} className="relative text-[1em] leading-[.86]! font-extrabold tracking-[-.06em]! [text-wrap:nowrap]!" />
        </div>
      </div>
      <div data-foot className="wrap relative z-20 flex flex-wrap items-end justify-between gap-x-12 gap-y-6 pb-8">
        <p className="max-w-[44ch] text-lg leading-snug sm:text-xl">Novella is a browser built around Nova, a voice assistant for people who can’t easily see the screen or use a mouse. Say what you want done. She does it on the real website.</p>
        <div>
          <div className="flex flex-wrap gap-3">
            <Link to="/download" className="btn btn-primary">{label}</Link>
            <Link to={session ? '/account' : '/signup'} className="btn bg-night">{session ? 'Your account' : 'Create account'}</Link>
          </div>
          <p className="mt-3 text-muted">Free early alpha for Windows, Linux and macOS.</p>
        </div>
      </div>
    </section>
  );
}

import { type ReactNode, useRef } from 'react';
import { webFacts } from '../../data/comparison';
import { gsap, useScene, useStage } from '../../lib/motion';

const { failures, errors, people } = webFacts;

function Caption({ figure, text, source, by, className = '' }: { figure: string; text: string; source: string; by: string; className?: string }) {
  return (
    <div className={`relative z-10 max-w-[30rem] ${className}`}>
      <p className="text-[clamp(1.35rem,2.5vw,2.1rem)] leading-[1.15] font-bold tracking-tight text-balance"><span className="sr-only">{figure} </span>{text}</p>
      <a className="source mt-3 min-h-11" href={source} target="_blank" rel="noreferrer">Source: {by}<span className="sr-only"> (opens in a new tab)</span></a>
    </div>
  );
}
const Big = ({ children, ...p }: { children: ReactNode; [k: string]: unknown }) => <span aria-hidden="true" className="text-[clamp(3.2rem,min(11vw,15svh),9.5rem)] leading-none font-extrabold tracking-[-.06em] tabular-nums" {...p}>{children}</span>;

// the average page: 56 errors, in rows of eight, over a page's outline
function ErrorPage() {
  return (
    <svg viewBox="0 0 560 470" aria-hidden="true" className="h-full w-full overflow-visible">
      <g fill="none" stroke="currentColor" strokeWidth="3" opacity=".32">
        <rect x="1.5" y="1.5" width="557" height="467" rx="22" /><path d="M2 58h556" /><path d="M24 30h150M410 30h126" /><rect x="24" y="84" width="512" height="110" rx="12" />
        <rect x="24" y="214" width="160" height="150" rx="12" /><rect x="200" y="214" width="160" height="150" rx="12" /><rect x="376" y="214" width="160" height="150" rx="12" /><path d="M24 396h512M24 424h380" />
      </g>
      {[...Array(errors.value)].map((_, i) => <circle key={i} data-err cx={49 + (i % 8) * 66} cy={36 + Math.floor(i / 8) * 67} r="15" fill="currentColor" />)}
    </svg>
  );
}

function OneInSix() {
  return (
    <svg viewBox="-310 -310 620 620" aria-hidden="true" className="h-full w-full overflow-visible">
      {[...Array(6)].map((_, i) => {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2, x = Math.cos(a) * 236, y = Math.sin(a) * 236;
        return (
          <g key={i}>
            <line data-spoke x1="0" y1="0" x2={x} y2={y} stroke="currentColor" strokeWidth={i ? 2.5 : 8} pathLength="1" strokeDasharray="1" />
            <g data-person transform={`translate(${x} ${y})`}><g>
              <circle r="64" fill={i ? 'var(--fact)' : 'currentColor'} stroke="currentColor" strokeWidth="4" />
              <g fill={i ? 'currentColor' : 'var(--fact)'}><circle cy="-16" r="15" /><path d="M-28 34c0-20 12-30 28-30s28 10 28 30Z" /></g>
            </g></g>
          </g>
        );
      })}
    </svg>
  );
}

const pane = 'flex flex-col items-center gap-6 px-5 py-16 sm:px-10';
const staged = 'absolute inset-0 h-full justify-end pt-24 pb-[calc(2.5rem+100lvh-100svh)]';

/** Three figures. Staged: a small window opens to fill the screen, then each figure slides over the last. */
export function Figures() {
  const stage = useStage();
  const ref = useRef<HTMLElement>(null);

  useScene(ref, stage, el => {
    const q = gsap.utils.selector(el), n = { v: 0 }, label = q('[data-count]')[0], ring = q('[data-ring]')[0];
    const show = () => { label.textContent = `${n.v.toFixed(1)}%`; ring.style.setProperty('--p', `${n.v}%`); };
    show();
    const t = gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: el, start: 'top top', end: 'bottom bottom', scrub: 0.4 } });
    t.fromTo(q('[data-screen]'), { clipPath: 'inset(28% 33% 28% 33% round 28px)' }, { clipPath: 'inset(0% 0% 0% 0% round 0px)', duration: 1, ease: 'power1.inOut' })
      .fromTo(q('[data-dial]'), { scale: 0.36, x: () => (innerWidth >= 1024 ? -innerWidth * 0.11 : 0) }, { scale: 1, x: 0, duration: 1, ease: 'power1.inOut' }, 0)
      .fromTo(n, { v: 0 }, { v: failures.value, duration: 1.3, onUpdate: show, ease: 'power1.out' }, 0.7)
      .from(q('[data-pane="1"] [data-cap]'), { y: 60, opacity: 0, duration: 0.5 }, 0.9)
      .fromTo(q('[data-pane="2"]'), { yPercent: 100 }, { yPercent: 0, duration: 1, ease: 'power1.inOut' }, 2.6)
      .to(q('[data-pane="1"]'), { yPercent: -18, duration: 1, ease: 'power1.inOut' }, 2.6)
      .from(q('[data-err]'), { scale: 0, transformOrigin: '50% 50%', duration: 0.25, stagger: { each: 0.02, from: 'random' }, ease: 'back.out(2)' }, 3.2)
      .from(q('[data-big2]'), { scale: 0.6, opacity: 0, duration: 0.7 }, 3.3)
      .fromTo(q('[data-pane="3"]'), { yPercent: 100 }, { yPercent: 0, duration: 1, ease: 'power1.inOut' }, 5.2)
      .to(q('[data-pane="2"]'), { yPercent: -18, duration: 1, ease: 'power1.inOut' }, 5.2)
      .from(q('[data-person] > g'), { scale: 0, transformOrigin: '0 0', duration: 0.5, stagger: 0.1, ease: 'back.out(1.7)' }, 5.9)
      .fromTo(q('[data-spoke]'), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.6, stagger: 0.1 }, 6)
      .to({}, { duration: 0.8 });
  });

  return (
    <section ref={ref} id="figures" data-sec="The problem" className={stage ? 'h-[560vh]' : ''}>
      <h2 className="sr-only">Why the web is hard to use, in three figures</h2>
      <div data-screen className={`overflow-hidden ${stage ? 'sticky top-0 h-lvh' : ''}`}>
        <div data-pane="1" className={`${pane} ${stage ? staged : 'relative'} flat hue-sky sm:items-start`}>
          <div className={`grid place-items-center ${stage ? 'absolute inset-0 pb-[14svh] lg:pb-0 lg:pl-[22vw]' : 'self-center'}`}>
            <div data-dial className="relative grid size-[min(84vw,68svh)] place-items-center">
              <span aria-hidden="true" data-ring className="absolute inset-0 rounded-full" style={{ '--p': `${failures.value}%`, background: 'var(--deep)', mask: 'conic-gradient(#000 var(--p), rgb(0 0 0 / .16) calc(var(--p) + .1%)), radial-gradient(circle, transparent 57%, #000 57.4%)', maskComposite: 'intersect' } as React.CSSProperties} />
              <Big data-count>{failures.figure}</Big>
            </div>
          </div>
          <div data-cap><Caption {...failures} /></div>
        </div>
        <div data-pane="2" className={`${pane} ${stage ? staged : 'relative'} flat hue-sun sm:items-start`}>
          <div className={`grid place-items-center ${stage ? 'absolute inset-0 pb-[16svh] lg:pb-0 lg:pl-[24vw]' : 'self-center'}`}>
            <div className="relative h-[min(58svh,64vw)] w-[min(70svh,78vw)]"><ErrorPage />
              <span data-big2 className="absolute inset-0 grid place-items-center"><span className="rounded-full bg-sun-deep px-8 pb-3 text-sun ring-[14px] ring-sun"><Big>{errors.figure}</Big></span></span>
            </div>
          </div>
          <Caption {...errors} />
        </div>
        <div data-pane="3" className={`${pane} ${stage ? staged : 'relative'} flat hue-violet sm:items-start`} style={{ '--fact': 'var(--color-violet)' } as React.CSSProperties}>
          <div className={`grid place-items-center ${stage ? 'absolute inset-0 pb-[14svh] lg:pb-0 lg:pl-[22vw]' : 'self-center'}`}>
            <div className="relative grid size-[min(88vw,72svh)] place-items-center"><OneInSix />
              <span className="absolute rounded-full bg-violet-deep px-6 pb-2 text-violet [&>span]:text-[clamp(2.2rem,min(6.5vw,10svh),5.6rem)]"><Big>{people.figure}</Big></span>
            </div>
          </div>
          <Caption {...people} />
        </div>
      </div>
    </section>
  );
}

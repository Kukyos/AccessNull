import { useRef } from 'react';
import { Link } from 'react-router';
import { gsap, useMotion, useScene } from '../../lib/motion';
import { Nova } from '../Nova';
import { Marker, Words } from '../Words';

export function Pricing() {
  const on = useMotion();
  const ref = useRef<HTMLElement>(null);
  useScene(ref, on, el => {
    gsap.fromTo(el.querySelector('[data-sheet]'), { clipPath: 'inset(12% 7% 0% 7% round 40px 40px 0 0)' }, { clipPath: 'inset(0% 0% 0% 0% round 0px)', ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'top 10%', scrub: 0.3 } });
  });
  return (
    <section ref={ref} id="pricing" data-sec="Pricing">
      <div data-sheet className="flat hue-sun pt-32">
        <div className="wrap relative grid gap-x-12 gap-y-40 pb-28 lg:grid-cols-[1.2fr_1fr] lg:items-end">
          <div>
            <Marker n="06" className="[&_.orb]:bg-none [&_.orb]:bg-sun-deep">Pricing</Marker>
            <Words as="h2" text={'Free during\nthe alpha.'} className="display mt-4 text-[clamp(3rem,9vw,8.5rem)]!" />
          </div>
          <div className="relative">
            <Nova delay={300} className="absolute bottom-full left-4 w-64 max-sm:w-48" />
            <div className="relative rounded-card bg-sun-deep p-7 text-sun">
              <p className="text-lg leading-snug">Novella costs nothing while we build it. We haven’t decided on paid plans yet, and we’ll say so here before anything changes.</p>
              <p className="mt-4 flex flex-wrap gap-x-5 font-bold">{[['windows', 'Windows'], ['linux', 'Linux'], ['macos', 'macOS']].map(([h, t]) => <Link key={h} to={`/download#${h}`} className="inline-flex min-h-11 items-center underline underline-offset-4">{t}</Link>)}</p>
              <div className="mt-4 flex flex-wrap gap-3"><Link to="/download" className="btn border-sun bg-sun text-sun-deep [--fill:#fff]">Download Novella</Link><Link to="/contact" className="btn border-sun!">Ask us something</Link></div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

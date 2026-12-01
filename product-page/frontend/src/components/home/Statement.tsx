import { useRef } from 'react';
import { gsap, useMotion, useScene } from '../../lib/motion';
import { Marker, Words } from '../Words';

export function Statement() {
  const on = useMotion();
  const ref = useRef<HTMLElement>(null);
  useScene(ref, on, el => {
    gsap.fromTo(el.querySelector('[data-thread]'), { scaleY: 0 }, { scaleY: 1, transformOrigin: '50% 0', ease: 'none', scrollTrigger: { trigger: el, start: 'top 85%', end: 'top 25%', scrub: true } });
  });
  return (
    <section ref={ref} id="why" data-sec="Why" className="pb-[22vh]">
      <span data-thread aria-hidden="true" className="mx-auto mb-12 block h-40 w-1 rounded-full" style={{ background: 'linear-gradient(#FFCF33, #FF9A3C, #FF8296, #BFA0F5, #8BA6FF)' }} />
      <div className="wrap text-center">
        <Marker n="01" className="justify-center">Why</Marker>
        <Words text="The web expects you to see it, aim at it and click it. Novella lets you say what you want instead, and stops to ask before anything you can’t undo." mode="scrub"
          className="mx-auto mt-6 max-w-[24ch] text-[clamp(1.9rem,4.6vw,4rem)] leading-[1.12] font-bold tracking-[-.03em] text-balance" />
      </div>
    </section>
  );
}

import { type ReactNode, useRef } from 'react';
import { gsap, useMotion, useScene } from '../lib/motion';
import { Goo, type Hue } from './Goo';

/** A reading page: a big title, then one readable column. Headings lift in; the text itself stays still. */
export function Doc({ title, heading, lead, hue = 'sky', children }: { title: string; heading?: string; hue?: Hue; lead?: ReactNode; children: ReactNode }) {
  const on = useMotion();
  const ref = useRef<HTMLDivElement>(null);
  useScene(ref, on, el => {
    gsap.from(el.querySelector('[data-rule]'), { scaleX: 0, transformOrigin: '0 50%', duration: 1.1, ease: 'power3.inOut', delay: 0.2 });
    gsap.from(el.querySelectorAll('[data-lead], .doc'), { opacity: 0, y: 24, duration: 0.8, stagger: 0.12, delay: 0.35, ease: 'power3.out' });
  });
  return (
    <div ref={ref} className="wrap pt-16 pb-28 sm:pt-24">
      <title>{`${title}: Novella`}</title>
      <Goo as="h1" hue={hue} text={heading ?? title} className="display" delay={0.35} />
      {lead && <div data-lead className="mt-6 max-w-[46ch] text-xl text-muted">{lead}</div>}
      <div data-rule className="mt-10 mb-6 h-1.5 rounded-full" style={{ background: 'var(--spectrum)' }} aria-hidden="true" />
      <div className="doc">{children}</div>
    </div>
  );
}

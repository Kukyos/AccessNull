import { Fragment, type JSX, useRef } from 'react';
import { gsap, useMotion, useScene } from '../lib/motion';

type Tag = 'h1' | 'h2' | 'h3' | 'p' | 'span';

/**
 * Text that arrives word by word. Screen readers get one plain string; the moving pieces are hidden from them.
 * rise: each word lifts out of its own mask. scrub: words darken as you scroll through them. "\n" breaks the line.
 */
export function Words({ as = 'p', text, mode = 'rise', className, delay = 0 }: { as?: Tag; text: string; mode?: 'rise' | 'scrub'; className?: string; delay?: number }) {
  const on = useMotion();
  const ref = useRef<HTMLElement>(null);
  const T = as as 'p' & keyof JSX.IntrinsicElements;
  useScene(ref, on, el => {
    const words = el.querySelectorAll('[data-w]');
    if (mode === 'scrub') {
      gsap.fromTo(words, { opacity: 0.16 }, { opacity: 1, stagger: 0.1, ease: 'none', scrollTrigger: { trigger: el, start: 'top 82%', end: 'bottom 48%', scrub: 0.4 } });
    } else {
      gsap.from(words, { yPercent: 115, rotation: 5, transformOrigin: '0 100%', stagger: 0.035, duration: 0.85, delay, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 90%' } });
    }
  });
  const lines = text.split('\n');
  if (!on) return <T className={className}>{lines.map((l, i) => <Fragment key={l}>{i > 0 && <br />}{l}</Fragment>)}</T>;
  return (
    <T ref={ref as never} className={className}>
      <span className="sr-only">{text.replace(/\n/g, ' ')}</span>
      <span aria-hidden="true">
        {lines.map((line, i) => (
          <Fragment key={line}>
            {i > 0 && <br />}
            {line.split(' ').map((w, n) => <Fragment key={n}>{n > 0 && ' '}<span className={mode === 'rise' ? 'word-mask' : undefined}><span data-w className={mode === 'rise' ? 'inline-block' : undefined}>{w}</span></span></Fragment>)}
          </Fragment>
        ))}
      </span>
    </T>
  );
}

/** The small section marker: its figures settle in random order. */
export function Marker({ n, children, className = '' }: { n: string; children: string; className?: string }) {
  const on = useMotion();
  const ref = useRef<HTMLParagraphElement>(null);
  useScene(ref, on, el => {
    gsap.from(el.querySelectorAll('i'), { opacity: 0, stagger: { each: 0.06, from: 'random' }, duration: 0.5, scrollTrigger: { trigger: el, start: 'top 90%' } });
  });
  return (
    <p ref={ref} className={`marker ${className}`}>
      <span className="orb" aria-hidden="true" />
      <span className="sr-only">{`Part ${Number(n)}: ${children}`}</span>
      <span aria-hidden="true">{[...`${n} ${children}`].map((c, i) => <i key={i}>{c === ' ' ? ' ' : c}</i>)}</span>
    </p>
  );
}

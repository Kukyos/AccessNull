import { Fragment, useId, useRef } from 'react';
import { gsap, touch, useMotion, useScene } from '../lib/motion';

export type Hue = 'sun' | 'amber' | 'rose' | 'violet' | 'sky' | 'mint';
const liquid = !touch && !/^((?!chrome|android).)*safari/i.test(navigator.userAgent);
const all = ['violet', 'rose', 'amber', 'sun', 'mint', 'sky'].map(h => `var(--color-${h})`);

/**
 * A headline that starts as a sound wave. The letters are squashed into one liquid line that ripples as if someone
 * were speaking, then they rise out of it and sharpen. With a hue its words alternate two shades; without one, every
 * letter has its own colour. Touching a letter makes it hop and change colour. Screen readers get one plain string.
 */
export function Goo({ as = 'h2', text, hue, className = '', delay = 0 }: { as?: 'h1' | 'h2'; text: string; hue?: Hue; className?: string; delay?: number }) {
  const on = useMotion();
  const ref = useRef<HTMLHeadingElement>(null);
  const id = `goo${useId().replace(/\W/g, '')}`;
  const T = as;

  useScene(ref, on, el => {
    const q = gsap.utils.selector(el), body = q('[data-goo]')[0], letters = q('.goo-l') as HTMLElement[], blur = q('feGaussianBlur')[0];
    const em = Number.parseFloat(getComputedStyle(el).fontSize), soft = { v: em * 0.085 }, n = letters.length;
    const set = () => blur?.setAttribute('stdDeviation', soft.v.toFixed(2));
    // like a voice: several waves at once, so no two letters match
    const loud = (i: number, t: number) => 0.2 + 0.16 * Math.abs(Math.sin(i * 1.9 + t * 9)) + 0.12 * Math.abs(Math.sin(i * 0.7 - t * 6));
    const wave = { t: 0, up: 0 };
    const draw = () => letters.forEach((l, i) => {
      const p = gsap.utils.clamp(0, 1, wave.up * 1.7 - (i / n) * 0.7), e = gsap.parseEase('back.out(1.5)')(p);
      gsap.set(l, { scaleY: loud(i, wave.t) * (1 - e) + e, y: Math.sin(i * 0.9 + wave.t * 5) * em * 0.06 * (1 - e) });
    });
    const t = gsap.timeline({ delay, paused: true, defaults: { ease: 'none' } })
      .set(body, { opacity: 1 })
      .from(body, { scaleX: 0.5, duration: 0.5, ease: 'power3.out' }, 0)
      .to(wave, { t: 1, duration: 1.35, onUpdate: draw }, 0)
      .to(wave, { up: 1, duration: 0.95 }, 0.4)
      .to(soft, { v: 0.01, duration: 0.75, ease: 'power2.in', onUpdate: set }, 0.55)
      .add(() => { body.style.filter = 'none'; gsap.set(letters, { clearProps: 'transform' }); });
    gsap.set(letters, { transformOrigin: '50% 62%' });
    // phones get the wave without the liquid: the filter is slow there, and Safari redraws it unreliably
    gsap.set(body, { opacity: 0, ...(liquid && { filter: `url(#${id})` }) });
    set(); draw();
    // runs once: a long headline shouldn't melt every time you scroll past
    const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) { t.play(); seen.disconnect(); } }, { rootMargin: '0px 0px -8% 0px' });
    seen.observe(el);
    const hop = (e: Event) => {
      const l = e.currentTarget as HTMLElement;
      if (t.progress() < 1 || gsap.isTweening(l)) return;
      l.style.color = all[(all.indexOf(l.style.color) + 1 + letters.indexOf(l) % 3) % all.length];
      gsap.timeline().to(l, { y: -em * 0.12, scaleY: 1.06, duration: 0.16, ease: 'power2.out' }).to(l, { y: 0, scaleY: 0.92, duration: 0.14, ease: 'power2.in' }).to(l, { scaleY: 1, duration: 0.5, ease: 'elastic.out(1, .4)', clearProps: 'transform' });
    };
    for (const l of letters) l.addEventListener('pointerenter', hop);
    return () => { seen.disconnect(); for (const l of letters) l.removeEventListener('pointerenter', hop); };
  });

  let k = 0, w = 0;
  return (
    <T ref={ref} className={`${hue ? `hue-${hue}` : ''} ${className}`}>
      <span className="sr-only">{text.replace(/\n/g, ' ')}</span>
      <span aria-hidden="true">
        {on && liquid && <svg className="absolute size-0"><filter id={id} x="-10%" y="-25%" width="120%" height="150%" colorInterpolationFilters="sRGB"><feGaussianBlur in="SourceGraphic" stdDeviation="8" /><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 20 -8" /></filter></svg>}
        <span data-goo className="block">
          {text.split('\n').map((line, n) => (
            <Fragment key={line}>
              {n > 0 && <br />}
              {line.split(' ').map((word, m) => {
                const tone = w++ % 2 ? 'var(--pale)' : 'var(--hue)';
                return <Fragment key={m}>{m > 0 && ' '}<span className="goo-word">{[...word].map((c, i) => <span key={i} className="goo-l" style={{ color: hue ? tone : all[k++ % all.length] }}>{c}</span>)}</span></Fragment>;
              })}
            </Fragment>
          ))}
        </span>
      </span>
    </T>
  );
}

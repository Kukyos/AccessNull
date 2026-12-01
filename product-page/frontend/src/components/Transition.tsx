import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type Location, useLocation } from 'react-router';
import { freezeScroll, gsap, motionOn, ScrollTrigger } from '../lib/motion';
import type { Hue } from './Goo';

const hues: Record<string, Hue> = { '/': 'sun', '/download': 'sky', '/login': 'violet', '/signup': 'violet', '/account': 'violet', '/privacy': 'mint', '/terms': 'amber', '/refunds': 'rose', '/contact': 'violet' };

/**
 * Between pages three sheets of the next page's colour rise over the old one and carry on up, off the new one. The
 * site opens the same way. Returns the location to draw, which changes while the sheets cover everything.
 */
export function usePageTransition(): [Location, React.ReactNode] {
  const wanted = useLocation();
  const [shown, setShown] = useState(wanted);
  const ref = useRef<HTMLDivElement>(null);
  const latest = useRef(wanted);
  const run = useRef<gsap.core.Timeline | null>(null);
  latest.current = wanted;
  const changing = wanted.pathname !== shown.pathname;
  const paint = () => { ref.current!.className = `curtain hue-${hues[latest.current.pathname] ?? 'rose'}`; };
  const leave = (t: gsap.core.Timeline, at?: string) => t
    .to([...ref.current!.children].reverse(), { yPercent: -101, duration: 0.6, stagger: 0.09, ease: 'power3.inOut' }, at)
    .set(ref.current, { visibility: 'hidden' })
    .add(() => freezeScroll(false));

  useLayoutEffect(() => {
    if (!motionOn() || document.hidden) return;
    paint();
    gsap.set(ref.current, { visibility: 'visible' });
    gsap.set([...ref.current!.children], { y: 0, yPercent: 0 });
    run.current = leave(gsap.timeline({ delay: 0.1 }));
    return () => { run.current?.kill(); if (ref.current) gsap.set(ref.current, { visibility: 'hidden' }); freezeScroll(false); };
  }, []);

  // same page, new hash or query: nothing to cover
  useEffect(() => { if (!changing && wanted !== shown) setShown(wanted); }, [changing, wanted, shown]);

  useEffect(() => {
    if (!changing) return;
    if (!motionOn() || document.hidden) { setShown(latest.current); return; }
    run.current?.kill();
    paint();
    freezeScroll(true);
    const t = gsap.timeline()
      .set(ref.current, { visibility: 'visible' })
      .set([...ref.current!.children], { y: 0, yPercent: 101 })
      .to([...ref.current!.children], { yPercent: 0, duration: 0.5, stagger: 0.08, ease: 'power3.inOut' })
      // the new page mounts under the sheets; its arrival must not cut them off
      .add(() => setShown(latest.current));
    run.current = leave(t, '+=0.06');
  }, [changing]);

  useEffect(() => { const t = setTimeout(() => ScrollTrigger.refresh(), 120); return () => clearTimeout(t); }, [shown.pathname]);
  return [shown, <div key="curtain" ref={ref} className="curtain" aria-hidden="true"><i /><i /><i /></div>];
}

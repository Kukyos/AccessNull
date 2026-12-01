import { useEffect, useRef } from 'react';
import { useMotion } from '../lib/motion';
import { Chibi, type Rig } from '../nova/chibi.js';
import '../nova/chibi.css';

export type NovaState = 'listening' | 'working' | 'speaking' | 'asking' | '';

/**
 * Nova herself, the same rig as in the browser. bar: she climbs up behind an edge (the bottom of the box) and leans on it.
 * page: her whole body, in one of the rig's acts. Decoration only: hidden from screen readers.
 */
export function Nova({ mode = 'bar', state = '', act = 'stand', delay = 0, look, className, onRig }:
  { mode?: 'bar' | 'page' | 'preview'; state?: NovaState; act?: string; delay?: number; look?: string; className?: string; onRig?: (r: Rig) => void }) {
  const on = useMotion();
  const ref = useRef<HTMLDivElement>(null);
  const rig = useRef<Rig | null>(null);
  const now = useRef({ act, state, onRig });
  now.current = { act, state, onRig };

  useEffect(() => {
    const el = ref.current!;
    let stop = () => {};
    const start = () => {
      const r = (rig.current = Chibi.mount(el, { mode, cls: el.classList, still: !on, noPointer: true, sleepMs: 60000 }));
      r.setLook({ preset: look ?? 'Cyber' });
      r.act(now.current.act);
      now.current.onRig?.(r);
      if (!on) return;
      const move = (e: PointerEvent) => r.lookAt(e.clientX, e.clientY);
      addEventListener('pointermove', move, { passive: true });
      const seen = new IntersectionObserver(([e]) => { if (e.isIntersecting) delete el.dataset.off; else el.dataset.off = '1'; });
      seen.observe(el);
      stop = () => { removeEventListener('pointermove', move); seen.disconnect(); };
    };
    const t = setTimeout(start, on ? delay : 0);
    return () => { clearTimeout(t); stop(); el.replaceChildren(); rig.current = null; };
  }, [on, mode, look, delay]);

  useEffect(() => {
    for (const s of ['listening', 'working', 'speaking', 'asking']) ref.current!.classList.toggle(s, s === state);
  }, [state]);
  useEffect(() => { rig.current?.act(act); }, [act]);

  return <div aria-hidden="true" className={className}><div ref={ref} className={`nova-rig nova-${mode}`} /></div>;
}

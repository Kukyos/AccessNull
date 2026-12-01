import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { type RefObject, useEffect, useLayoutEffect, useSyncExternalStore } from 'react';

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });
export { gsap, ScrollTrigger };

/*
 * Motion is a choice. It follows the system's reduced-motion setting until the visitor uses the switch, which is
 * remembered. With it off every scene is a plain, finished page. "Stage" scenes (pinned while you scroll) also need a
 * window big enough to hold them, so zooming in to 200% or more drops them and nothing is cut off.
 */
const KEY = 'novella-motion';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const roomy = matchMedia('(min-height: 600px) and (min-width: 340px)');
const wide = matchMedia('(min-height: 640px) and (min-width: 1000px)');
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
let choice = read();
const subs = new Set<() => void>();

const isOn = () => (choice ? choice === 'on' : !reduced.matches);
function changed() { document.documentElement.dataset.motion = isOn() ? 'on' : 'off'; subs.forEach(f => f()); }
// A phone's address bar changes the height as you scroll. Only a new width (turning the phone) may rebuild the scenes.
export const touch = matchMedia('(pointer: coarse)').matches;
let room = { width: innerWidth, roomy: roomy.matches, wide: wide.matches };
function measure() {
  if (touch && innerWidth === room.width) return;
  room = { width: innerWidth, roomy: roomy.matches, wide: wide.matches };
  changed();
}
reduced.addEventListener('change', changed);
for (const q of [roomy, wide]) q.addEventListener('change', measure);
addEventListener('resize', () => { if (innerWidth !== room.width) measure(); });
document.documentElement.dataset.motion = isOn() ? 'on' : 'off';

const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const motionOn = isOn;
export const useMotion = () => useSyncExternalStore(subscribe, isOn);
export const useStage = () => useSyncExternalStore(subscribe, () => isOn() && room.roomy);
export const useWideStage = () => useSyncExternalStore(subscribe, () => isOn() && room.wide);
export function setMotion(on: boolean) {
  choice = on ? 'on' : 'off';
  try { localStorage.setItem(KEY, choice); } catch { /* private mode: it lasts for this visit */ }
  changed();
}

/** Runs a GSAP scene on an element while `on` holds, and puts everything back when it doesn't. */
export function useScene(ref: RefObject<HTMLElement | null>, on: boolean, scene: (el: HTMLElement) => void) {
  // biome-ignore lint: the scene reads only the DOM it is given
  useLayoutEffect(() => {
    if (!on || !ref.current) return;
    const el = ref.current;
    const ctx = gsap.context(() => scene(el), el);
    return () => ctx.revert();
  }, [on]);
}

let lenis: Lenis | null = null;

/** Wheel smoothing, with a mouse only. Keyboard, touch and screen-reader scrolling stay the browser's own. */
export function useSmoothScroll() {
  const on = useMotion();
  useEffect(() => {
    if (!on || !matchMedia('(pointer: fine)').matches) return;
    const l = (lenis = new Lenis({ lerp: 0.12 }));
    l.on('scroll', ScrollTrigger.update);
    // a key press ends the wheel's glide at once, or the glide would undo the key's own scrolling
    const key = (e: KeyboardEvent) => { if (/^(Page|Arrow|Home|End| )/.test(e.key)) l.scrollTo(scrollY, { immediate: true, force: true }); };
    addEventListener('keydown', key, true);
    const tick = (t: number) => l.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => { removeEventListener('keydown', key, true); gsap.ticker.remove(tick); gsap.ticker.lagSmoothing(500, 33); l.destroy(); lenis = null; };
  }, [on]);
}

export function scrollToY(y: number, smooth = true) {
  // Lenis measures the page late: after a page change it would stop at the old page's end
  if (lenis) { lenis.resize(); lenis.scrollTo(y, { immediate: !smooth, force: true }); }
  else scrollTo({ top: y, behavior: smooth && isOn() ? 'smooth' : 'instant' });
}
export const pageY = (el: Element) => el.getBoundingClientRect().top + scrollY;
export const freezeScroll = (stop: boolean) => { if (stop) lenis?.stop(); else lenis?.start(); };

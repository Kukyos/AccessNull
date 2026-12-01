import { useRef } from 'react';
import { gsap, useScene, useStage } from '../../lib/motion';
import { Goo } from '../Goo';
import { Marker } from '../Words';

const hello = [['Hello', 'en', 'English'], ['नमस्ते', 'hi', 'Hindi'], ['வணக்கம்', 'ta', 'Tamil'], ['ನಮಸ್ಕಾರ', 'kn', 'Kannada'], ['నమస్కారం', 'te', 'Telugu']] as const;
const wheel = ['#FFCF33', '#FF9A3C', '#FF8296', '#BFA0F5', '#8BA6FF'];
const N = 20; // every fourth piece is a greeting, the rest are the ring's colours

/** Greetings and scraps of colour drift in, gather into Novella's ring around the line, and turn with the scroll. */
export function Languages() {
  const stage = useStage();
  const ref = useRef<HTMLElement>(null);
  useScene(ref, stage, el => {
    const q = gsap.utils.selector(el), pieces = q('[data-piece]');
    const s = { gather: 0, turn: 0, close: 0 };
    const home = pieces.map((_, i) => { const a = (i * 137.5 * Math.PI) / 180, r = 0.55 + ((i * 53) % 40) / 60; return [Math.cos(a) * r, Math.sin(a) * r]; });
    const draw = () => {
      const tall = innerHeight > innerWidth, R = tall ? innerWidth * 0.34 : Math.min(innerWidth * 0.43, innerHeight * 0.4), up = tall ? -innerHeight * 0.16 : 0, big = Math.max(innerWidth, innerHeight);
      pieces.forEach((p, i) => {
        const a = (i / N) * Math.PI * 2 + s.turn, g = gsap.parseEase('power2.inOut')(gsap.utils.clamp(0, 1, s.gather * 1.6 - (i / N) * 0.6)), k = 1 - s.close;
        gsap.set(p, { x: (home[i][0] * big * (1 - g) + Math.cos(a) * R * g) * k, y: (home[i][1] * big * (1 - g) + Math.sin(a) * R * g) * k + up * g, scale: 0.4 + 0.6 * g - s.close * 0.6, opacity: 1 - s.close });
      });
    };
    draw();
    gsap.timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: el, start: 'top 70%', end: 'bottom bottom', scrub: 0.5 } })
      .fromTo(s, { gather: 0, turn: -2.2 }, { gather: 1, turn: -0.5, duration: 2, onUpdate: draw })
      .to(s, { turn: 0.5, duration: 1.4, onUpdate: draw })
      .to(q('[data-words]'), { opacity: 0, scale: 0.85, duration: 0.45 }, 3.4)
      .to(s, { close: 1, turn: 1.4, duration: 0.8, ease: 'power2.in', onUpdate: draw }, 3.4);
  });
  return (
    <section ref={ref} data-sec="Languages" id="languages" className={stage ? 'h-[300vh]' : 'py-28'}>
      <div className={`flex flex-col items-center justify-center overflow-hidden text-center ${stage ? 'sticky top-0 h-svh portrait:justify-end portrait:pb-[8svh]' : ''}`}>
        <div data-words className="max-w-[min(72vw,34rem)] portrait:max-w-[88vw]">
          <Marker n="03" className="justify-center">Languages</Marker>
          <Goo as="h2" hue="amber" text="Talk the way you talk." className="display mt-4 text-[clamp(2.4rem,5.4vw,4.6rem)]!" />
          <p className="mx-auto mt-5 max-w-[30ch] text-lg leading-snug sm:text-xl">She listens and answers in English, Hindi, Tamil, Kannada and Telugu.</p>
        </div>
        {stage ? (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 grid place-items-center">
            {[...Array(N)].map((_, i) => {
              const h = i % 4 === 0 ? hello[i / 4] : null, c = wheel[Math.floor((i / N) * 5)];
              return h
                ? <span key={i} data-piece lang={h[1]} className="[grid-area:1/1] z-10 rounded-full px-3 py-1 text-base font-bold text-night sm:px-5 sm:text-2xl" style={{ background: c }}>{h[0]}</span>
                : <span key={i} data-piece className="rounded-md [grid-area:1/1]" style={{ background: c, width: `${1.2 + (i % 3) * 0.6}rem`, height: `${1 + ((i * 7) % 3) * 0.45}rem` }} />;
            })}
          </div>
        ) : (
          <ul className="mt-8 flex flex-wrap justify-center gap-3">{hello.map(([t, l, name], i) => <li key={l} className="rounded-full px-5 py-1.5 text-xl font-bold text-night" style={{ background: wheel[i] }}><span lang={l}>{t}</span><span className="sr-only">, {name}</span></li>)}</ul>
        )}
      </div>
    </section>
  );
}

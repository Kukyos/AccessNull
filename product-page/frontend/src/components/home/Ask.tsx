import { useRef } from 'react';
import { gsap, useMotion, useScene } from '../../lib/motion';
import { Goo, type Hue } from '../Goo';
import { Marker } from '../Words';

const features: [string, string, string, Hue, string, string][] = [
  ['“Open YouTube and play me a Hindi song.”', 'Say the goal, not the steps', 'Nova works through the real website, telling you what she’s doing. Change your mind halfway and she adjusts.', 'violet', '-3deg', 'lg:col-span-2'],
  ['“Bigger text, and keep only the article.”', 'Pages that suit you', 'Ask for larger text, high contrast or less clutter. Nova can remember how you like each site.', 'sky', '1.5deg', 'lg:col-span-2'],
  ['“Check my mail in the background.”', 'Errands while you watch', 'She works in another tab while your video keeps playing, and speaks up with the answer.', 'rose', '3.5deg', 'lg:col-span-2'],
  ['“Stack my tabs, and mute the others.”', 'The whole browser, by voice', 'Tabs, groups, bookmarks, zoom, timers, history, downloads and media, without reaching for a mouse.', 'amber', '-2deg', 'lg:col-span-3'],
  ['“Sign me in.”', 'Your logins stay yours', 'If you save a login, it’s encrypted on your computer. Nova asks before filling it in, and the AI never sees it.', 'mint', '2deg', 'lg:col-span-3'],
];

const lines = ['M2 30C40-10 60 60 96 24S150 2 190 26', 'M2 34c20-40 50-40 44-8s-34 18-18-8 54-30 66 2 60 6 96-4', 'M2 10c50 0 40 44 80 40S120 4 188 18', 'M2 40C30 0 50 0 60 30s30 10 44-14 40-10 84 12', 'M2 20c30-24 60 40 92 10s60-10 96 6'];

/** What you can say, as cards dealt onto the page. Reach for one and it straightens up. */
export function Ask() {
  const on = useMotion();
  const ref = useRef<HTMLUListElement>(null);
  useScene(ref, on, el => {
    [...el.children].forEach((li, i) => {
      const t = gsap.timeline({ scrollTrigger: { trigger: li, start: 'top 92%' }, delay: (i % 3) * 0.1 });
      t.from(li, { y: 260, rotation: i % 2 ? 14 : -14, opacity: 0, duration: 1, ease: 'back.out(1.25)', clearProps: 'transform,opacity' })
        .fromTo(li.querySelector('path'), { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1, ease: 'power2.inOut' }, 0.5);
    });
  });
  return (
    <section id="features" data-sec="What to ask" className="overflow-x-clip py-28">
      <div className="wrap">
        <Marker n="05">What to ask</Marker>
        <Goo as="h2" hue="violet" text="Things you can say to her today." className="display mt-4 max-w-[15ch]" />
        <ul ref={ref} className="mt-16 grid gap-5 md:grid-cols-2 lg:grid-cols-6 lg:gap-x-3">
          {features.map(([quote, title, text, hue, tilt, span], i) => (
            <li key={title} className={span}>
              <div className={`deal flat hue-${hue} relative flex h-full min-h-[23rem] flex-col justify-between gap-8 rounded-card p-7`} style={{ '--tilt': tilt } as React.CSSProperties}>
                <svg viewBox="0 0 192 60" className="squiggle w-40 max-w-full self-end opacity-60" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path pathLength="1" d={lines[i]} /></svg>
                <div>
                  <p className="text-[clamp(1.6rem,2.6vw,2.4rem)] leading-[1.06] font-extrabold tracking-[-.03em] text-balance">{quote}</p>
                  <h3 className="mt-5 text-lg">{title}</h3>
                  <p className="mt-1 leading-snug">{text}</p>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

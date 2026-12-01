import { useRef } from 'react';
import { gsap, useMotion, useScene } from '../../lib/motion';
import { release } from '../../data/release';
import { Goo } from '../Goo';
import { Marker } from '../Words';

const points = [
  ['Send it like any message', 'She does the errand in Novella on your computer, in a hidden tab, and writes back in the same chat.'],
  ['See what she sees', 'Ask for a screenshot and it arrives in the chat. When a page needs you, she can send you a picture of it.'],
  ['Still your yes', 'Before paying, ordering, sending or deleting she asks in the chat. Reply “stop” and she stops.'],
  ['Only you', 'She reads one chat, yours with her, and takes orders from your number alone.'],
] as const;

/** Nova on WhatsApp: a real chat, on a phone that straightens up as you reach it. */
export function Phone() {
  const on = useMotion();
  const ref = useRef<HTMLElement>(null);
  useScene(ref, on, el => {
    const q = gsap.utils.selector(el);
    gsap.fromTo(q('[data-phone]'), { y: 140, rotation: 9 }, { y: 0, rotation: -2, ease: 'none', scrollTrigger: { trigger: q('[data-stand]'), start: 'top bottom', end: 'center 55%', scrub: 0.4 } });
    for (const li of q('[data-point]')) gsap.from(li, { y: 40, opacity: 0, duration: 0.8, ease: 'power3.out', scrollTrigger: { trigger: li, start: 'top 90%' } });
  });
  return (
    <section ref={ref} id="whatsapp" data-sec="On WhatsApp" className="overflow-x-clip py-28">
      <div className="wrap grid items-center gap-x-16 gap-y-14 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <Marker n="06">On WhatsApp</Marker>
          <Goo as="h2" hue="mint" text="Away from the computer? Text her." className="display mt-4 max-w-[12ch]" />
          <p className="mt-6 max-w-[40ch] text-lg leading-snug sm:text-xl">Connect WhatsApp, then message Nova from your phone, wherever you are.</p>
          <ul className="mt-8 grid gap-x-8 sm:grid-cols-2">
            {points.map(([title, text]) => (
              <li key={title} data-point className="border-t border-line py-4">
                <h3 className="text-xl">{title}</h3>
                <p className="mt-1 leading-snug text-muted">{text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-4 max-w-[62ch] text-sm text-muted">In newer builds, not yet in {release.version}. Your computer must be on with Novella open. It works through an unofficial WhatsApp client, and WhatsApp may ban the number you link, so use a spare one.</p>
        </div>
        <figure className="m-0">
          <div data-stand className="flat hue-mint flex justify-center rounded-card px-6 py-10 sm:py-12">
            <div data-phone className="w-full max-w-[21.5rem] rounded-[2.4rem] border border-line bg-night p-2.5 shadow-[0_24px_60px_rgb(0_0_0/.4)]">
              <img src="/whatsapp-nova.webp" width={790} height={1601} loading="lazy" decoding="async" className="block h-auto w-full rounded-[1.9rem]" alt="A WhatsApp chat with Nova, saved on this phone as Anna AI." />
            </div>
          </div>
          <figcaption className="mt-3 text-sm text-muted">A real chat with Nova, saved here under another name. Personal details are blurred.</figcaption>
          <div className="sr-only">
            <p>You: How much distance is it from Karunya University to RIT, can you send me a screenshot of the route from Google Maps?</p>
            <p>Nova: Sent! It’s about 357-371 km from Karunya University to RIT Bengaluru, roughly 7h 34m-7h 41m by road.</p>
            <p>You: Send me a screenshot of my GitHub contribution heat map.</p>
            <p>Nova: On it.</p>
            <p>Nova sends a picture of a GitHub profile page. Nova: Here’s your GitHub contribution heat map - 1,052 contributions this year!</p>
            <p>Nova: Sent you a screenshot of your contribution heat map - 1,052 contributions this year!</p>
          </div>
        </figure>
      </div>
    </section>
  );
}

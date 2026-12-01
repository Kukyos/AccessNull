import { useEffect, useRef, useState } from 'react';
import { pageY, scrollToY, ScrollTrigger, useScene, useWideStage } from '../../lib/motion';
import { Nova, type NovaState } from '../Nova';
import { Goo } from '../Goo';
import { Marker } from '../Words';

const steps: { title: string; text: string; who: 'You' | 'Nova'; say: string; state: NovaState; act: string }[] = [
  { title: 'You say the goal', text: 'Not the steps. Call her by name and talk. Her name is listened for on your computer.', who: 'You', say: 'Nova, find me a steel bottle under 300 rupees and check out.', state: 'listening', act: 'perch' },
  { title: 'She works on the real page', text: 'She reads it, finds what fits and clicks it, telling you as she goes. Change your mind halfway and she adjusts.', who: 'Nova', say: 'Found one for ₹279. Adding it to your cart.', state: 'working', act: 'stomp' },
  { title: 'She stops before it counts', text: 'Paying, ordering, sending and deleting wait for your yes. That rule is in the code, not left to the AI.', who: 'Nova', say: 'The total is ₹279. Should I place the order?', state: 'asking', act: 'stand' },
  { title: 'You decide', text: 'Anything but a clear yes means no. She never types your passwords, card numbers or one-time codes.', who: 'You', say: 'Wait, show me first.', state: 'speaking', act: 'cheer' },
];
const goods = [['Glass bottle', '₹349', '#BFA0F5'], ['Steel bottle', '₹279', '#8BA6FF'], ['Copper flask', '₹899', '#FF9A3C']] as const;
// where she stands at each step, in % of the page area
const spots = [[2, 33], [38, 36], [70, 33], [6, 33]];

const Bottle = ({ c }: { c: string }) => <svg viewBox="0 0 60 120" className="mx-auto h-[46%] max-h-32" aria-hidden="true"><rect x="20" y="4" width="20" height="14" rx="4" fill="#F2F1F5" /><path d="M22 18h16v10q12 6 12 22v52q0 14-14 14H24q-14 0-14-14V50q0-16 12-22Z" fill={c} /><path d="M18 52v48" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity=".45" /></svg>;

function Window({ i }: { i: number }) {
  const s = steps[i];
  return (
    <figure className="m-0 w-full" data-window>
      <div className="overflow-hidden rounded-card border border-line bg-bar shadow-[0_30px_80px_rgb(0_0_0/.5)]">
        <div className="flex bg-strip px-3 pt-2 text-sm" aria-hidden="true"><span className="rounded-t-[10px] bg-bar px-4 py-2">Steel bottles</span><span className="px-4 py-2 text-muted">Mail</span></div>
        <div className="flex items-center gap-3 px-4 py-2" aria-hidden="true"><span className="flex-1 truncate rounded-full bg-wash px-4 py-1.5 text-sm text-muted">shop.example/bottles</span><span className={`orb ${s.state === 'listening' || s.state === 'working' ? 'animate-spin [animation-duration:2.5s]' : ''}`} /></div>
        <div className="h-1" style={{ background: 'var(--spectrum)' }} aria-hidden="true" />
        <div className="relative h-[clamp(18rem,52svh,30rem)] max-lg:h-72 overflow-hidden bg-panel" aria-hidden="true">
          <div className="grid h-full grid-cols-3 gap-3 p-4 pb-24">
            {goods.map(([name, price, c], n) => (
              <div key={name} className={`flex flex-col justify-end rounded-2xl bg-wash p-3 transition duration-500 ${i > 0 && n !== 1 ? '[&>svg]:opacity-25' : ''} ${i > 0 && n === 1 ? 'scale-[1.03] bg-panel ring-3 ring-sky' : ''}`}>
                <Bottle c={c} /><b className="mt-3 leading-tight max-sm:text-sm">{name}</b><span>{price}</span>
                <span className={`mt-2 rounded-full py-1 text-center text-sm font-bold ${i > 0 && n === 1 ? 'bg-sky text-sky-deep' : 'bg-line'}`}>{i > 0 && n === 1 ? 'Added' : 'Add'}</span>
              </div>
            ))}
          </div>
          {i === 2 && <div className="say absolute inset-x-0 top-[16%] mx-auto w-[min(17rem,80%)] rounded-2xl flat hue-sun border-2 border-sun p-5 shadow-xl"><b className="block text-lg leading-tight">Place the order?</b><span className="mt-1 block">1 steel bottle, ₹279</span><span className="mt-4 flex gap-2 font-bold"><i className="rounded-full bg-sun-deep px-5 py-1 text-sun not-italic">Yes</i><i className="rounded-full border-2 border-sun-deep px-5 py-0.5 not-italic">No</i></span></div>}
          <div className="absolute w-[34%] transition-[left,top] duration-700 ease-[cubic-bezier(.3,1.3,.5,1)]" style={{ left: `${spots[i][0]}%`, top: `${spots[i][1]}%` }}><Nova mode="page" state={s.state} act={s.act} /></div>
        </div>
        <div className="flex min-h-22 items-center gap-3 bg-strip px-5 py-3">
          <span className="orb size-5" aria-hidden="true" />
          <p key={i} className="swap leading-snug font-semibold" role="status"><span className="text-sun">{s.who}: </span>{s.say}</p>
        </div>
      </div>
      <figcaption className="mt-3 text-sm text-muted">An illustration of how a request goes.</figcaption>
    </figure>
  );
}

export function Request() {
  const stage = useWideStage();
  const track = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  useScene(track, stage, el => {
    ScrollTrigger.create({ trigger: el, start: 'top top', end: 'bottom bottom', onUpdate: t => setI(Math.min(steps.length - 1, Math.floor(t.progress * steps.length))) });
  });
  useEffect(() => { if (!stage) setI(innerWidth < 1024 ? 0 : 2); }, [stage]);
  const go = (n: number) => {
    if (!stage) return setI(n);
    const el = track.current!;
    scrollToY(pageY(el) + (el.offsetHeight - innerHeight) * ((n + 0.5) / steps.length));
  };

  return (
    <section id="how" data-sec="How it works" className="pt-28">
      <div className="wrap">
        <Marker n="02">How it works</Marker>
        <Goo as="h2" hue="rose" text="One sentence in. Your yes before it counts." className="display mt-4 max-w-[14ch]" />
      </div>
      <div ref={track} style={stage ? { height: `${100 + steps.length * 70}vh` } : undefined} className="mt-10">
        <div className={`wrap grid items-center gap-x-14 gap-y-6 pb-16 lg:grid-cols-[.8fr_1fr] ${stage ? 'sticky top-0 h-svh pt-16' : ''}`}>
          <div className="lg:hidden" role="group" aria-label="Steps">
            <div className="flex gap-2">{steps.map((s, n) => <button key={s.title} type="button" aria-pressed={n === i} aria-label={`Step ${n + 1}: ${s.title}`} onClick={() => setI(n)} className="min-h-12 grow rounded-full border-2 border-line font-bold aria-pressed:border-rose aria-pressed:bg-rose aria-pressed:text-rose-deep">{n + 1}</button>)}</div>
            <div key={i} className="swap mt-4 min-h-40"><p className="text-2xl leading-tight font-bold">{steps[i].title}</p><p className="mt-1 text-muted">{steps[i].text}</p></div>
          </div>
          <ol className="max-lg:hidden">
            {steps.map((s, n) => (
              <li key={s.title} className="relative border-t border-line">
                <span aria-hidden="true" className="absolute -top-px left-0 h-[3px] rounded-full transition-[width] duration-700" style={{ width: n === i ? '100%' : 0, background: 'var(--spectrum)' }} />
                <button type="button" onClick={() => go(n)} aria-pressed={n === i} className={`block w-full py-4 text-left transition-opacity duration-500 ${stage && n !== i ? 'opacity-75' : ''}`}>
                  <span className="block text-[clamp(1.4rem,2.2vw,2rem)] leading-tight font-bold tracking-tight">{s.title}</span>
                  <span className={`grid transition-[grid-template-rows] duration-500 ${stage && n !== i ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'}`}><span className="overflow-hidden text-muted"><span className="block pt-2">{s.text}</span></span></span>
                </button>
              </li>
            ))}
          </ol>
          <Window i={i} />
        </div>
      </div>
    </section>
  );
}

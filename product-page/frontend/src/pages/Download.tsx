import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { Nova } from '../components/Nova';
import { Goo } from '../components/Goo';
import { release, REPO } from '../data/release';
import { useAuth } from '../lib/auth';
import { gsap, useMotion, useScene } from '../lib/motion';

const onPhone = /Android|iPhone|iPad|Mobile/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const onWindows = /Windows NT/.test(navigator.userAgent);

const steps = [
  ['Download the zip', <>It’s <span className="wrap-anywhere">{release.file}</span>, {release.size}.</>, 'sun'],
  ['Extract it', <>Right-click it and choose Extract All. Don’t run it from inside the zip.</>, 'amber'],
  ['Run Novella', <>Open the extracted folder and run <strong>Novella\Novella.exe</strong>. A short walkthrough takes it from there.</>, 'violet'],
] as const;

function Copy({ text, label }: { text: string; label: string }) {
  const [said, setSaid] = useState('');
  return (
    <span className="flex items-center gap-3">
      <button type="button" className="btn min-h-11! px-5!" onClick={() => navigator.clipboard.writeText(text).then(() => setSaid('Copied'), () => setSaid('Couldn’t copy. Select it instead.'))}>{label}</button>
      <span role="status">{said}</span>
    </span>
  );
}

function Share() {
  const [said, setSaid] = useState('');
  const link = `${location.origin}/download`;
  const go = () => (navigator.share ? navigator.share({ title: 'Novella', url: link }).catch(() => {}) : navigator.clipboard.writeText(link).then(() => setSaid('Link copied'), () => setSaid(link)));
  return <><button type="button" onClick={go} className="btn btn-primary relative min-h-16! w-full text-xl">Send to my computer</button><span role="status" className="mt-2 block break-all">{said}</span><a className="link inline-flex min-h-11 items-center" href={release.url}>Download the zip anyway</a></>;
}

export default function Download() {
  const { session } = useAuth();
  const on = useMotion();
  const ref = useRef<HTMLDivElement>(null);
  useScene(ref, on, el => {
    const q = gsap.utils.selector(el);
    gsap.from(q('[data-in]'), { y: 30, opacity: 0, duration: 0.8, stagger: 0.1, delay: 0.4, ease: 'power3.out' });
    q('[data-step]').forEach((s, i) => { gsap.from(s, { y: 220, rotation: i % 2 ? 12 : -12, opacity: 0, duration: 1, delay: i * 0.1, ease: 'back.out(1.25)', clearProps: 'transform,opacity', scrollTrigger: { trigger: s.parentElement, start: 'top 85%' } }); });
  });
  return (
    <div ref={ref}>
      <title>Download: Novella</title>
      <div className="wrap pt-16 pb-24 sm:pt-24">
        <Goo as="h1" hue="sky" text={'Get Novella.'} className="display text-[clamp(3rem,10vw,9rem)]!" delay={0.35} />
        <div className="mt-8 grid gap-x-16 gap-y-28 lg:grid-cols-[1fr_24rem] lg:items-end">
          <div>
            <p data-in className="max-w-[44ch] text-xl">{release.version} for 64-bit Windows. This is an early alpha: expect rough edges, and check anything important.</p>
            {!onWindows && <p data-in className="mt-4 max-w-[44ch] font-bold">{onPhone ? 'Novella runs on Windows computers, not phones or tablets. Send yourself this page and open it on one.' : 'This computer doesn’t look like a Windows one, and the download won’t run on anything else.'}</p>}
          </div>
          <div data-in className="relative">
            <Nova delay={700} className="absolute bottom-full left-1/2 w-56 -translate-x-1/2" />
            {onPhone ? <Share /> : <a className="btn btn-primary relative min-h-16! w-full text-xl" href={release.url}>Download for Windows</a>}
            <p className="mt-3 text-muted">{release.size}. Free, no account needed. <a className="link" href={release.page}>Release details</a></p>
          </div>
        </div>
      </div>

      <section className="overflow-x-clip border-y border-line bg-bar py-24">
        <div className="wrap">
          <Goo as="h2" hue="sun" text="Three steps." className="display" />
          <ol className="mt-12 grid gap-5 md:grid-cols-3">
            {steps.map(([t, body, c], i) => (
              <li key={t} data-step className={`flex min-h-72 flex-col justify-between rounded-card p-7 flat hue-${c}`}>
                <span aria-hidden="true" className="text-8xl leading-none font-extrabold tracking-[-.06em]">{i + 1}</span>
                <div><h3 className="text-2xl">{t}</h3><p className="mt-2 leading-snug">{body}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="wrap grid gap-x-16 gap-y-14 py-24 lg:grid-cols-2">
        <div>
          <h2 className="text-3xl">Check it’s really ours</h2>
          <p className="mt-3 max-w-[52ch]">Windows may warn that it doesn’t recognise the app, because it isn’t signed yet. Check that your download matches this SHA-256 before you run it. In PowerShell:</p>
          <p className="mt-4 rounded-xl bg-wash p-4 font-mono text-sm wrap-anywhere">Get-FileHash {release.file}</p>
          <p className="mt-3 mb-4 rounded-xl bg-wash p-4 font-mono text-sm break-all">{release.sha256}</p>
          <Copy text={release.sha256} label="Copy SHA-256" />
        </div>
        <div className="grid content-start gap-12">
          <div>
            <h2 className="text-3xl">Linux and macOS</h2>
            <p className="mt-3 max-w-[52ch]">There’s no download yet. You can run Novella from source with Node.js and your own service keys; see the <a className="link" href={`${REPO}#run-the-browser`}>instructions on GitHub</a>. macOS support is written but hasn’t been tested on a Mac.</p>
          </div>
          <div>
            <h2 className="text-3xl">Accounts</h2>
            <p className="mt-3 max-w-[52ch]">{session ? <>You’re signed in. <Link className="link" to="/account">Your account</Link> will work in Novella later on.</> : <>You don’t need one to download. <Link className="link" to="/signup">Create an account</Link> now and it will work in Novella later on.</>}</p>
          </div>
        </div>
      </section>
    </div>
  );
}

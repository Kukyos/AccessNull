import { useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { Nova } from '../components/Nova';
import { Goo } from '../components/Goo';
import { release, REPO } from '../data/release';
import { commands, source } from '../data/source';
import { useAuth } from '../lib/auth';
import { detectSystem, type SystemId, systemNames } from '../lib/detectSystem';
import { gsap, pageY, scrollToY, useMotion, useScene } from '../lib/motion';
import { track } from '../lib/telemetry';

const mine = detectSystem(navigator);
const ids: SystemId[] = ['windows', 'linux', 'macos'];

const steps = [
  ['Download the zip', <>It’s <span className="wrap-anywhere">{release.file}</span>, {release.size}.</>, 'sun'],
  ['Extract it', <>Right-click it and choose Extract All. Don’t run it from inside the zip.</>, 'amber'],
  ['Run Novella', <>Open the extracted folder and run <strong>Novella\Novella.exe</strong>. For Nova’s voice and tasks, add a keys file (below).</>, 'violet'],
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
  return <><button type="button" onClick={go} className="btn btn-primary relative min-h-16! w-full text-xl">Send to my computer</button><span role="status" className="mt-2 block break-all">{said}</span><a className="link inline-flex min-h-11 items-center" href={release.url} onClick={() => track({ action: 'download', target: release.version, ok: true })}>Download the zip anyway</a></>;
}

const Code = ({ text, label }: { text: string; label: string }) => (
  <div className="mt-3">
    <pre className="rounded-xl border border-line bg-night p-4 font-mono text-sm whitespace-pre-wrap wrap-anywhere">{text}</pre>
    <div className="mt-3"><Copy text={text} label={label} /></div>
  </div>
);

function Windows() {
  return (
    <>
      <ol className="grid gap-5 md:grid-cols-3">
        {steps.map(([t, body, c], i) => (
          <li key={t} data-step className={`flex min-h-72 flex-col justify-between rounded-card p-7 flat hue-${c}`}>
            <span aria-hidden="true" className="text-8xl leading-none font-extrabold tracking-[-.06em]">{i + 1}</span>
            <div><h3 className="text-2xl">{t}</h3><p className="mt-2 leading-snug">{body}</p></div>
          </li>
        ))}
      </ol>
      <div className="mt-14 max-w-[62ch]">
        <h3 className="text-2xl">Check it’s really ours</h3>
        <p className="mt-2">Windows may warn that it doesn’t recognise the app, because it isn’t signed yet. Check that your download matches this SHA-256 before you run it. In PowerShell:</p>
        <pre className="mt-3 rounded-xl border border-line bg-night p-4 font-mono text-sm whitespace-pre-wrap wrap-anywhere">Get-FileHash {release.file}</pre>
        <Code text={release.sha256} label="Copy SHA-256" />
      </div>
    </>
  );
}

/** Linux and macOS: no packaged build, so both run the current source. */
function Source({ id }: { id: 'linux' | 'macos' }) {
  const mac = id === 'macos';
  return (
    <div className="grid gap-x-16 gap-y-12 lg:grid-cols-2 [&>*]:min-w-0">
      <div>
        <h3 className="text-2xl">1. Get what it needs</h3>
        {mac ? <>
          <p className="mt-2">Node.js 22.12 or newer, from <a className="link" href="https://nodejs.org/en/download">nodejs.org</a> or Homebrew. For the Git method, also Apple’s command line tools (<code>xcode-select --install</code>).</p>
          <Code text="brew install node" label="Copy Homebrew command" />
        </> : <>
          <p className="mt-2">Node.js 22.12 or newer, curl, Git, bzip2, and a keyring (GNOME Keyring or KWallet) so settings and logins can be saved. Distributions often carry an older Node.js; <a className="link" href="https://nodejs.org/en/download">nodejs.org</a> has the current one.</p>
          {Object.entries(commands.node).map(([distro, cmd]) => <div key={distro} className="mt-5"><h4 className="font-bold">{distro}</h4><Code text={cmd} label={`Copy for ${distro}`} /></div>)}
        </>}
      </div>
      <div>
        <h3 className="text-2xl">2. Download and start it</h3>
        <p className="mt-2">In {mac ? 'Terminal' : 'a terminal'}. The first install and first start download a few hundred megabytes.</p>
        <Code text={commands[id].archive} label="Copy commands" />
        <h4 className="mt-8 text-lg">Or with Git, which makes updating easy</h4>
        <Code text={commands[id].git} label="Copy Git commands" />
        <h4 className="mt-8 text-lg">Or download the source yourself</h4>
        <p className="mt-1 flex flex-wrap gap-x-5">
          <a className="link inline-flex min-h-11 items-center" href={mac ? source.zip : source.tar}>Source code ({mac ? '.zip' : '.tar.gz'})</a>
          <a className="link inline-flex min-h-11 items-center" href={mac ? source.tar : source.zip}>Source code ({mac ? '.tar.gz' : '.zip'})</a>
        </p>
        <p>Then run the same commands, from <code>npm install</code> on, in its <code>browser</code> folder.</p>
        <h3 className="mt-10 text-2xl">Good to know</h3>
        <ul className="mt-2 list-disc space-y-2 pl-6">
          <li>{mac ? <><strong>Not tested on a Mac yet.</strong> Support is written, and reports are very welcome.</> : 'Developed and tested on Arch Linux with Hyprland. Other distributions should work, but haven’t been tried.'}</li>
          {mac && <li>Allow the microphone when macOS asks. Shortcuts use Cmd instead of Ctrl.</li>}
          <li>{mac ? 'Cookies aren’t encrypted on disk when run this way. Use an account only you can read.' : 'The fuses line above turns on cookie encryption. The installer’s own warning about it can be ignored if you run that line.'}</li>
          <li>This is the newest code, so it can be rougher than the Windows alpha. To start it again later, run <code>npm start</code> in the same folder.</li>
        </ul>
      </div>
    </div>
  );
}

export default function Download() {
  const { session } = useAuth();
  const on = useMotion();
  // the chosen system is in the address, so a link can point at one
  const { hash } = useLocation();
  const navigate = useNavigate();
  const asked = ids.find(x => `#${x}` === hash);
  const id = asked ?? mine ?? 'windows';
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
            <p data-in className="max-w-[44ch] text-xl">For Windows, Linux and macOS. This is an early alpha: expect rough edges, and check anything important.</p>
            {!mine && <p data-in className="mt-4 max-w-[44ch] font-bold">Novella runs on computers, not phones or tablets. Send yourself this page and open it on one.</p>}
          </div>
          <div data-in className="relative">
            <Nova delay={700} className="absolute bottom-full left-1/2 w-56 -translate-x-1/2" />
            {!mine && !asked ? <Share /> : id === 'windows'
              ? <a className="btn btn-primary relative min-h-16! w-full text-xl" href={release.url} onClick={() => track({ action: 'download', target: release.version, ok: true })}>Download for Windows</a>
              : <a className="btn btn-primary relative min-h-16! w-full text-xl" href="#systems" onClick={e => { e.preventDefault(); const el = document.getElementById('systems')!; scrollToY(pageY(el)); el.focus({ preventScroll: true }); }}>Get it for {systemNames[id]}</a>}
            <p className="mt-3 text-muted">{id === 'windows' ? <>{release.version}, {release.size}. Free, no account needed. <a className="link" href={release.page}>Release details</a></> : 'Runs from source. Free, no account needed.'}</p>
          </div>
        </div>
      </div>

      <section id="systems" tabIndex={-1} aria-label="How to install" className="overflow-x-clip border-y border-line bg-bar py-24 outline-none">
        <div className="wrap">
          <Goo as="h2" hue="sun" text="Choose your computer." className="display" />
          <div role="group" aria-label="System" className="mt-10 mb-12 flex flex-wrap gap-2">
            {ids.map(x => (
              <button key={x} type="button" aria-pressed={x === id} onClick={() => navigate(`#${x}`, { replace: true })}
                className="min-h-12 rounded-full border-2 border-line px-5 text-lg font-bold transition-colors duration-300 aria-pressed:border-sun aria-pressed:bg-sun aria-pressed:text-sun-deep">{systemNames[x]}</button>
            ))}
          </div>
          <div key={id} className="swap">{id === 'windows' ? <Windows /> : <Source id={id} />}</div>
        </div>
      </section>

      <section className="wrap grid gap-x-16 gap-y-14 py-24 lg:grid-cols-2">
        <div>
          <h2 className="text-3xl">Nova needs keys</h2>
          <p className="mt-3 max-w-[52ch]">No download includes service keys, and without them Nova can’t hear, think or speak. Copy <a className="link" href={`${REPO}/blob/main/extension/keys.example.json`}>keys.example.json</a> to <code>keys.local.json</code>, fill in your own AI service and ElevenLabs keys, and put it here:</p>
          <ul className="mt-3 list-disc space-y-1 pl-6"><li>Windows: <code className="wrap-anywhere">Novella\resources\app\extension\</code></li><li>Linux and macOS: the <code>extension</code> folder of the source</li></ul>
          <p className="mt-3 max-w-[52ch]">Keep that file private: whoever has it can spend your credit.</p>
        </div>
        <div>
          <h2 className="text-3xl">Accounts</h2>
          <p className="mt-3 max-w-[52ch]">{session ? <>You’re signed in. Sign in to Novella with the same <Link className="link" to="/account">account</Link> from Settings → Account, and your settings and bookmarks follow you.</> : <>You don’t need one to download. <Link className="link" to="/signup">Create an account</Link> and sign in to Novella with it (Settings → Account) to carry your settings and bookmarks between computers.</>}</p>
        </div>
      </section>
    </div>
  );
}

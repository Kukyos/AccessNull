import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../lib/auth';
import { freezeScroll, gsap, setMotion, useMotion, useScene } from '../lib/motion';

const sections = [['/#how', 'How it works'], ['/#compare', 'Compare'], ['/#features', 'What to ask'], ['/#pricing', 'Pricing']] as const;
const legal = [['/privacy', 'Privacy'], ['/terms', 'Terms'], ['/refunds', 'Refunds'], ['/contact', 'Contact'], ['/status', 'Status']] as const;
const nav = 'inline-flex min-h-11 items-center decoration-2 decoration-sun underline-offset-8 hover:underline';
const letterHues = ['violet', '', 'rose', 'amber', 'sun', 'mint', 'sky'];

export function MotionSwitch({ className = '' }: { className?: string }) {
  const on = useMotion();
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => setMotion(!on)} className={`inline-flex min-h-11 items-center gap-3 ${className}`}>
      <span aria-hidden="true" className="inline-flex h-6 w-11 items-center rounded-full border-2 border-current p-0.5">
        <span className={`size-4 rounded-full bg-current transition-transform duration-300 ${on ? 'translate-x-5' : 'opacity-50'}`} />
      </span>
      Animations
    </button>
  );
}

function Menu({ account, onClose }: { account: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    freezeScroll(true);
    return () => freezeScroll(false);
  }, []);
  return (
    <dialog ref={ref} aria-label="Menu" onClose={onClose} className="m-0 h-dvh max-h-none w-full max-w-none overflow-y-auto bg-night p-5 text-ink open:flex open:flex-col">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-lg font-bold"><span className="orb" aria-hidden="true" />Novella</span>
        <button type="button" onClick={() => ref.current!.close()} className="min-h-12 rounded-full border-2 border-ink px-5 font-bold">Close</button>
      </div>
      {/* biome-ignore lint: closing on any link inside */}
      <nav aria-label="Menu" className="my-auto py-8" onClick={e => { if ((e.target as Element).closest('a')) ref.current!.close(); }}>
        <ul>
          {sections.map(([to, t], i) => <li key={to} className="say" style={{ animationDelay: `${0.08 + i * 0.06}s` }}><Link to={to} className="block py-2 text-4xl font-extrabold tracking-tight">{t}</Link></li>)}
          <li className="say mt-4 text-xl" style={{ animationDelay: '.34s' }}>{account}</li>
          <li className="say mt-4" style={{ animationDelay: '.4s' }}><Link to="/download" className="btn btn-primary">Download</Link></li>
        </ul>
      </nav>
      <MotionSwitch className="self-start" />
    </dialog>
  );
}

export function Layout({ path, children }: { path: string; children: ReactNode }) {
  const { session } = useAuth();
  const on = useMotion();
  const header = useRef<HTMLElement>(null);
  const footer = useRef<HTMLElement>(null);
  const [menu, setMenu] = useState(false);
  const account = <Link to={session ? '/account' : '/login'} className={nav}>{session ? 'Account' : 'Log in'}</Link>;

  // out of the way while reading down, back on the way up; always there while it has the keyboard
  useEffect(() => {
    const el = header.current!;
    let last = scrollY;
    const show = (yes: boolean) => { el.style.translate = yes ? '' : '0 -140%'; };
    const move = () => { const y = scrollY; if (Math.abs(y - last) < 6) return; show(!on || y < last || y < 200 || el.contains(document.activeElement)); last = y; };
    const focus = () => show(true);
    addEventListener('scroll', move, { passive: true });
    el.addEventListener('focusin', focus);
    return () => { removeEventListener('scroll', move); el.removeEventListener('focusin', focus); show(true); };
  }, [on]);

  useScene(footer, on, el => {
    gsap.from(el.querySelectorAll('[data-letter]'), { yPercent: 110, rotation: i => (i % 2 ? 8 : -8), transformOrigin: '50% 100%', stagger: 0.07, duration: 1.1, ease: 'back.out(1.3)', scrollTrigger: { trigger: el, start: 'top 75%' } });
  });

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus(); }} className="fixed -top-24 left-4 z-50 rounded-xl bg-ink px-4 py-2 text-night focus:top-4">Skip to content</a>
      <header ref={header} className="sticky top-3 z-40 mx-auto mt-3 w-[min(1200px,calc(100%-1.5rem))] transition-[translate] duration-500">
        <div className="flex min-h-15 items-center justify-between gap-4 rounded-full border border-line bg-night/75 pr-2 pl-4 backdrop-blur-md">
          <Link to="/" className="group flex min-h-11 items-center gap-2 text-lg font-bold"><span className="orb transition-transform duration-700 group-hover:rotate-180" aria-hidden="true" />Novella</Link>
          <nav aria-label="Main" className="flex items-center gap-6">
            {sections.map(([to, t]) => <Link key={to} to={to} className={`${nav} max-lg:hidden`}>{t}</Link>)}
            <span className="max-lg:hidden">{account}</span>
            <Link to="/download" className="btn min-h-11! border-sky bg-sky px-4! text-sky-deep sm:px-5! max-[389px]:hidden">Download</Link>
            <button type="button" onClick={() => setMenu(true)} aria-haspopup="dialog" className="-ml-5 min-h-11 rounded-full px-3 sm:px-4 font-bold lg:hidden">Menu</button>
          </nav>
        </div>
      </header>
      {menu && <Menu account={account} onClose={() => setMenu(false)} />}
      <main id="main" tabIndex={-1} className="grow outline-none">{children}</main>
      <footer ref={footer} className="relative z-10 overflow-hidden border-t border-line bg-night pt-14">
        <div className="wrap flex flex-wrap items-baseline justify-between gap-x-10 gap-y-4">
          <p className="max-w-[40ch]">Novella is a student project by Team null, made for people the web wasn’t built for.</p>
          <ul className="flex flex-wrap gap-x-6">
            {legal.map(([to, t]) => <li key={to}><Link to={to} aria-current={path === to ? 'page' : undefined} className={nav}>{t}</Link></li>)}
          </ul>
          <MotionSwitch />
        </div>
        <p className="wrap mt-6 text-muted">© 2026 Team null</p>
        <p aria-hidden="true" className="mt-6 flex justify-center overflow-clip text-[24.5vw] leading-[.78] font-extrabold tracking-[-.055em] select-none">
          {[...'Novella'].map((c, i) => (c === 'o'
            ? <span key={i} data-letter className="mx-[.02em] mt-[.2em] inline-block size-[.55em] rounded-full" style={{ background: 'var(--wheel)', mask: 'radial-gradient(circle, transparent 27%, #000 28%)' }} />
            : <span key={i} data-letter className="inline-block pb-[.06em]" style={{ color: `var(--color-${letterHues[i]})` }}>{c}</span>))}
        </p>
      </footer>
    </div>
  );
}

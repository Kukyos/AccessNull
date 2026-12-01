import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../lib/auth';

const nav = 'inline-flex min-h-11 items-center hover:underline underline-offset-4';

export function Layout({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="absolute -top-20 left-4 z-30 rounded-xl bg-ink px-4 py-2 text-white focus:top-3">Skip to content</a>
      <header className="sticky top-0 z-20 border-b border-line bg-bar">
        <div className="h-[3px]" style={{ background: 'var(--spectrum)' }} />
        <div className="wrap flex min-h-16 items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold"><span className="orb" aria-hidden="true" />Novella</Link>
          <nav aria-label="Main" className="flex items-center gap-5">
            <Link to="/#compare" className={`${nav} max-md:hidden`}>Compare</Link>
            <Link to="/#features" className={`${nav} max-md:hidden`}>Features</Link>
            <Link to="/#pricing" className={`${nav} max-md:hidden`}>Pricing</Link>
            <Link to={session ? '/account' : '/login'} className={nav}>{session ? 'Account' : 'Log in'}</Link>
            <Link to="/download" className="inline-flex min-h-11 items-center rounded-full bg-ink px-4 font-bold text-white hover:bg-accent">Download</Link>
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="grow outline-none">{children}</main>
      <footer className="border-t border-line bg-strip py-10">
        <div className="wrap flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3">
          <p>© 2026 Team null. Novella is a student project.</p>
          <ul className="flex flex-wrap gap-x-6">
            {[['/privacy', 'Privacy'], ['/terms', 'Terms'], ['/refunds', 'Refunds'], ['/contact', 'Contact']].map(([to, t]) => <li key={to}><Link to={to} className={nav}>{t}</Link></li>)}
          </ul>
        </div>
      </footer>
    </div>
  );
}

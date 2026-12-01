import { type FormEvent, type InputHTMLAttributes, type ReactNode, useRef, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { Nova, type NovaState } from '../components/Nova';
import { Goo } from '../components/Goo';
import { callbackUrl, useAuth } from '../lib/auth';
import { gsap, useMotion, useScene } from '../lib/motion';
import { safeNext } from '../lib/safeNext';
import { supabase } from '../lib/supabase';
import type { Rig } from '../nova/chibi.js';

const MIN = 8;

// hands over her eyes: Nova never looks at a password
const hide = [0, 4, 8, 12, 16].map(t => ({ t, pose: 'sitUp', T: 8, hL: [80, 104], hR: [120, 104], front: true, face: 'shut', head: 0 }));

/** The sign-in card. Nova leans on it, listens while you type, and covers her eyes for passwords. */
export function Shell({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  const on = useMotion();
  const ref = useRef<HTMLDivElement>(null);
  const rig = useRef<Rig | null>(null);
  const [state, setState] = useState<NovaState>('');
  useScene(ref, on, el => { gsap.from(el.querySelector('[data-card]'), { y: 70, opacity: 0, duration: 0.9, delay: 0.15, ease: 'power3.out' }); });
  const look = (e: React.FocusEvent | React.ChangeEvent) => {
    const t = e.target as HTMLInputElement, secret = t.type === 'password', typing = t.matches('input, select');
    setState(typing && !secret ? 'listening' : '');
    const r = rig.current;
    if (!r || !on) return;
    if (secret) r.play(hide); else if (r.mode === 'seq') r.play('idle');
  };
  return (
    <div ref={ref} className="wrap grid items-center gap-x-16 gap-y-40 pt-14 pb-28 lg:min-h-[calc(100svh-4.6rem)] lg:grid-cols-[1fr_27rem]">
      <title>{`${title}: Novella`}</title>
      <div>
        <Goo as="h1" hue="violet" text={title} className="display" delay={0.35} />
        {lead && <p className="mt-5 max-w-[36ch] text-xl text-muted">{lead}</p>}
      </div>
      <div data-card className="relative lg:mt-24">
        <Nova delay={500} state={state} onRig={r => { rig.current = r; }} className="absolute bottom-full left-2 w-64 max-sm:w-56" />
        {/* biome-ignore lint: focus and typing only move the drawing */}
        <div onFocus={look} onChange={look as never} onBlur={look} className="relative rounded-card border border-line bg-panel p-7">
          {supabase ? children : <p>Accounts aren’t available right now. You can still <Link className="link" to="/download">download Novella</Link>.</p>}
        </div>
      </div>
    </div>
  );
}

export function Field({ label, hint, ...input }: { label: string; hint?: string; name: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = `f-${input.name}`;
  return (
    <div className="mt-4">
      <label htmlFor={id} className="mb-1 block font-bold">{label}</label>
      <input id={id} className="field" aria-describedby={hint ? `${id}-hint` : undefined} {...input} />
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}

/** A form that shows one error or success message, announced to screen readers. */
export function Form({ action, submit, children }: { action: (f: FormData) => Promise<{ error?: string; done?: string } | void>; submit: string; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ error?: string; done?: string }>({});
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true); setMsg({});
    try { setMsg((await action(data)) ?? {}); } catch { setMsg({ error: 'We couldn’t reach the account service. Check your connection and try again.' }); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={onSubmit}>
      {children}
      <div role="alert">{msg.error && <p className="mt-4 font-bold text-hot">{msg.error}</p>}</div>
      <div role="status">{msg.done && <p className="mt-4 font-bold">{msg.done}</p>}</div>
      <button className="btn btn-primary mt-5 w-full" disabled={busy}>{busy ? 'One moment…' : submit}</button>
    </form>
  );
}

const value = (f: FormData, k: string) => String(f.get(k) ?? '');

/** Supabase's messages, said plainly. Never says whether an email has an account. */
function explain(error: { code?: string; message: string; status?: number }): string {
  switch (error.code) {
    case 'invalid_credentials': return 'That email and password don’t match.';
    case 'email_not_confirmed': return 'Confirm your email first: open the link we sent you.';
    case 'weak_password': return `Choose a stronger password, at least ${MIN} characters.`;
    case 'same_password': return 'That’s already your password. Choose a different one.';
    case 'over_email_send_rate_limit': case 'over_request_rate_limit': return 'Too many tries. Wait a few minutes and try again.';
    case 'email_address_invalid': return 'That email address can’t be used.';
    default: return 'That didn’t work. Please try again.';
  }
}

function Google({ next }: { next: string }) {
  const [error, setError] = useState('');
  async function go() {
    const { error } = await supabase!.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: callbackUrl(next) } });
    if (error) setError(explain(error));
  }
  return (
    <>
      <button type="button" className="btn w-full" onClick={go}>Continue with Google</button>
      <div role="alert">{error && <p className="mt-2 font-bold text-hot">{error}</p>}</div>
      <p className="mt-4 text-center text-sm text-muted">or use your email</p>
    </>
  );
}

function useNext() {
  const [q] = useSearchParams();
  const next = safeNext(q.get('next'));
  return { next, keep: next === '/account' ? '' : `?next=${encodeURIComponent(next)}` };
}

export function Login() {
  const { session } = useAuth();
  const { next, keep } = useNext();
  if (session) return <Navigate to={next} replace />;
  return (
    <Shell title="Log in" lead="Good to hear from you again.">
      <Google next={next} />
      <Form submit="Log in" action={async f => {
        const { error } = await supabase!.auth.signInWithPassword({ email: value(f, 'email').trim(), password: value(f, 'password') });
        if (error) return { error: explain(error) };
      }}>
        <Field label="Email" name="email" type="email" autoComplete="username" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
      </Form>
      <p className="mt-5 flex flex-wrap justify-between gap-3"><Link className="link" to="/forgot-password">Forgot password</Link><Link className="link" to={`/signup${keep}`}>Create account</Link></p>
    </Shell>
  );
}

export function Signup() {
  const { session } = useAuth();
  const { next, keep } = useNext();
  if (session) return <Navigate to={next} replace />;
  return (
    <Shell title="Create account" lead="Optional, and free. Novella works without one.">
      <Google next={next} />
      <Form submit="Create account" action={async f => {
        const { error } = await supabase!.auth.signUp({
          email: value(f, 'email').trim(), password: value(f, 'password'),
          options: { emailRedirectTo: callbackUrl(next), data: { display_name: value(f, 'name').trim() } },
        });
        // An address that already has an account gets the same answer as a new one.
        if (error && error.code !== 'user_already_exists' && error.code !== 'email_exists') return { error: explain(error) };
        return { done: 'Check your email and open the link in this browser to finish. If you already have an account, log in instead.' };
      }}>
        <Field label="Name (optional)" name="name" autoComplete="name" maxLength={60} />
        <Field label="Email" name="email" type="email" autoComplete="username" required />
        <Field label="Password" name="password" type="password" autoComplete="new-password" minLength={MIN} required hint={`At least ${MIN} characters.`} />
      </Form>
      <p className="mt-5">Have an account? <Link className="link" to={`/login${keep}`}>Log in</Link></p>
      <p className="mt-3 text-sm text-muted">By creating an account you agree to the <Link className="link" to="/terms">terms</Link>. See <Link className="link" to="/privacy">privacy</Link>.</p>
    </Shell>
  );
}

export function Forgot() {
  return (
    <Shell title="Reset your password" lead="We’ll email you a link.">
      <Form submit="Send reset link" action={async f => {
        const { error } = await supabase!.auth.resetPasswordForEmail(value(f, 'email').trim(), { redirectTo: callbackUrl('/reset-password') });
        if (error?.code?.startsWith('over_')) return { error: explain(error) };
        return { done: 'If that address has an account, a reset link is on its way. Open it in this browser.' };
      }}>
        <Field label="Email" name="email" type="email" autoComplete="username" required />
      </Form>
      <p className="mt-5"><Link className="link" to="/login">Back to log in</Link></p>
    </Shell>
  );
}

export function Reset() {
  const { session, ready } = useAuth();
  return (
    <Shell title="Choose a new password">
      {!ready ? <p className="mt-4" role="status">One moment…</p> : !session
        ? <p className="mt-4">This link has expired or was opened in another browser. <Link className="link" to="/forgot-password">Send a new one</Link>.</p>
        : <Form submit="Save password" action={async f => {
            const { error } = await supabase!.auth.updateUser({ password: value(f, 'password') });
            return error ? { error: explain(error) } : { done: 'Your password has been changed.' };
          }}>
            <input type="hidden" name="username" autoComplete="username" value={session.user.email ?? ''} readOnly />
            <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={MIN} required hint={`At least ${MIN} characters.`} />
          </Form>}
      {session && <p className="mt-5"><Link className="link" to="/account">Go to your account</Link></p>}
    </Shell>
  );
}

/** Where email links and Google return to. The Supabase client trades the ?code= for a session by itself. */
export function Callback() {
  const { session, ready } = useAuth();
  const { next } = useNext();
  if (session) return <Navigate to={next} replace />;
  return (
    <Shell title="Signing you in">
      {!ready ? <p className="mt-4" role="status">One moment…</p>
        : <p className="mt-4">That link didn’t sign you in. It may have expired, or been opened in a different browser. If you were confirming your email, try <Link className="link" to="/login">logging in</Link>.</p>}
    </Shell>
  );
}

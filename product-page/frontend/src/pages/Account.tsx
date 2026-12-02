import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router';
import { countries, languages, needs } from '../data/countries';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { Field, Form, Shell } from './Auth';

interface Profile { display_name: string | null; date_of_birth: string | null; country: string | null; language: string | null; accessibility: string[] | null }
const columns = 'display_name, date_of_birth, country, language, accessibility';

function Select({ label, name, value, options }: { label: string; name: string; value: string | null; options: readonly (readonly [string, string])[] }) {
  return (
    <div className="mt-4">
      <label htmlFor={`f-${name}`} className="mb-1 block font-bold">{label}</label>
      <select id={`f-${name}`} name={name} className="field" defaultValue={value ?? ''}>
        <option value="">Not set</option>
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </div>
  );
}

const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

export default function Account() {
  const { session, ready } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [plan, setPlan] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const id = session?.user.id;

  useEffect(() => {
    if (!id) return;
    let live = true;
    supabase!.from('profiles').select(columns).eq('id', id).single().then(({ data, error }) => {
      if (!live) return;
      if (error) setFailed(true); else setProfile(data);
    });
    supabase!.from('subscriptions').select('plans(name)').eq('user_id', id).single().then(({ data }) => {
      if (live) setPlan((data?.plans as unknown as { name: string } | null)?.name ?? null);
    });
    return () => { live = false; };
  }, [id]);

  if (supabase && ready && !session) return <Navigate to="/login" replace />;
  return (
    <Shell title="Your account">
      {session && <>
        <p className="break-words">Signed in as <strong>{session.user.email}</strong></p>
        {plan && <p>Plan: <strong>{plan}</strong></p>}
        {failed ? <p role="alert" className="mt-4">We couldn’t load your profile. Reload the page to try again.</p>
          : !profile ? <p role="status" className="mt-4">Loading your profile…</p>
          : <Form submit="Save details" action={async f => {
              const v = (k: string) => String(f.get(k) ?? '').trim() || null;
              const helps = f.getAll('accessibility').map(String);
              const { data, error } = await supabase!.from('profiles')
                .update({ display_name: v('name'), date_of_birth: v('birthday'), country: v('country'), language: v('language'), accessibility: helps.length ? helps : null })
                .eq('id', session.user.id).select('id');
              return error || !data.length ? { error: 'Your details weren’t saved. Please try again.' } : { done: 'Saved.' };
            }}>
              <p className="mt-4 text-muted">All of these are optional.</p>
              <Field label="Name" name="name" autoComplete="name" maxLength={60} defaultValue={profile.display_name ?? ''} />
              <Field label="Date of birth" name="birthday" type="date" autoComplete="bday" min="1900-01-01" max={today()} defaultValue={profile.date_of_birth ?? ''} />
              <Select label="Country" name="country" value={profile.country} options={countries} />
              <Select label="Language for Nova" name="language" value={profile.language} options={languages} />
              <fieldset className="mt-4">
                <legend className="mb-1 font-bold">What helps you</legend>
                <p className="mb-2 text-sm text-muted">Stays private: Novella only uses it to set Nova up when you sign in on a new computer, and her AI never sees it.</p>
                {needs.map(([v, t]) => (
                  <label key={v} className="flex min-h-11 items-center gap-3"><input type="checkbox" name="accessibility" value={v} defaultChecked={profile.accessibility?.includes(v)} className="size-5" />{t}</label>
                ))}
              </fieldset>
            </Form>}
        <p className="mt-6 text-muted">Sign in to Novella with this account (Settings → Account) and your Nova and look settings and bookmarks follow you to any computer.</p>
        <p className="mt-4"><Link className="btn w-full" to="/download">Download Novella</Link></p>
        <button type="button" className="link mt-5 min-h-11" onClick={() => supabase!.auth.signOut({ scope: 'local' })}>Sign out</button>
      </>}
    </Shell>
  );
}

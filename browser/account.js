// Novella accounts: the same Supabase account as the product site (product-page/backend), signed in here.
// Optional: signed out, Novella works exactly as before. Private by construction:
// - the session lives in account.bin, sealed with the OS (safeStorage), never in the settings store, which websites can read
// - the status (email, name, plan) goes only to the shell and Novella's own pages (main.js accountTell), never to websites or the model
// - what follows the account: an allow-list of Nova and look settings (user_settings), bookmarks, the profile.
//   Voice print, saved logins, spending and health, history, phone and guardian never leave this computer.
// - accessibility needs only pick defaults here, on a fresh setup; they are never sent to the AI
import http from 'node:http';

// the settings that follow the account. Not wallImage (up to 4 MB), not the voice print, not anything personal
export const SYNCED = ['name', 'personality', 'rate', 'voiceId', 'wake', 'talkMode', 'narrate', 'announce', 'notes', 'avatar', 'look', 'theme', 'accent', 'customTheme', 'vibe',
  'tabLayout', 'sidebar', 'bmbar', 'startup', 'startupUrl', 'search', 'showMarks', 'skillsOff', 'keepDays'];
const PROFILE_KEYS = ['userName', 'lang']; // kept in profiles, which the site edits too
export const LANGS = ['en-IN', 'hi-IN', 'ta-IN', 'kn-IN', 'te-IN'];
export const NEEDS = ['blind', 'low_vision', 'limited_hands', 'hard_of_hearing', 'speech', 'memory_focus']; // same list as the database check

export const pickSynced = local => Object.fromEntries(SYNCED.filter(k => local[k] !== undefined && local[k] !== null).map(k => [k, local[k]]));
// only what the cloud row may set here: an allow-listed key, never anything else that turned up in the row
export const fromCloud = settings => Object.fromEntries(Object.entries(settings && typeof settings === 'object' ? settings : {}).filter(([k]) => SYNCED.includes(k)));

const cut = (s, n) => String(s ?? '').slice(0, n);
export function cleanBookmarks(list) {
  const seen = new Set(), out = [];
  for (const b of Array.isArray(list) ? list : []) {
    const url = String(b?.url || '');
    if (!/^https?:\/\//i.test(url) || url.length > 2048 || seen.has(url)) continue;
    seen.add(url);
    out.push({ url, title: cut(b.title || url, 300), ...(b.folder && { folder: cut(b.folder, 100) }), t: +b.t || Date.now() });
  }
  return out;
}

// One bookmarks sync: the list here, every cloud row (deleted ones included) and what both agreed on last time (null: first time).
// A bookmark removed on one computer is removed on the others; one added here since the last sync is kept even if the cloud deleted it before.
export function reconcile(local, rows, snapshot) {
  const known = snapshot ? new Map(snapshot.map(b => [b.url, b])) : null;
  const live = new Map(), dead = new Set();
  for (const r of rows || []) (r.deleted_at ? dead.add(r.url) : live.set(r.url, r));
  const list = [], upserts = [], tombstones = [];
  const here = new Map(cleanBookmarks(local).map(b => [b.url, b]));
  for (const b of here.values()) {
    const was = known?.get(b.url), r = live.get(b.url);
    if (dead.has(b.url) && was) continue; // deleted on another computer
    let mine = b;
    // renamed elsewhere, untouched here: take the cloud's name
    if (r && was && (b.title === was.title && (b.folder || '') === (was.folder || '')) && (r.title !== b.title || (r.folder || '') !== (b.folder || '')))
      mine = { ...b, title: r.title || b.url, ...(r.folder ? { folder: r.folder } : { folder: undefined }) };
    if (!mine.folder) delete mine.folder;
    list.push(mine);
    if (!r || r.title !== mine.title || (r.folder || '') !== (mine.folder || '')) upserts.push(mine);
  }
  for (const r of live.values()) {
    if (here.has(r.url)) continue;
    if (known?.has(r.url)) { tombstones.push(r.url); continue; } // deleted here since the last sync
    list.push({ url: r.url, title: r.title || r.url, ...(r.folder && { folder: r.folder }), t: Date.parse(r.created_at) || Date.now() });
  }
  return { list, upserts, tombstones };
}

// defaults a fresh setup takes from the user's accessibility needs; only keys not chosen yet
export function needsDefaults(needs, local) {
  const out = {}, n = new Set(needs || []);
  if (n.has('blind') || n.has('low_vision')) { if (local.narrate === undefined) out.narrate = 'on'; if (local.announce === undefined) out.announce = 'on'; }
  if (n.has('limited_hands') && local.talkMode === undefined) out.talkMode = 'open';
  return out;
}

// Supabase's messages, said plainly (the same words as the site's explain()). Never says whether an email has an account.
export function explain(error) {
  switch (error?.code) {
    case 'invalid_credentials': return 'That email and password don’t match.';
    case 'email_not_confirmed': return 'Confirm your email first: open the link we sent you.';
    case 'over_email_send_rate_limit': case 'over_request_rate_limit': return 'Too many tries. Wait a few minutes and try again.';
    case 'email_address_invalid': return 'That email address can’t be used.';
    default: return /fetch|network|ENOTFOUND|ECONN/i.test(error?.message || '') ? 'I couldn’t reach the account service. Check your connection and try again.' : 'That didn’t work. Please try again.';
  }
}

// dirty / profDirty: the user changed a synced setting here since the last push. No clocks are compared: this computer's and the server's can disagree
const EMPTY = () => ({ auth: {}, user: null, settingsAt: null, profAt: null, dirty: false, profDirty: false, snapshot: null, lastSync: 0, needs: null });

/**
 * make({ config: {url, key, site}, createClient, file, seal, open, canSeal, readSealed, writeSealed,
 *        local: () => areas.local, setLocal: obj => Promise, openExternal, tell: status => void, fetch, log })
 */
export function make(o) {
  const log = o.log || (() => {});
  const available = !!(o.config?.url && o.config?.key && o.createClient);
  // read in start(), once the app is ready: safeStorage can't open anything before that
  let state = EMPTY(), unreadable = false, loaded = false;
  const save = () => {
    if (!loaded) return;
    if (!o.canSeal()) { log('account: cannot encrypt, session kept in memory only'); return; }
    try { o.writeSealed(o.file(), o.seal(JSON.stringify(state)), { unreadable }); unreadable = false; } catch (e) { log('account: not saved', e.message); }
  };
  // supabase-js keeps its session (and the PKCE verifier during a Google sign-in) here, inside account.bin
  const storage = {
    getItem: k => state.auth[k] ?? null,
    setItem: (k, v) => { state.auth[k] = v; save(); },
    removeItem: k => { delete state.auth[k]; save(); },
  };
  let sb = null; // made in start(): the client reads its saved session as soon as it exists

  let session = null, plan = null, busy = '', error = '', applying = false, pushTimer = null, pullTimer = null, signing = null, syncing = null;
  const on = k => (o.local()[k] ?? 'on') !== 'off';
  const status = () => ({
    available, signedIn: !!session, email: session?.user?.email || '', name: o.local().userName || '', plan,
    needs: state.needs || [], syncSettings: on('syncSettings'), syncBookmarks: on('syncBookmarks'), lastSync: state.lastSync || 0, busy, error,
    site: o.config?.site || '',
  });
  const tell = () => { try { o.tell(status()); } catch {} };
  // our own writes into the settings store must not count as the user changing something
  const apply = async obj => { if (!Object.keys(obj).length) return; applying = true; try { await o.setLocal(obj); } finally { applying = false; } };

  async function loadPlan() {
    const { data } = await sb.from('subscriptions').select('plans(name)').eq('user_id', session.user.id).maybeSingle();
    plan = data?.plans?.name || null;
  }

  // ---------- settings and profile ----------
  async function syncSettings(first) {
    const uid = session.user.id;
    const [{ data: row, error: e1 }, { data: prof, error: e2 }] = await Promise.all([
      sb.from('user_settings').select('settings, updated_at').eq('user_id', uid).maybeSingle(),
      sb.from('profiles').select('display_name, language, accessibility, updated_at').eq('id', uid).maybeSingle(),
    ]);
    if (e1 || e2) throw e1 || e2;
    const L = o.local(), cloud = fromCloud(row?.settings);
    state.needs = (prof?.accessibility || []).filter(x => NEEDS.includes(x));
    // a change made here since the last push goes up (the latest sync wins); otherwise a cloud that moved comes down
    if (!Object.keys(cloud).length || state.dirty) await pushSettings();
    else if (row?.updated_at !== state.settingsAt) { await apply(cloud); state.settingsAt = row.updated_at; }
    // name and language live in the profile (the site edits them too)
    const fromProf = {};
    // first sign-in here: what this computer knows fills the profile's empty fields; the account's own values win
    const fill = first ? { ...(!prof?.display_name && cut(L.userName, 60).trim() && { display_name: cut(L.userName, 60).trim() }), ...(!prof?.language && LANGS.includes(L.lang) && { language: L.lang }) } : {};
    let take = !!prof && prof.updated_at !== state.profAt;
    if (state.profDirty) { await pushProfile(); take = false; }
    else if (prof && Object.keys(fill).length) { await pushProfile(fill); Object.assign(prof, fill, { updated_at: state.profAt }); take = true; }
    if (take) {
      if (prof.display_name && prof.display_name !== L.userName) fromProf.userName = prof.display_name.slice(0, 30);
      if (prof.language && LANGS.includes(prof.language) && prof.language !== L.lang) fromProf.lang = prof.language;
      state.profAt = prof.updated_at ?? null;
    }
    if (first) Object.assign(fromProf, needsDefaults(state.needs, { ...L, ...cloud }));
    await apply(fromProf);
  }
  async function pushSettings() {
    const { data, error: e } = await sb.from('user_settings').upsert({ user_id: session.user.id, settings: pickSynced(o.local()) }, { onConflict: 'user_id' }).select('updated_at').single();
    if (e) throw e;
    state.settingsAt = data.updated_at; state.dirty = false;
  }
  async function pushProfile(only) {
    const L = o.local(), patch = only || { display_name: cut(L.userName, 60).trim() || null };
    if (!only && LANGS.includes(L.lang)) patch.language = L.lang;
    const { data, error: e } = await sb.from('profiles').update(patch).eq('id', session.user.id).select('updated_at');
    if (e) throw e;
    state.profAt = data?.[0]?.updated_at ?? null; state.profDirty = false;
  }

  // ---------- bookmarks ----------
  async function syncBookmarks() {
    const uid = session.user.id;
    const { data: rows, error: e } = await sb.from('bookmarks').select('url, title, folder, created_at, updated_at, deleted_at').eq('user_id', uid);
    if (e) throw e;
    const { list, upserts, tombstones } = reconcile(o.local().bookmarks || [], rows, state.snapshot);
    const now = new Date().toISOString();
    const send = [
      ...upserts.map(b => ({ user_id: uid, url: b.url, title: b.title, folder: b.folder || null, deleted_at: null })),
      ...tombstones.map(url => ({ user_id: uid, url, title: rows.find(r => r.url === url)?.title || null, folder: null, deleted_at: now })),
    ];
    for (let i = 0; i < send.length; i += 200) {
      const { error: e2 } = await sb.from('bookmarks').upsert(send.slice(i, i + 200), { onConflict: 'user_id,url' });
      if (e2) throw e2;
    }
    const before = JSON.stringify(cleanBookmarks(o.local().bookmarks || []));
    if (JSON.stringify(list) !== before) await apply({ bookmarks: list });
    state.snapshot = list.map(({ url, title, folder }) => ({ url, title, ...(folder && { folder }) }));
  }

  // one sync at a time; a second ask while one runs waits for it, then runs once more
  async function sync({ first = false } = {}) {
    if (!session) return { ok: false, text: 'Sign in first.' };
    if (syncing) { await syncing.catch(() => {}); if (!session) return { ok: false }; }
    syncing = (async () => {
      busy = 'sync'; error = ''; tell();
      try {
        if (on('syncSettings')) await syncSettings(first);
        if (on('syncBookmarks')) await syncBookmarks();
        await loadPlan().catch(() => {});
        state.lastSync = Date.now(); save();
        return { ok: true };
      } catch (e) { log('account: sync failed', e?.code || e?.message); error = 'Couldn’t sync just now. I’ll try again later.'; return { ok: false, text: error }; }
      finally { busy = ''; tell(); }
    })();
    try { return await syncing; } finally { syncing = null; }
  }

  async function started(s, how) {
    const prev = state.user;
    session = s;
    if (prev !== s.user.id) Object.assign(state, { user: s.user.id, settingsAt: null, profAt: null, dirty: false, profDirty: false, snapshot: null, lastSync: 0, needs: null }); // another account: start its sync afresh
    save();
    log('account: signed in', how);
    await sync({ first: prev !== s.user.id });
    clearInterval(pullTimer); pullTimer = setInterval(() => sync(), 10 * 60000); pullTimer.unref?.();
  }

  // ---------- signing in and out ----------
  async function signIn(email, password) {
    if (!sb) return { ok: false, text: 'Accounts aren’t available right now.' };
    if (!email || !password) return { ok: false, text: 'Type your email and password.' };
    busy = 'signin'; error = ''; tell();
    try {
      const { data, error: e } = await sb.auth.signInWithPassword({ email: String(email).trim(), password: String(password) });
      if (e) return { ok: false, text: explain(e) };
      await started(data.session, 'password');
      return { ok: true };
    } catch (e) { return { ok: false, text: explain(e) }; }
    finally { busy = ''; tell(); }
  }

  // Google turns away embedded browsers, so this opens the computer's own browser and waits on 127.0.0.1 for the answer
  async function google() {
    if (!sb) return { ok: false, text: 'Accounts aren’t available right now.' };
    signing?.cancel();
    let done, fail; const code = new Promise((ok, no) => { done = ok; fail = no; }); code.catch(() => {});
    const server = http.createServer((q, r) => {
      const u = new URL(q.url, 'http://127.0.0.1');
      if (u.pathname !== '/callback') { r.writeHead(404); return r.end(); }
      const c = u.searchParams.get('code');
      r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });
      r.end(`<!doctype html><title>${c ? 'Signed in' : 'Not signed in'}</title><body style="font:20px system-ui;margin:15vh auto;max-width:34ch"><h1>${c ? 'Signed in to Novella.' : 'Not signed in.'}</h1><p>You can close this tab and go back to Novella.</p>`);
      if (c) done(c); else fail(new Error(u.searchParams.get('error_description') || 'not allowed'));
    });
    await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); });
    const timer = setTimeout(() => fail(new Error('timeout')), 5 * 60000);
    signing = { cancel: () => fail(new Error('cancelled')) };
    busy = 'google'; error = ''; tell();
    try {
      const { data, error: e } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `http://127.0.0.1:${server.address().port}/callback`, skipBrowserRedirect: true } });
      if (e || !data?.url) return { ok: false, text: explain(e) };
      await o.openExternal(data.url);
      const { data: x, error: e2 } = await sb.auth.exchangeCodeForSession(await code);
      if (e2) return { ok: false, text: explain(e2) };
      await started(x.session, 'google');
      return { ok: true };
    } catch (e) {
      return { ok: false, text: e.message === 'timeout' ? 'The Google sign-in took too long. Try again.' : e.message === 'cancelled' ? 'Sign-in stopped.' : 'Google didn’t sign you in. Try again.' };
    } finally { clearTimeout(timer); signing = null; busy = ''; server.close(); server.closeAllConnections?.(); tell(); }
  }
  const cancel = () => { signing?.cancel(); return { ok: true }; };

  async function signOut() {
    clearInterval(pullTimer); clearTimeout(pushTimer);
    try { await sb?.auth.signOut({ scope: 'local' }); } catch {}
    session = null; plan = null; state = EMPTY(); save(); // what's on this computer (settings, bookmarks) stays
    tell();
    return { ok: true };
  }

  // ---------- the profile, for nova://account ----------
  async function profile() {
    if (!session) return null;
    const { data, error: e } = await sb.from('profiles').select('display_name, date_of_birth, country, language, accessibility').eq('id', session.user.id).maybeSingle();
    return e ? null : data;
  }
  async function saveProfile(p = {}) {
    if (!session) return { ok: false, text: 'Sign in first.' };
    const v = k => (String(p[k] ?? '').trim() || null);
    const patch = {
      display_name: v('display_name') && cut(v('display_name'), 60), date_of_birth: /^\d{4}-\d{2}-\d{2}$/.test(v('date_of_birth') || '') ? v('date_of_birth') : null,
      country: /^[A-Z]{2}$/.test(v('country') || '') ? v('country') : null, language: LANGS.includes(p.language) ? p.language : null,
      accessibility: (Array.isArray(p.accessibility) ? p.accessibility : []).filter(x => NEEDS.includes(x)),
    };
    if (!patch.accessibility.length) patch.accessibility = null;
    const { data, error: e } = await sb.from('profiles').update(patch).eq('id', session.user.id).select('id');
    if (e || !data?.length) return { ok: false, text: 'Your details weren’t saved. Please try again.' };
    state.needs = patch.accessibility || []; save();
    await apply({ ...(patch.display_name && { userName: patch.display_name.slice(0, 30) }), ...(patch.language && { lang: patch.language }) });
    tell();
    return { ok: true, text: 'Saved.' };
  }

  // the settings store changed: if it was the user (not a sync) and it's a key that follows the account, send it up shortly
  function changed(changes, area) {
    if (area !== 'local' || applying) return;
    const ks = Object.keys(changes);
    if (ks.some(k => k === 'syncSettings' || k === 'syncBookmarks')) tell();
    const settings = ks.some(k => SYNCED.includes(k)), prof = ks.some(k => PROFILE_KEYS.includes(k)), marks = ks.includes('bookmarks');
    if (!settings && !prof && !marks) return;
    if (settings) state.dirty = true;
    if (prof) state.profDirty = true;
    if (settings || prof) save();
    if (!session) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => sync(), 2000); pushTimer.unref?.();
  }

  async function start() {
    try { const r = o.readSealed(o.file(), b => o.open(b)); unreadable = r.unreadable; if (r.data) state = { ...EMPTY(), ...r.data }; } catch {}
    loaded = true;
    if (!available) return tell();
    sb = o.createClient(o.config.url, o.config.key, {
      auth: { flowType: 'pkce', storage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
      global: o.fetch ? { fetch: o.fetch } : undefined,
    });
    sb.auth.onAuthStateChange((ev, s) => {
      if (ev === 'SIGNED_OUT' && session) { session = null; plan = null; tell(); } // refresh refused (password changed, account deleted)
      else if (s && session) session = s;
    });
    try {
      const { data } = await sb.auth.getSession();
      if (data?.session) { session = data.session; tell(); await started(data.session, 'saved'); } else tell();
    } catch (e) { log('account: start', e?.message); tell(); }
  }

  return { start, status, signIn, google, cancel, signOut, sync, profile, saveProfile, changed, get signedIn() { return !!session; } };
}

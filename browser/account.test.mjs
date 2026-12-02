// node account.test.mjs: accounts and sync (account.js), without Electron or the network: a fake Supabase in memory
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { make, pickSynced, fromCloud, reconcile, cleanBookmarks, needsDefaults, explain, SYNCED } from './account.js';
import { readSealed, writeSealed } from './safefile.js';
let bad = 0;
const check = (name, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- the pure parts ----------
check('allow-list only', pickSynced({ theme: 'day', voicePrint: [1], wallImage: 'data:', userName: 'A', phone: '1', rate: '1.2', name: null }), { rate: '1.2', theme: 'day' });
check('cloud keys outside the list are ignored', fromCloud({ theme: 'street', guardian: { phone: 'x' }, setupDone: true }), { theme: 'street' });
check('nothing secret is synced', SYNCED.filter(k => /voicePrint|guardian|phone|vault|history|wallImage|transcript|prefs/.test(k)), []);
check('clean: http only, deduped, cut', cleanBookmarks([{ url: 'javascript:alert(1)' }, { url: 'https://a.test', title: 'A', t: 1 }, { url: 'https://a.test', title: 'dup' }, { url: 'https://b.test', title: 'x'.repeat(400), t: 2 }]).map(b => [b.url, b.title.length]), [['https://a.test', 1], ['https://b.test', 300]]);

const row = (url, title, extra = {}) => ({ url, title, folder: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', deleted_at: null, ...extra });
const A = { url: 'https://a.test', title: 'A', t: 1 }, B = { url: 'https://b.test', title: 'B', t: 2 }, C = { url: 'https://c.test', title: 'C', t: 3 };
let r = reconcile([A, B], [row(C.url, 'C')], null);
check('first sync: union', [r.list.map(b => b.url), r.upserts.map(b => b.url), r.tombstones], [[A.url, B.url, C.url], [A.url, B.url], []]);
const snap = [A, B, C].map(({ url, title }) => ({ url, title }));
r = reconcile([A, C], [row(A.url, 'A'), row(B.url, 'B'), row(C.url, 'C')], snap);
check('deleted here: tombstone, not re-added', [r.list.map(b => b.url), r.tombstones], [[A.url, C.url], [B.url]]);
r = reconcile([A, B, C], [row(A.url, 'A'), row(B.url, 'B', { deleted_at: '2026-12-02T00:00:00Z' }), row(C.url, 'C')], snap);
check('deleted elsewhere: removed here', [r.list.map(b => b.url), r.upserts, r.tombstones], [[A.url, C.url], [], []]);
r = reconcile([A, B], [row(A.url, 'A'), row(B.url, 'B', { deleted_at: '2026-12-02T00:00:00Z' })], [{ url: A.url, title: 'A' }]);
check('added here after a delete elsewhere: kept and revived', [r.list.map(b => b.url), r.upserts.map(b => b.url)], [[A.url, B.url], [B.url]]);
r = reconcile([A], [row(A.url, 'Renamed')], [{ url: A.url, title: 'A' }]);
check('renamed elsewhere: taken', [r.list[0].title, r.upserts], ['Renamed', []]);
r = reconcile([{ ...A, title: 'Mine' }], [row(A.url, 'A')], [{ url: A.url, title: 'A' }]);
check('renamed here: sent', [r.list[0].title, r.upserts.map(b => b.title)], ['Mine', ['Mine']]);

check('needs: blind', needsDefaults(['blind'], {}), { narrate: 'on', announce: 'on' });
check('needs: never over a choice', needsDefaults(['blind', 'limited_hands'], { narrate: 'off', talkMode: 'hold' }), { announce: 'on' });
check('needs: none', needsDefaults(null, {}), {});
check('explain: no account hint', explain({ code: 'invalid_credentials' }), 'That email and password don’t match.');
check('explain: offline', explain({ message: 'fetch failed' }), 'I couldn’t reach the account service. Check your connection and try again.');

// ---------- a fake Supabase: auth plus the three tables, enough for account.js ----------
function fakeCloud() {
  const db = { user_settings: [], profiles: [], bookmarks: [], subscriptions: [] };
  let clock = Date.parse('2026-12-02T10:00:00Z');
  const ts = () => new Date(clock += 1000).toISOString();
  const cloud = { db, users: { 'a@test.dev': { id: 'u1', password: 'right-pass' } }, calls: [] };
  cloud.createClient = (_url, _key, opts) => {
    const store = opts.auth.storage, KEY = 'sb-session';
    let listeners = [];
    const auth = {
      async getSession() { const s = store.getItem(KEY); return { data: { session: s ? JSON.parse(s) : null } }; },
      async signInWithPassword({ email, password }) {
        const u = cloud.users[email];
        if (!u || u.password !== password) return { data: {}, error: { code: 'invalid_credentials', message: 'x' } };
        const session = { access_token: 't', user: { id: u.id, email } };
        store.setItem(KEY, JSON.stringify(session)); listeners.forEach(f => f('SIGNED_IN', session));
        return { data: { session } };
      },
      async signOut() { store.removeItem(KEY); listeners.forEach(f => f('SIGNED_OUT', null)); return {}; },
      onAuthStateChange(f) { listeners.push(f); return { data: { subscription: { unsubscribe() { listeners = listeners.filter(x => x !== f); } } } }; },
      async signInWithOAuth() { return { data: {}, error: { code: 'x', message: 'x' } }; },
    };
    const from = table => {
      let rows = () => db[table], filters = [], op = 'select', payload = null, conflict = '';
      const match = x => filters.every(([k, v]) => x[k] === v);
      const q = {
        select() { return q; }, eq(k, v) { filters.push([k, v]); return q; },
        upsert(p, o) { op = 'upsert'; payload = [].concat(p); conflict = o.onConflict.split(','); return q; },
        update(p) { op = 'update'; payload = p; return q; },
        run() {
          cloud.calls.push([table, op]);
          if (op === 'upsert') {
            const out = [];
            for (const p of payload) {
              let x = db[table].find(y => conflict.every(k => y[k] === p[k]));
              if (!x) { x = { created_at: ts() }; db[table].push(x); }
              Object.assign(x, p, { updated_at: ts() }); out.push(x);
            }
            return { data: out };
          }
          if (op === 'update') { const out = db[table].filter(match); for (const x of out) Object.assign(x, payload, { updated_at: ts() }); return { data: out }; }
          if (table === 'subscriptions') return { data: rows().filter(match).map(() => ({ plans: { name: 'Free alpha' } })) };
          return { data: structuredClone(rows().filter(match)) };
        },
        async maybeSingle() { const r = q.run(); return { data: r.data[0] || null }; },
        async single() { const r = q.run(); return { data: r.data[0] || null }; },
        then(ok, no) { return Promise.resolve(q.run()).then(ok, no); },
      };
      return q;
    };
    return { auth, from };
  };
  db.profiles.push({ id: 'u1', display_name: null, language: null, accessibility: null, updated_at: '2026-12-01T00:00:00Z' });
  db.user_settings.push({ user_id: 'u1', settings: {}, updated_at: '2026-12-01T00:00:00Z' });
  db.subscriptions.push({ user_id: 'u1' });
  return cloud;
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'novella-acct-'));
process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
const x = b => Buffer.from(b).map(v => v ^ 0x5a);
function computer(cloud, name, local) {
  const told = [], listeners = [];
  const file = path.join(dir, name + '.bin');
  const setLocal = async obj => { const changes = {}; for (const [k, v] of Object.entries(obj)) { changes[k] = { newValue: v }; local[k] = structuredClone(v); } for (const f of listeners) f(changes, 'local'); };
  const acc = make({ config: { url: 'https://x.test', key: 'sb_publishable_test', site: 'https://site.test' }, createClient: cloud.createClient, file: () => file,
    seal: s => x(Buffer.from(s)), open: b => x(b).toString(), canSeal: () => true, readSealed, writeSealed, local: () => local, setLocal, openExternal: async () => {}, tell: s => told.push(s) });
  listeners.push((c, n) => acc.changed(c, n));
  return { acc, local, told, file, setLocal };
}

const cloud = fakeCloud();
const one = computer(cloud, 'one', { theme: 'street', rate: '1.2', userName: 'Ann', lang: 'hi-IN', bookmarks: [A, B], voicePrint: [0.1, 0.2], phone: '+911234' });
await one.acc.start();
check('signed out at start', [one.acc.status().signedIn, one.acc.status().available], [false, true]);
check('wrong password', (await one.acc.signIn('a@test.dev', 'nope')).text, 'That email and password don’t match.');
check('right password', (await one.acc.signIn('a@test.dev', 'right-pass')).ok, true);
check('status', [one.acc.status().signedIn, one.acc.status().email, one.acc.status().plan], [true, 'a@test.dev', 'Free alpha']);
check('first computer uploads its settings', cloud.db.user_settings[0].settings, { rate: '1.2', theme: 'street' });
check('profile gets name and language', [cloud.db.profiles[0].display_name, cloud.db.profiles[0].language], ['Ann', 'hi-IN']);
check('bookmarks uploaded', cloud.db.bookmarks.map(b => b.url).sort(), [A.url, B.url]);
const raw = fs.readFileSync(one.file, 'latin1');
check('session sealed on disk', [raw.includes('access_token'), fs.existsSync(one.file)], [false, true]);
check('nothing private went up', JSON.stringify(cloud.db).match(/voicePrint|\+911234/), null);

// a second computer, fresh: takes the cloud's settings and bookmarks
const two = computer(cloud, 'two', { theme: 'mono', bookmarks: [C] });
await two.acc.start();
await two.acc.signIn('a@test.dev', 'right-pass');
check('second computer takes the cloud', [two.local.theme, two.local.rate, two.local.userName, two.local.lang], ['street', '1.2', 'Ann', 'hi-IN']);
check('bookmarks merged', two.local.bookmarks.map(b => b.url).sort(), [A.url, B.url, C.url]);

// a change on two reaches one
await two.setLocal({ theme: 'day', bookmarks: two.local.bookmarks.filter(b => b.url !== A.url) });
await sleep(2300);
check('change pushed', cloud.db.user_settings[0].settings.theme, 'day');
check('delete pushed as a tombstone', !!cloud.db.bookmarks.find(b => b.url === A.url).deleted_at, true);
await one.acc.sync();
check('one follows', [one.local.theme, one.local.bookmarks.map(b => b.url).sort()], ['day', [B.url, C.url]]);
check('our own writes do not bounce back as changes', cloud.calls.filter(([t, o]) => t === 'user_settings' && o === 'upsert').length, 2);

// the saved sign-in comes back after a restart
const again = computer(cloud, 'one', one.local);
await again.acc.start();
check('restart: still signed in', again.acc.status().signedIn, true);

// profile save from nova://account
check('profile save', (await again.acc.saveProfile({ display_name: 'Ann B', language: 'ta-IN', country: 'IN', date_of_birth: '1990-05-01', accessibility: ['blind', 'wizard'] })).ok, true);
check('profile stored, unknown need dropped', [cloud.db.profiles[0].display_name, cloud.db.profiles[0].accessibility, again.local.userName, again.local.lang], ['Ann B', ['blind'], 'Ann B', 'ta-IN']);

// a fresh third computer takes defaults from the needs, only where nothing was chosen
const three = computer(cloud, 'three', { talkMode: 'hold' });
await three.acc.start(); await three.acc.signIn('a@test.dev', 'right-pass');
check('needs set defaults on a fresh computer', [three.local.narrate, three.local.announce, three.local.talkMode], ['on', 'on', 'hold']);

// sync off: nothing moves
await three.setLocal({ syncSettings: 'off', syncBookmarks: 'off' });
const before = cloud.calls.length;
await three.setLocal({ theme: 'classic' }); await sleep(2300);
check('sync off: nothing sent', cloud.calls.slice(before).filter(([t, o]) => o !== 'select').length, 0);

// signing out keeps what's here and forgets the session
check('sign out', (await again.acc.signOut()).ok, true);
check('signed out keeps local data', [again.acc.status().signedIn, again.local.theme, again.local.bookmarks.length > 0], [false, 'day', true]);
const after = computer(cloud, 'one', again.local); await after.acc.start();
check('signed out stays out after restart', after.acc.status().signedIn, false);

// no config: accounts aren't available, nothing breaks
const none = make({ config: {}, createClient: null, file: () => path.join(dir, 'none.bin'), seal: s => s, open: b => b, canSeal: () => true, readSealed, writeSealed, local: () => ({}), setLocal: async () => {}, openExternal: async () => {}, tell: () => {} });
await none.start();
check('no config', [none.status().available, (await none.signIn('a', 'b')).ok], [false, false]);

for (const c of [one, two, three, again, after]) await c.acc.signOut().catch(() => {});
console.log(bad ? `${bad} failed` : 'account ok');
process.exit(bad ? 1 : 0);

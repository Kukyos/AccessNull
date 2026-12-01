// Saved logins. Private by construction:
// - the file is encrypted with the OS (safeStorage: DPAPI on Windows, Keychain on macOS, the keyring on Linux), separate from Nova's storage, which is broadcast to pages
// - usernames and passwords never leave this module: the planner, the transcript, the logs and her voice get only the site name
//   (boxes it fills are marked data-nova-secret, so Nova's page reading shows them as "(filled, hidden)")
// - a login fills only into a tab whose origin is exactly the one it was saved from, and only after a spoken yes
// ponytail: "yes" is consent, not identity. Voice identification will gate this later.
import { app, safeStorage } from 'electron';
import path from 'node:path';
import { readSealed, writeSealed } from './safefile.js';

const FILE = () => path.join(app.getPath('userData'), 'vault.bin');
const offers = new Map(); // origin → { username, password, t }: a login the user just typed themselves, waiting for "save it?"
const site = origin => { try { return new URL(origin).hostname.replace(/^www\./, ''); } catch { return 'this site'; } };
const originOf = url => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.origin : ''; } catch { return ''; } };

let unreadable = false; // the file is there but would not open: kept aside before anything new is written
function read() {
  const r = readSealed(FILE(), b => safeStorage.decryptString(b));
  unreadable = r.unreadable;
  return r.data || {};
}
function write(all) {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('this computer cannot encrypt saved logins');
  writeSealed(FILE(), safeStorage.encryptString(JSON.stringify(all)), { unreadable });
  unreadable = false;
}

export const has = url => !!read()[originOf(url)];
export const sites = () => Object.keys(read()).map(site);

// the page saw the user submit a login form they typed themselves; askUser is Nova's spoken yes/no
export async function offer(url, username, password, askUser) {
  const origin = originOf(url);
  if (!origin || !password || !askUser) return;
  const saved = read()[origin];
  if (saved && saved.username === username && saved.password === password) return;
  if (offers.has(origin)) return; // the same sign-in seen twice (Enter, then submit)
  offers.set(origin, { username: String(username || ''), password: String(password), t: Date.now() });
  const ok = await askUser(`Should I save your login for ${site(origin)}, so I can sign you in next time?`);
  const o = offers.get(origin); offers.delete(origin);
  if (ok && o && Date.now() - o.t < 5 * 60e3) { const all = read(); all[origin] = { username: o.username, password: o.password, saved: Date.now() }; write(all); }
}

// fill the saved login into this tab's sign-in form; returns what the planner may know (never the values)
export async function fill(wc) {
  const origin = originOf(wc.getURL()), login = read()[origin];
  if (!login) return { ok: false, error: `no saved login for ${site(origin)}. The user has to type it once, then I offer to save it` };
  // its own isolated world: the page's scripts can't wrap the setters we use (they still get the values, as with any login)
  const n = await wc.executeJavaScriptInIsolatedWorld(1041, [{ code: `(() => {
    const L = ${JSON.stringify(login)};
    const vis = e => e.offsetParent !== null && !e.disabled;
    const pw = [...document.querySelectorAll('input[type=password]')].find(vis);
    const scope = pw?.form || document;
    const user = [...scope.querySelectorAll('input[autocomplete=username], input[type=email], input[type=text], input:not([type])')].filter(vis)
      .find(e => !pw || (e.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING));
    const set = (e, v) => { e.dataset.novaSecret = '1'; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
    let n = 0;
    if (user && L.username) { set(user, L.username); n++; }
    if (pw) { set(pw, L.password); n++; }
    return n;
  })()` }]);
  return n ? { ok: true, did: `filled the saved login for ${site(origin)}${n === 1 ? ' (one box: if a password box comes next, sign in again there)' : ''}; now press its Sign in button` }
    : { ok: false, error: 'no sign-in boxes on this page' };
}

export function forget(name = '') {
  // exactly the site named: its address, a site under it, or its name on its own ("netflix"). Never a part of another's ("x.com" in netflix.com)
  const all = read(), q = String(name).trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#].*$/, '').replace(/^www\./, '');
  const hit = s => s === q || (q.includes('.') ? /[^.]\.[^.]/.test(q) && s.endsWith('.' + q) : s.split('.').slice(0, -1).includes(q));
  const gone = Object.keys(all).filter(o => q && hit(site(o)));
  for (const o of gone) delete all[o];
  if (gone.length) write(all);
  return gone.length ? { ok: true, did: `forgot the saved login for ${gone.map(site).join(', ')}` } : { ok: false, error: `no saved login for ${name}` };
}

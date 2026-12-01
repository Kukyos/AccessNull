// Saved logins. Private by construction:
// - the file is encrypted with the OS (safeStorage: DPAPI on Windows, Keychain on macOS, the keyring on Linux), separate from Nova's storage, which is broadcast to pages
// - usernames and passwords never leave this module: the planner, the transcript, the logs and her voice get only the site name
//   (boxes it fills are marked data-nova-secret, so Nova's page reading shows them as "(filled, hidden)")
// - a login fills only into a tab whose origin is exactly the one it was saved from, and only while the vault is unlocked
//   (unlock() below: Windows Hello, or a spoken yes, opens it for 30 minutes)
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

// logins brought over from another browser (importer.js). One the user saved here themselves wins. Returns how many were added.
export function importLogins(list) {
  const all = read();
  let n = 0;
  for (const l of list) {
    const origin = originOf(l.origin);
    if (!origin || !l.password || all[origin]) continue;
    all[origin] = { username: String(l.username || ''), password: String(l.password), saved: Date.now(), from: 'import' };
    n++;
  }
  if (n) write(all);
  return n;
}

// ---------- unlock: one check opens the vault for 30 minutes, then sign-ins fill instantly ----------
// Windows Hello (PIN, face, finger) when the computer has it; otherwise the user's spoken yes (voice ID, if on, already
// keeps other voices out). Locking the screen or sleeping locks it again. Each fill keeps it open 30 more minutes.
// ponytail: Windows Hello via a PowerShell WinRT call (~1 s, once per unlock); a native addon only if that proves too slow
const UNLOCK_MS = 30 * 60e3;
let openUntil = 0, helloState = null; // helloState: null = not checked yet, false = this computer has no Hello
export const isOpen = () => Date.now() < openUntil;
export const lock = () => { openUntil = 0; };
const HELLO = `Add-Type -AssemblyName System.Runtime.WindowsRuntime
$as = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0]
function W($op, $t) { $k = $as.MakeGenericMethod($t).Invoke($null, @($op)); $null = $k.Wait(-1); $k.Result }
$V = [Windows.Security.Credentials.UI.UserConsentVerifier,Windows.Security.Credentials.UI,ContentType=WindowsRuntime]
if ((W ($V::CheckAvailabilityAsync()) ([Windows.Security.Credentials.UI.UserConsentVerifierAvailability])) -ne 'Available') { 'unavailable'; exit }
W ($V::RequestVerificationAsync($env:NOVA_HELLO_WHY)) ([Windows.Security.Credentials.UI.UserConsentVerificationResult])`;
async function hello(why) {
  if (process.platform !== 'win32' || helloState === false || process.env.NOVA_QUIET) return 'unavailable';
  const { execFile } = await import('node:child_process');
  const out = await new Promise(ok => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', HELLO], { windowsHide: false, timeout: 120000, env: { ...process.env, NOVA_HELLO_WHY: why } }, (e, so) => ok(e ? 'unavailable' : String(so).trim())));
  helloState = out !== 'unavailable';
  return out;
}
// true once the vault is open; askUser is Nova's spoken yes/no, used when there is no Windows Hello
export async function unlock(askUser, why = 'sign you in with your saved logins') {
  if (isOpen()) return (openUntil = Date.now() + UNLOCK_MS), true;
  const h = await hello(`Novella: ${why}`);
  const ok = h === 'unavailable' ? !!askUser && await askUser(`Should I unlock your saved logins for the next 30 minutes, to ${why}?`).catch(() => false) : h === 'Verified';
  if (ok) openUntil = Date.now() + UNLOCK_MS;
  return ok;
}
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
  if (!isOpen()) return { ok: false, error: 'saved logins are locked' };
  openUntil = Date.now() + UNLOCK_MS;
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

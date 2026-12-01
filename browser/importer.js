// Bring another Chromium browser's sign-ins into Novella: its cookies (so sites are already logged in) and its saved
// passwords (into the vault). Values never leave this module and are never logged: callers get counts only.
// Works for browsers that seal their data with the plain Windows DPAPI key (Vivaldi, Brave, Opera, and Novella's own
// profile). Chrome and Edge 127+ use app-bound keys only they can open, so those stay bookmarks-only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';

const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

// Local State's os_crypt key: base64, "DPAPI" + a blob only this Windows user can open
async function masterKey(localState) {
  const enc = JSON.parse(fs.readFileSync(localState, 'utf8')).os_crypt?.encrypted_key;
  if (!enc) throw new Error('that browser has no encryption key');
  const blob = Buffer.from(enc, 'base64');
  if (blob.subarray(0, 5).toString() !== 'DPAPI') throw new Error('that browser locks its key to itself');
  const ps = 'Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Unprotect($b,$null,"CurrentUser"))';
  const out = await new Promise((ok, no) => {
    const p = execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 20000 }, (e, so) => (e ? no(new Error('Windows would not open the key')) : ok(so)));
    p.stdin.end(blob.subarray(5).toString('base64'));
  });
  const key = Buffer.from(out.trim(), 'base64');
  if (key.length !== 32) throw new Error('Windows would not open the key');
  return key;
}

// "v10" + 12-byte nonce + ciphertext + 16-byte tag (AES-256-GCM). Anything else (v20 app-bound, old raw DPAPI) is skipped.
export function open(key, buf, stripHash = false) {
  buf = Buffer.from(buf || []);
  if (buf.subarray(0, 3).toString() !== 'v10' || buf.length < 31) return null;
  try {
    const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(3, 15));
    d.setAuthTag(buf.subarray(-16));
    const plain = Buffer.concat([d.update(buf.subarray(15, -16)), d.final()]);
    return (stripHash ? plain.subarray(32) : plain).toString('utf8'); // cookie DB v24+: the value starts with SHA-256(host)
  } catch { return null; }
}

// a live browser keeps its databases open: work on copies, deleted straight after
const opened = new Set();
function copyDb(file, tmp) {
  const to = path.join(tmp, path.basename(file));
  try { fs.copyFileSync(file, to); } catch (e) { return { busy: e.code === 'EBUSY' || e.code === 'EPERM', missing: e.code === 'ENOENT' }; }
  const db = new DatabaseSync(to, { readOnly: true });
  opened.add(db);
  return { db };
}

const SAME_SITE = { '-1': 'unspecified', 0: 'no_restriction', 1: 'lax', 2: 'strict' };
const fromWinTime = us => Number(us) / 1e6 - 11644473600; // microseconds since 1601 → seconds since 1970

// root: the browser's "User Data" folder (holds Local State); profile: the folder holding Login Data and Network/Cookies.
// ses: Novella's session. saveLogins(list): into the vault. Returns { ok, cookies, logins, skipped, busy }.
export async function importFrom({ root, profile = path.join(root, 'Default'), ses, saveLogins }) {
  if (process.platform !== 'win32') return { ok: false, error: 'importing sign-ins works on Windows only for now' };
  if (!fs.existsSync(path.join(root, 'Local State'))) return { ok: false, error: 'that browser is not on this computer' };
  const key = await masterKey(path.join(root, 'Local State'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'novella-import-'));
  const r = { ok: true, cookies: 0, logins: 0, skipped: 0, busy: false };
  try {
    const ld = copyDb(path.join(profile, 'Login Data'), tmp);
    if (ld.db) {
      const list = [];
      for (const row of ld.db.prepare('select origin_url, username_value, password_value from logins where blacklisted_by_user = 0').all()) {
        const password = open(key, row.password_value);
        if (password && /^https?:/.test(row.origin_url)) list.push({ origin: row.origin_url, username: row.username_value || '', password });
        else r.skipped++;
      }
      r.logins = list.length ? saveLogins(list) : 0;
    }
    const ck = copyDb(path.join(profile, 'Network', 'Cookies'), tmp);
    r.busy = !!ck.busy;
    if (ck.db) {
      const version = +(ck.db.prepare("select value from meta where key = 'version'").get()?.value || 0);
      const now = Date.now() / 1000;
      const cols = new Set(ck.db.prepare('pragma table_info(cookies)').all().map(c => c.name));
      const q = ck.db.prepare('select * from cookies');
      q.setReadBigInts(true); // times are microseconds since 1601: past 2^53
      const rows = q.all().map(c => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, typeof v === 'bigint' && k !== 'expires_utc' ? Number(v) : v])));
      const jobs = [];
      for (const c of rows) {
        const value = open(key, c.encrypted_value, version >= 24) ?? (c.value || null);
        const expires = c.has_expires ? fromWinTime(c.expires_utc) : 0;
        // partitioned (CHIPS) cookies need a top-level site Electron can't be told; expired ones are gone anyway
        if (value == null || (cols.has('top_frame_site_key') && c.top_frame_site_key) || (expires && expires < now)) { r.skipped++; continue; }
        const host = String(c.host_key).replace(/^\./, '');
        const secure = !!c.is_secure;
        jobs.push({
          url: `http${secure ? 's' : ''}://${host}${c.path || '/'}`, name: c.name, value, path: c.path || '/', secure, httpOnly: !!c.is_httponly,
          ...(c.host_key.startsWith('.') && { domain: c.host_key }),
          sameSite: !secure && c.samesite === 0 ? 'unspecified' : SAME_SITE[c.samesite] || 'unspecified', // SameSite=None needs Secure
          // ponytail: a session cookie (Vivaldi keeps them across restarts) gets 30 days here, or the sign-in would end when Novella closes
          expirationDate: expires || now + 30 * 86400,
        });
      }
      for (let i = 0; i < jobs.length; i += 200) {
        const done = await Promise.allSettled(jobs.slice(i, i + 200).map(j => ses.cookies.set(j)));
        for (const d of done) d.status === 'fulfilled' ? r.cookies++ : r.skipped++;
      }
      await ses.cookies.flushStore();
    }
  } finally {
    key.fill(0);
    for (const db of opened) try { db.close(); } catch {} // already closed is fine
    opened.clear();
    try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {} // ponytail: a copy Windows still holds stays in %TEMP% (encrypted values only)
  }
  return r;
}

// Browser extensions: install from the Chrome Web Store or a developer's GitHub release, keep them in the profile,
// load them into the tabs' session at every start. Electron loads unpacked folders only, so we unpack .crx/.zip ourselves.
// ponytail: not loaded into private tabs (Chrome's default too); add a per-extension "allow in private" when someone asks.
import { app, session } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { unzip } from './unzip.js';

// this line runs before main.js names the profile, so real installs live in Electron's default folder: moving them now would give
// every extension a new id and lose its data. Test runs get their own, beside the test profile.
const DIR = process.env.NOVA_QUIET || process.env.NOVA_DEBUG ? path.join(app.getPath('appData'), 'AccessNull-test', 'extensions') : path.join(app.getPath('userData'), 'extensions');
const ses = () => session.fromPartition('persist:nova');
const STORE_ID = /\b([a-p]{32})\b/;
// only these sources: the Store, or GitHub release downloads. Page text can't steer an install to some random file host.
const ALLOWED = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com|github\.com)\//;
const MAX = 60e6;

// pages opened at startup wait for this: an extension loads in a moment but starts working a few seconds later
// (uBlock reads its filter lists), and a YouTube tab restored before that plays its ads
// ponytail: a fixed settle time, not a readiness signal from each extension
export let ready = Promise.resolve();
export async function loadAll() {
  fs.mkdirSync(DIR, { recursive: true });
  let n = 0;
  for (const d of fs.readdirSync(DIR)) {
    try { await ses().extensions.loadExtension(path.join(DIR, d)); n++; } catch (e) { console.log('extension', d, 'failed to load:', e.message); }
  }
  if (n) ready = new Promise(r => setTimeout(r, 5000));
}

// the zip inside a .crx starts after its header (CRX3: magic, version, header length; CRX2: magic, version, key and signature lengths)
export function crxToZip(buf) {
  if (buf.toString('latin1', 0, 4) !== 'Cr24') return buf;   // already a zip
  const v = buf.readUInt32LE(4);
  return v === 3 ? buf.subarray(12 + buf.readUInt32LE(8)) : buf.subarray(16 + buf.readUInt32LE(8) + buf.readUInt32LE(12));
}

// '' when the source can be installed, otherwise why not. Checked before she asks the user, so a wrong link never costs a "yes".
export function check(source = '') {
  source = String(source).trim();
  if (!source.includes('github.com') && STORE_ID.test(source)) return '';
  if (!ALLOWED.test(source)) return 'I only install from the Chrome Web Store or the developer\'s own GitHub releases. Find its page there first.';
  if (!/\.(zip|crx)(\?|$)/i.test(source)) return `That link (${source}) is not a release file. On the GitHub releases page the files are under "Assets" (expand it if collapsed): use the link whose address ends in .chromium.zip or .crx.`;
  return '';
}

export async function install(source = '') {
  source = String(source).trim();
  const bad = check(source);
  if (bad) return { ok: false, error: bad };
  const id = !source.includes('github.com') && source.match(STORE_ID)?.[1];
  const url = id
    ? `https://clients2.google.com/service/update2/crx?response=redirect&prodversion=${process.versions.chrome}&acceptformat=crx2,crx3&x=id%3D${id}%26uc`
    : source;
  const res = await fetch(url, { redirect: 'follow' });
  if (res.status === 204 || (id && res.status === 404)) return { ok: false, error: 'The Chrome Web Store no longer offers this extension (often an older Manifest V2 one, like uBlock Origin). Look for the developer\'s official release on GitHub and install the Chromium .zip from there.' };
  if (!res.ok) return { ok: false, error: `download failed (${res.status})` };
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX) return { ok: false, error: 'that file is too big to be an extension' };

  const tmp = fs.mkdtempSync(path.join(app.getPath('temp'), 'nova-ext-'));
  try {
    fs.mkdirSync(path.join(tmp, 'out'));
    try { unzip(crxToZip(buf), path.join(tmp, 'out')); } catch (e) { return { ok: false, error: e.message }; }
    // a release zip usually wraps everything in one folder
    let root = path.join(tmp, 'out');
    const top = fs.readdirSync(root);
    if (!top.includes('manifest.json') && top.length === 1) root = path.join(root, top[0]);
    if (!fs.existsSync(path.join(root, 'manifest.json'))) return { ok: false, error: 'that file is not a browser extension (no manifest)' };
    const m = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
    const slug = (id || path.basename(new URL(source).pathname).replace(/\.(zip|crx)$/i, '')).replace(/[^\w.-]+/g, '_').slice(0, 60);
    const dest = path.join(DIR, slug);
    await remove(slug, { quiet: true });
    fs.mkdirSync(DIR, { recursive: true });
    fs.cpSync(root, dest, { recursive: true });
    const ext = await ses().extensions.loadExtension(dest);
    // ponytail: a fresh extension sets itself up first (uBlock compiles its filter lists); a fixed wait, not a readiness signal
    await new Promise(r => setTimeout(r, 10000));
    const perms = [...(m.permissions || []), ...(m.optional_permissions || [])];
    const warn = m.manifest_version === 3 && perms.includes('declarativeNetRequest')
      ? ' Note: it uses declarativeNetRequest, which this browser does not run, so its blocking rules will not work here.' : '';
    return { ok: true, did: `installed and turned on ${ext.name} ${ext.version}. Pages already open need a reload for it to work on them.${warn}` };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export function list() {
  const all = ses().extensions.getAllExtensions();
  return all.length ? all.map(e => `${e.name} ${e.version}`).join(', ') : 'no extensions installed';
}

// only a folder directly in the extensions folder is ever deleted: the name can come from the planner ("..", "../x")
const inside = p => path.dirname(path.resolve(p)) === path.resolve(DIR);

export async function remove(name = '', { quiet } = {}) {
  const q = String(name).toLowerCase();
  if (!q) return { ok: false, error: 'which extension?' };
  const exts = ses().extensions.getAllExtensions(), folder = e => path.basename(e.path).toLowerCase() === q;
  // quiet: install() replacing its own older copy, so only that folder. Otherwise the one named in full, else the only one that fits
  let hits = exts.filter(e => folder(e) || (!quiet && e.name.toLowerCase() === q));
  if (!hits.length && !quiet) hits = exts.filter(e => e.name.toLowerCase().includes(q));
  if (hits.length > 1 && !quiet) return { ok: false, error: `${hits.length} extensions fit: ${hits.map(e => e.name).join(', ')}. Say the full name of the one to remove` };
  for (const e of hits) { ses().extensions.removeExtension(e.id); if (inside(e.path)) fs.rmSync(e.path, { recursive: true, force: true }); }
  const left = path.join(DIR, String(name));
  if (!hits.length && inside(left) && fs.existsSync(left)) fs.rmSync(left, { recursive: true, force: true });
  return quiet ? null : hits.length ? { ok: true, did: `removed ${hits.map(e => e.name).join(', ')}` } : { ok: false, error: `no installed extension called ${name}` };
}

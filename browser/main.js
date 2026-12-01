// Novella (formerly AccessNull): a browser built around Nova. Electron main process.
// Nova's brain is the same code as the extension (extension/background.js + agent.js); this file gives it a
// `chrome` it can talk to (tabs, storage, messaging, screenshots), her ears (ElevenLabs realtime speech-to-text)
// and her voice (ElevenLabs), and draws the window: Nova's voice line on top, the page below.
import * as electron from 'electron';
import { app, BaseWindow, WebContentsView, ipcMain, session, shell as desktop, Notification, safeStorage, screen, systemPreferences, Menu, clipboard, dialog } from 'electron';
import * as extensions from './extensions.js';
import * as vault from './vault.js';
import * as features from './features.js';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import WebSocket from 'ws';
import { createWake } from './wake.js';
import * as voiceid from './voiceid.js';
import { linuxPasswordStore, bookmarkFiles, uaSystem, asPcKey, siteOf } from './platform.js';
import { readSealed, writeSealed } from './safefile.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.join(HERE, '..', 'extension');
// Novella's own pages live in browser/pages and are addressed as nova://name (start, settings, history, downloads, bookmarks, welcome)
const PAGES = pathToFileURL(path.join(HERE, 'pages')).href + '/';
const OURS = pathToFileURL(HERE).href + '/'; // everything Novella ships: the shell, the ticker, its pages
const START = PAGES + 'start.html';
const page = name => PAGES + name + '.html';
// nova://settings#look → the file; the old dashboard is now part of Settings
function resolve(url = START) {
  const m = /^nova:\/\/([a-z]+)\/?([?#].*)?$/i.exec(String(url).trim());
  if (!m) return url;
  const name = m[1].toLowerCase();
  if (name === 'dashboard') return page('settings') + '#nova';
  if (name === 'newtab' || name === 'start') return START;
  return ['settings', 'history', 'downloads', 'bookmarks', 'welcome'].includes(name) ? page(name) + (m[2] || '') : START;
}
const isOurs = u => String(u || '').startsWith(PAGES);
const internalName = u => isOurs(u) ? 'nova://' + String(u).slice(PAGES.length).replace(/\.html.*$/, '') : null;
const SEARCH = { google: 'https://www.google.com/search?q=', duckduckgo: 'https://duckduckgo.com/?q=', bing: 'https://www.bing.com/search?q=', brave: 'https://search.brave.com/search?q=' };
const searchUrl = q => (SEARCH[areas.local.search] || SEARCH.google) + encodeURIComponent(q);
const UA = `Mozilla/5.0 (${uaSystem(process.platform)}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
// Google sign-in is the exception: it rejects a Chromium-looking UA from Electron but accepts Electron's honest one
// (freedom-browser#1326, orca#11518). ponytail: host list + UA swap; if Google tightens again, hand sign-in to the system browser.
const STOCK_UA = app.userAgentFallback;
const GOOGLE_AUTH = /^https:\/\/accounts\.(google|youtube)\.com\//i;
const uaFor = url => GOOGLE_AUTH.test(url) ? STOCK_UA : UA;
app.userAgentFallback = UA; // sites (WhatsApp, Google) turn away browsers they don't recognise
// the profile keeps its old folder name: cookies, saved logins, extensions and settings live there (renamed to Novella 30 Nov 2026)
app.setPath('userData', path.join(app.getPath('appData'), 'AccessNull'));
app.setName('Novella');
const APP_ID = process.argv.includes('--building') ? 'Novella.Building' : 'Novella.Nova'; // the two desktop launchers get separate taskbar buttons
app.setAppUserModelId?.(APP_ID);
const keyring = linuxPasswordStore(process.platform, process.env, app.commandLine.getSwitchValue('password-store'));
if (keyring) app.commandLine.appendSwitch('password-store', keyring); // must be set before the app is ready
// automated runs get their own profile, so tests never touch the user's logins or settings
if (process.env.NOVA_PROFILE) app.setPath('userData', process.env.NOVA_PROFILE); // tests: a throwaway profile, e.g. a true first run
else if (process.env.NOVA_QUIET || process.env.NOVA_DEBUG) app.setPath('userData', app.getPath('userData') + '-test'); // its own taskbar entry and icon, not Electron's
// the NovellaBuilding launcher (live dev source) keeps its own profile, so testing never touches the stable demo profile
else if (process.argv.includes('--building')) app.setPath('userData', app.getPath('userData') + '-building');
// tests: feed a WAV file in as the microphone
if (process.env.NOVA_FAKE_MIC) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-file-for-fake-audio-capture', process.env.NOVA_FAKE_MIC);
}

let win, shell, side, ticker, shellH = 150, shellSide = 0, sheetOpen = false, fullTab = null, sideH = 0, sideW = 0, tickerH = 0; // shellSide: width of the tab sidebar (0 = tabs on top); tickerH: the transcript drawer, 0 when hidden
const SIDE_W = 340; // the floating task pills, top right over the page // fullTab: a page showing a video full screen
// the NovellaBuilding launcher also writes its log to <profile>/debug.log, so a failed try at home can be read afterwards
const LOG_FILE = process.argv.includes('--building') && !process.env.NOVA_PROFILE ? path.join(app.getPath('userData'), 'debug.log') : null;
const log = (...a) => {
  if (process.env.NOVA_DEBUG) console.log('[nova]', ...a);
  if (LOG_FILE) fs.appendFile(LOG_FILE, `${new Date().toLocaleTimeString('en-IN', { hour12: false })} ${a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ')}
`, () => {});
};

// ---------- storage: chrome.storage.local in a JSON file, session in memory ----------
// encrypted at rest with the computer's login (safeStorage: DPAPI on Windows, Keychain on macOS, the keyring on Linux): memory, history and settings are unreadable to other accounts
const STORE = () => path.join(app.getPath('userData'), 'nova-storage.bin');
const OLD_STORE = () => path.join(app.getPath('userData'), 'nova-storage.json');
function loadStore() {
  const r = readSealed(STORE(), b => safeStorage.decryptString(b));
  if (r.data) return r.data;
  storeUnreadable = r.unreadable;
  if (r.unreadable) log('settings file could not be opened; it is kept beside the new one');
  try { const d = JSON.parse(fs.readFileSync(OLD_STORE(), 'utf8')); oldStore = true; persist(); return d; } catch { return {}; } // one-time move from the plaintext file
}
const areas = { local: {}, session: {} };
const storageListeners = [];
function area(name) {
  const data = areas[name];
  return {
    async get(keys) {
      if (keys == null) return structuredClone(data);
      const ks = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      const out = {};
      for (const k of ks) if (k in data) out[k] = structuredClone(data[k]);
      return out;
    },
    async set(obj) {
      const changes = {};
      for (const [k, v] of Object.entries(obj)) { changes[k] = { oldValue: data[k], newValue: v }; data[k] = structuredClone(v); }
      if (name === 'local') persist();
      if ('transcript' in obj) transcriptToDisk(changes.transcript);
      for (const f of storageListeners) try { f(changes, name); } catch {}
      // pages (saved looks) and the voice line (settings) follow changes too, but not the big transcript
      const light = Object.fromEntries(Object.entries(changes).filter(([k]) => !['transcript', 'trace', 'history', 'openTabs', 'voicePrint'].includes(k)));
      if (Object.keys(light).length) for (const wc of [shell?.webContents, ...tabs.map(t => t.view.webContents)]) wc && !wc.isDestroyed() && wc.send('storage-changed', light, name);
    },
    async remove(keys) { for (const k of [].concat(keys)) delete data[k]; if (name === 'local') persist(); },
  };
}
let persistTimer;
let saveFailed = false, storeUnreadable = false, oldStore = false;
function saveStore() {
  persistTimer = null;
  try {
    writeSealed(STORE(), safeStorage.encryptString(JSON.stringify(areas.local)), { unreadable: storeUnreadable });
    saveFailed = storeUnreadable = false;
    if (oldStore) { oldStore = false; try { fs.rmSync(OLD_STORE()); } catch {} } // only once the settings are safely in the new file
  }
  catch (e) { // no keyring, or a full disk: never plaintext instead, never a crash, and the user is told once
    if (!saveFailed) caption({ kind: 'error', text: "I can't save your settings on this computer. Check that its keyring is installed and unlocked." });
    saveFailed = !!win && !!ticker; // said before the window could show it: say it again
    log('settings not saved:', e.message);
  }
}
function persist() { clearTimeout(persistTimer); persistTimer = setTimeout(saveStore, 300); }

// the transcript lands on disk as plain text only for test runs or when the user turns on "keep debug logs"
let txWritten = 0;
function transcriptToDisk(change) {
  if (!(process.env.NOVA_DEBUG || process.env.NOVA_QUIET || areas.local.debugLogs === 'on')) return;
  const all = change?.newValue || [];
  const fresh = all.filter(e => e.t > txWritten);
  if (!fresh.length) return;
  txWritten = fresh.at(-1).t;
  const dir = path.join(app.getPath('userData'), 'transcripts');
  fs.mkdirSync(dir, { recursive: true });
  const lines = fresh.map(e => `${new Date(e.t * 1000).toLocaleTimeString('en-IN', { hour12: false })}  ${(e.kind === 'log' ? e.level : e.kind).padEnd(6)} ${e.text || e.goal || ''}`);
  fs.appendFileSync(path.join(dir, `${new Date().toISOString().slice(0, 10)}.txt`), lines.join('\n') + '\n');
}

// ---------- tabs ----------
const tabs = [];
let activeId = null, nextId = 1;
const active = () => tabs.find(t => t.id === activeId);
const tabOf = wc => tabs.find(t => t.view.webContents === wc);
// ---------- tab groups and pinned tabs (Chrome's model): pinned first, each group's tabs side by side ----------
// ponytail: groups and pins last for the session; session restore brings back the tabs only
const groups = new Map(); let nextGroup = 1;
const GROUP_COLOURS = ['#4D8BFF', '#FF3B8D', '#3DFF8B', '#FFD400', '#A66BFF', '#FF7A1A', '#2AD4FF', '#FF4545'];
const groupNamed = name => [...groups.entries()].find(([, g]) => g.name.toLowerCase() === String(name || '').toLowerCase().trim())?.[0];
function arrange() {
  const firstAt = new Map();
  tabs.forEach((t, i) => t.group && !firstAt.has(t.group) && firstAt.set(t.group, i));
  const key = (t, i) => [t.pinned ? 0 : 1, t.group ? firstAt.get(t.group) : i, i];
  const order = tabs.map((t, i) => [key(t, i), t]).sort(([a], [b]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map(([, t]) => t);
  tabs.splice(0, tabs.length, ...order);
  for (const id of groups.keys()) if (!tabs.some(t => t.group === id)) groups.delete(id); // an empty group goes away
}
function groupOp(op, name, tabId) {
  const t = tabs.find(x => x.id === tabId) || active(), host = x => { try { return new URL(info(x).url).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const say = (did) => (arrange(), pushTabs(), { ok: true, did });
  const gid = groupNamed(name), g = groups.get(gid);
  switch (op) {
    case 'pin': if (!t) break; t.pinned = true; t.group = null; return say('pinned the tab');
    case 'unpin': if (!t) break; t.pinned = false; return say('unpinned the tab');
    case 'group': {
      if (!t) break;
      const n = String(name || '').trim() || host(t) || 'group';
      const id = gid || nextGroup++;
      if (!gid) groups.set(id, { name: n, color: GROUP_COLOURS[(id - 1) % GROUP_COLOURS.length], collapsed: false });
      t.group = id; t.pinned = false;
      return say(`put the tab in the ${groups.get(id).name} group`);
    }
    case 'stack': { // every site with two or more loose tabs becomes a group named after it
      const by = new Map();
      for (const x of tabs) if (!x.pinned && !x.group && host(x)) by.set(host(x), [...(by.get(host(x)) || []), x]);
      const made = [];
      for (const [h, list] of by) if (list.length > 1) {
        const n = h.split('.').slice(-2, -1)[0] || h, id = groupNamed(n) || nextGroup++;
        if (!groups.has(id)) groups.set(id, { name: n, color: GROUP_COLOURS[(id - 1) % GROUP_COLOURS.length], collapsed: false });
        for (const x of list) x.group = id;
        made.push(`${n} (${list.length})`);
      }
      return made.length ? say(`stacked: ${made.join(', ')}`) : { ok: false, error: 'no site has two or more tabs to stack' };
    }
    case 'ungroup':
      if (/^(all|everything|every group)$/i.test(name || '')) { for (const x of tabs) x.group = null; return say('ungrouped every tab'); }
      if (!g) { if (t?.group) { t.group = null; return say('took the tab out of its group'); } break; }
      for (const x of tabs) if (x.group === gid) x.group = null;
      return say(`ungrouped ${g.name}`);
    case 'collapse': case 'expand': case 'toggle':
      if (!g) break;
      g.collapsed = op === 'toggle' ? !g.collapsed : op === 'collapse';
      if (g.collapsed && active()?.group === gid) { const other = tabs.find(x => x.group !== gid); if (other) select(other.id); }
      return say(`${g.collapsed ? 'collapsed' : 'expanded'} the ${g.name} group`);
    case 'close_group': {
      if (!g) break;
      const ids = tabs.filter(x => x.group === gid).map(x => x.id);
      if (ids.length === tabs.length) newTab();
      for (const id of ids) closeTab(id);
      return say(`closed the ${g.name} group (${ids.length} tabs)`);
    }
    case 'list':
      return { ok: true, did: 'listed groups', text: [...groups.values()].map(x => `${x.name}: ${tabs.filter(y => groups.get(y.group) === x).map(y => info(y).title).join(', ')}${x.collapsed ? ' (collapsed)' : ''}`).join('\n') || 'no groups' };
  }
  return { ok: false, error: name ? `there is no ${name} group` : 'which tab?' };
}

function info(t) {
  const wc = t.view.webContents;
  const z = t.asleep; // a sleeping tab still shows what it was
  return { id: t.id, windowId: 1, active: t.id === activeId, url: z?.url || wc.getURL() || t.pending || START, title: z?.title || wc.getTitle(), status: !z && wc.isLoading() ? 'loading' : 'complete', lastAccessed: t.seen,
    favicon: z?.favicon || t.favicon, canBack: wc.navigationHistory.canGoBack(), canForward: wc.navigationHistory.canGoForward(),
    audible: wc.isCurrentlyAudible(), muted: wc.isAudioMuted(), busy: !!t.busy, private: !!t.private, asleep: !!z,
    pinned: !!t.pinned, group: t.group || null, groupName: groups.get(t.group)?.name || null,
    internal: internalName(z?.url || wc.getURL() || t.pending), start: (z?.url || wc.getURL() || t.pending || START).startsWith(START) };
}
// opts.activate=false: a background task's tab, loaded out of sight; opts.private: its own throwaway cookies, no history
function newTab(url = START, { activate = true, private: priv = false } = {}) {
  url = resolve(url);
  // one preload for every tab: it gives Novella's own pages (and only those) their door to main, see page-preload.cjs
  // backgroundThrottling off: a hidden tab doing an errand must run its timers at full speed (typing, waiting)
  const view = new WebContentsView({
    webPreferences: { preload: path.join(HERE, 'page-preload.cjs'), partition: priv ? 'nova-private' : 'persist:nova', contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false },
  });
  const t = { id: nextId++, view, seen: activate ? Date.now() : 0, private: priv };
  tabs.push(t);
  const wc = view.webContents;
  wc.on('media-started-playing', () => pushTabs());
  wc.on('media-paused', () => pushTabs());
  wc.on('audio-state-changed', () => pushTabs());
  wc.on('page-title-updated', () => !priv && visited(wc));
  wc.on('did-navigate', () => { features.applyZoom(wc); if (guideWc === wc) guideHome(); }); // each site keeps its own zoom; a new page has no Nova on it
  wc.on('destroyed', () => guideWc === wc && guideHome());
  wc.on('dom-ready', () => wc.send('guide', { front: t.id === activeId }));   // a new page starts not knowing
  wc.setWindowOpenHandler(({ url }) => { if (!/^(about|javascript):/i.test(url)) wc.loadURL(url); return { action: 'deny' }; }); // a blank popup must not wipe the page the user is on: // no surprise windows: one journey, one tab
  for (const ev of ['did-start-loading', 'did-stop-loading', 'page-title-updated', 'did-navigate', 'did-navigate-in-page']) wc.on(ev, () => pushTabs());
  wc.on('page-favicon-updated', (_e, icons) => { t.favicon = icons[0]; pushTabs(); });
  // a video asking for full screen gets the whole window, not just the page area
  wc.on('enter-html-full-screen', () => { fullTab = t.id; win.setFullScreen(true); layout(); });
  wc.on('leave-html-full-screen', () => { fullTab = null; win.setFullScreen(false); layout(); });
  // Google sign-in needs the stock user agent in the request itself. No webRequest header listener for that: Electron's
  // own webRequest handlers shadow extensions' (uBlock Origin stopped blocking YouTube ads), so a navigation that
  // arrives with the wrong agent is switched and started again, links and redirects first, then any other start
  const toGoogle = (e, u) => { if (GOOGLE_AUTH.test(u) && wc.getUserAgent() !== STOCK_UA) { e.preventDefault(); wc.setUserAgent(STOCK_UA); wc.loadURL(u); } };
  wc.on('will-navigate', toGoogle);
  wc.on('will-redirect', (e, u, inPage, main) => main && toGoogle(e, u));
  wc.on('did-start-navigation', (_e, u, inPage, main) => {
    if (!main || inPage) return;
    t.favicon = null;
    if (wc.getUserAgent() === uaFor(u)) return;
    wc.setUserAgent(uaFor(u));
    if (GOOGLE_AUTH.test(u)) setImmediate(() => wc.loadURL(u)); // started by loadURL with the old agent: again, with the right one
  });
  wc.on('before-input-event', (e, input) => keys(e, input));
  wc.on('context-menu', (_e, p) => pageMenu(wc, p));
  wc.on('found-in-page', (_e, r) => t.id === activeId && shell?.webContents.send('find', { result: { matches: r.matches, active: r.activeMatchOrdinal } }));
  // a page that can't load gets Novella's own error page (not for aborted loads: downloads and redirects fire -3)
  wc.on('did-fail-load', (_e, code, desc, url, main) => {
    if (!main || code === -3 || !/^https?:/.test(url)) return;
    setTimeout(() => !wc.isDestroyed() && wc.loadURL(page('error') + '?' + new URLSearchParams({ u: url, c: code, d: desc })), 0); // after Chromium finishes its own error page
  });
  win.contentView.addChildView(view);
  if (/^https?:/.test(url)) extensions.ready.then(() => view.webContents.loadURL(url)); // see extensions.js: ready
  else view.webContents.loadURL(url);
  if (activate) select(t.id); else layout(), pushTabs();
  return t;
}
function select(id) {
  const was = active();
  if (was && was.id !== id && !was.view.webContents.isDestroyed()) was.view.webContents.stopFindInPage('clearSelection'); // the find bar closes with its tab
  activeId = id;
  if (guideWc && guideWc !== active()?.view.webContents) guideHome(true);   // she was out on the tab you left: back to the strip
  for (const x of tabs) if (!x.view.webContents.isDestroyed()) x.view.webContents.send('guide', { front: x.id === id });   // only the tab in front may have her
  const t = active();
  if (t) t.seen = Date.now();
  if (t?.asleep) { const { url } = t.asleep; t.asleep = null; t.view.webContents.loadURL(url); } // wake it
  layout();
  pushTabs();
}
const closed = []; // for "reopen the tab I closed" / Ctrl+Shift+T
function closeTab(id) {
  if (fullTab === id) { fullTab = null; win.setFullScreen(false); }
  const i = tabs.findIndex(t => t.id === id);
  if (i < 0) return;
  const [t] = tabs.splice(i, 1);
  const was = info(t);
  if (/^https?:/.test(was.url) && !t.private) closed.push({ url: was.url, title: was.title }), closed.splice(0, closed.length - 20);
  win.contentView.removeChildView(t.view);
  t.view.webContents.close();
  if (!tabs.length) newTab();
  else if (activeId === id) select(tabs[Math.max(0, i - 1)].id);
  else pushTabs();
}
// the shell fills the window; the page sits exactly over its #hole, a sidebar web app over its #webhole
let pageRect = null, appRect = null, appOn = null;
const appViews = new Map();
function layout() {
  if (!win) return;
  const { width, height } = win.getContentBounds();
  const full = fullTab === activeId;
  shell.setVisible(!full);
  shell.setBounds({ x: 0, y: 0, width, height });
  win.contentView.addChildView(shell);
  const r = full ? { x: 0, y: 0, width, height } : pageRect || { x: 0, y: shellH, width, height: Math.max(0, height - shellH) };
  for (const t of tabs) { t.view.setVisible(t.id === activeId); t.view.setBounds(r); }
  if (active()) win.contentView.addChildView(active().view);
  for (const [u, v] of appViews) {
    const on = !full && u === appOn && appRect?.width > 0;
    v.setVisible(on);
    if (on) { v.setBounds(appRect); win.contentView.addChildView(v); }
  }
  // the transcript drawer slides over the top of the page (never pushing it down), only while someone is talking
  const showTicker = ticker && !full && tickerH > 0 && areas.local.setupDone;
  ticker?.setVisible(!!showTicker);
  if (showTicker) { ticker.setBounds({ x: r.x, y: r.y, width: r.width, height: tickerH }); win.contentView.addChildView(ticker); }
  // task pills dock on the right edge of the page; the view is exactly the pills' size, so the rest of the page stays clickable
  const showSide = side && !full && areas.local.panel !== 'off' && sideH > 0 && r.width > 500;
  side?.setVisible(!!showSide);
  if (side) {
    const w = Math.min(sideW || SIDE_W, r.width);
    side.setBounds({ x: r.x + r.width - w, y: r.y + 64, width: w, height: Math.min(sideH, Math.max(0, r.height - 80)) });
    win.contentView.addChildView(side);
  }
  if (sheetOpen) win.contentView.addChildView(shell); // a sheet or the splash: the shell goes over everything
}
function webApp(url) {
  appOn = url;
  if (url && !appViews.has(url)) {
    const v = new WebContentsView({ webPreferences: { preload: path.join(HERE, 'page-preload.cjs'), partition: 'persist:nova', contextIsolation: true, sandbox: false } });
    v.webContents.setWindowOpenHandler(({ url: u }) => { if (!/^(about|javascript):/i.test(u)) newTab(u); return { action: 'deny' }; }); // links from WhatsApp open as tabs
    v.webContents.on('context-menu', (_e, p) => pageMenu(v.webContents, p));
    v.webContents.loadURL(url);
    appViews.set(url, v);
    win.contentView.addChildView(v);
  }
  layout();
}
function pushTabs() {
  shell?.webContents.send('tabs', { tabs: tabs.map(info), activeId, groups: Object.fromEntries(groups) });
  side?.webContents.send('tabs', { tabs: [], activeId }); // the pill of a task working in this tab opens up
  clearTimeout(pushTabs.timer);
  pushTabs.timer = setTimeout(() => {
    // session restore: the open tabs come back next time (not private ones, not the test profile's)
    const open = tabs.filter(t => !t.private).map(t => info(t).url).filter(u => /^https?:/.test(u));
    area('local').set({ openTabs: open });
  }, 1500);
}

// history: every page visited outside private tabs, for "go back to the recipe I read yesterday"
function visited(wc) {
  const url = wc.getURL(), title = wc.getTitle();
  if (!/^https?:/.test(url)) return;
  const h = areas.local.history || [];
  const last = h.at(-1);
  if (last?.url === url) last.title = title; // the title arrives after the address
  else h.push({ url, title, t: Date.now() });
  areas.local.history = h.slice(-2000);
  persist();
}

// sleeping tabs: one not looked at for 30 minutes, not playing and not doing an errand, gives its memory back.
// ponytail: it forgets its back/forward history when it sleeps; keep a navigation list if users miss it.
setInterval(() => {
  for (const t of tabs) {
    const wc = t.view.webContents;
    if (t.id === activeId || t.busy || t.asleep || !t.seen || t.notifies || /mail\.google|web\.whatsapp|outlook\.|teams\.|slack\.com|discord\.com|messenger\.com|telegram\.org/.test(t.view.webContents.getURL()) || wc.isCurrentlyAudible() || Date.now() - t.seen < 30 * 60000) continue;
    const i = info(t);
    if (!/^https?:/.test(i.url)) continue;
    t.asleep = { url: i.url, title: i.title, favicon: t.favicon };
    wc.loadURL('about:blank');
  }
  pushTabs();
}, 60000);

// ---------- page messaging: chrome.tabs.sendMessage → the page's content script (preload) ----------
let rid = 0;
const waiting = new Map();
ipcMain.on('page-reply', (_e, { rid, reply }) => { waiting.get(rid)?.(reply); waiting.delete(rid); });
function toPage(tabId, msg, ms = 6000) {
  const t = tabs.find(x => x.id === tabId);
  if (!t || t.view.webContents.isDestroyed()) return Promise.reject(new Error('no such tab'));
  return new Promise((resolve, reject) => {
    const id = ++rid;
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error('page did not answer')); }, ms);
    waiting.set(id, v => { clearTimeout(timer); resolve(v); });
    t.view.webContents.send('to-page', { rid: id, msg });
  });
}

// ---------- the brain's world: a `chrome` with just what background.js and agent.js use ----------
let askFocus = false; // a question has the keyboard
const brainListeners = [], commandListeners = [], clickListeners = [];
function toBrain(msg, sender = {}) {
  return new Promise(resolve => {
    let answered = false;
    const reply = v => { if (!answered) { answered = true; resolve(v); } };
    let async = false;
    for (const f of brainListeners) if (f(msg, sender, reply) === true) async = true;
    if (!async) reply(undefined);
  });
}
const event = list => ({ addListener: f => list.push(f) });
globalThis.self = globalThis;
globalThis.chrome = {
  runtime: {
    getURL: p => 'nova-ext:' + p,
    onMessage: event(brainListeners),
    getPlatformInfo: async () => ({ os: { win32: 'win', darwin: 'mac' }[process.platform] || 'linux' }),
    openOptionsPage: () => openSheet('settings'),
    async sendMessage(msg) {
      if (msg.target === 'offscreen') return msg.type === 'speak' ? speak(msg.text, msg.settings) : hush();
      if (msg.type === 'listen') ears.listen(msg.on);
      shell?.webContents.send('brain', msg); // 'ui' and 'listen' are for the voice line
      if (msg.type === 'ui') {
        ticker?.webContents.send('ticker', { kind: 'ui', ui: msg.ui }); // her questions wait in the ticker
        // Tab reaches its Yes and No; once answered, the keyboard goes back to the page
        if (msg.ui?.state === 'confirm') { askFocus = true; ticker?.webContents.focus(); }
        else if (askFocus) { askFocus = false; if (ticker?.webContents.isFocused()) active()?.view.webContents.focus(); }
      }
      if (msg.type === 'tasks') side?.webContents.send('brain', msg);
    },
  },
  storage: { local: area('local'), session: area('session'), onChanged: event(storageListeners) },
  tabs: {
    async query(q = {}) { if (q.active) { const t = active(); return t ? [info(t)] : []; } return tabs.map(info); },
    async create({ url, active: on } = {}) { return info(newTab(url, { activate: on !== false })); },
    async remove(ids) { for (const id of [].concat(ids)) closeTab(id); },
    async get(id) { const t = tabs.find(x => x.id === id); if (!t) throw new Error('no tab'); return info(t); },
    async update(id, { url, active: on }) { if (url) url = resolve(url); const t = tabs.find(x => x.id === id); if (on) select(id); if (url) { t.pending = url; t.asleep = null; extensions.ready.then(() => t.view.webContents.loadURL(url)).catch(() => {}); } return info(t); },
    async goBack(id) { tabs.find(x => x.id === id)?.view.webContents.navigationHistory.goBack(); },
    sendMessage: (id, msg) => toPage(id, msg),
    async captureVisibleTab() {
      const wc = active().view.webContents, her = guideWc === wc;   // she stays out of the picture the vision model describes
      if (her) { wc.send('guide', { hide: true }); await new Promise(r => setTimeout(r, 90)); }
      try { return 'data:image/jpeg;base64,' + (await wc.capturePage()).toJPEG(60).toString('base64'); } finally { if (her) wc.send('guide', { hide: false }); }
    },
  },
  scripting: { executeScript: async () => [] }, // the preload is in every page already
  offscreen: { hasDocument: async () => true, createDocument: async () => {} },
  action: { onClicked: event(clickListeners) },
  // what only a browser can do for her: real key presses, true full screen, her own dashboard
  nova: {
    exec: code => runCode(code),
    extensions: { install: extensions.install, check: extensions.check, list: extensions.list, remove: extensions.remove },
    groups: (op, name, tabId) => groupOp(op, name, tabId),
    browser: (op, arg, tabId) => browserOp(op, arg, tabs.find(x => x.id === tabId)),
    vault: {
      has: url => vault.has(url), sites: () => vault.sites(), forget: name => vault.forget(name),
      fill: async tabId => { const wc = tabs.find(x => x.id === tabId)?.view.webContents; return wc ? vault.fill(wc) : { ok: false, error: 'no such tab' }; },
    },
    async keys(tabId, keys = '', times = 1) {
      const wc = tabs.find(x => x.id === tabId)?.view.webContents;
      if (!wc) return { ok: false, error: 'no such tab' };
      if (tabId === activeId) wc.focus(); // a background tab never takes the keyboard from the user
      const NAMES = { arrowup: 'Up', arrowdown: 'Down', arrowleft: 'Left', arrowright: 'Right', enter: 'Enter', return: 'Enter', escape: 'Escape', esc: 'Escape', tab: 'Tab', space: 'Space', ' ': 'Space', pagedown: 'PageDown', pageup: 'PageUp', home: 'Home', end: 'End', backspace: 'Backspace', delete: 'Delete' };
      for (const combo of String(keys).split(/\s+/).filter(Boolean)) {
        const parts = combo.split('+');
        const types = keyTypesText(combo);
        const key = NAMES[parts.at(-1).toLowerCase()] || parts.at(-1);
        const modifiers = parts.slice(0, -1).map(m => m.toLowerCase().replace(/^ctrl$/, 'control').replace(/^cmd$/, 'meta'));
        for (let n = 0; n < Math.min(20, times || 1); n++) {
          // checked before every character, because a Tab or the page itself can move the focus. No answer from a website: not typed.
          if (types && /^https?:/.test(wc.getURL())) {
            const f = await toPage(tabId, { type: 'focus' }, 2000).catch(() => null);
            if (!f || f.secret || (f.frame && (/\d/.test(key) || !(await frameTakesKeys(wc))))) return { ok: false, error: 'refused: passwords, codes and card details must be typed by the user' };
          }
          wc.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers });
          if (key.length === 1 && !modifiers.length) wc.sendInputEvent({ type: 'char', keyCode: key });
          wc.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers });
          await new Promise(r => setTimeout(r, 60));
        }
      }
      return { ok: true, did: `pressed ${keys}${times > 1 ? ' x' + times : ''}` };
    },
    async fullscreen(tabId, on) {
      const wc = tabs.find(x => x.id === tabId)?.view.webContents;
      const js = on
        ? `(() => { const v = [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
             const el = v ? (v.closest('.html5-video-player,[class*=player]') || v) : document.documentElement;
             return el.requestFullscreen().then(() => true, () => false); })()`
        : 'document.fullscreenElement ? document.exitFullscreen().then(() => true) : true';
      const ok = await wc.executeJavaScript(js, true).catch(() => false); // true = as if the user clicked
      return ok ? { ok: true, did: on ? 'full screen' : 'left full screen' } : { ok: false, error: 'the page refused full screen' };
    },
    spend,
    // volume the way the player itself does it: YouTube's player API when there is one (its slider follows), else the element
    async volume(tabId, value) {
      const wc = tabs.find(x => x.id === tabId)?.view.webContents;
      return wc.executeJavaScript(`(() => { const v = String(${JSON.stringify(value ?? 50)}).toLowerCase();
        const yt = document.getElementById('movie_player');
        const m = [...document.querySelectorAll('video,audio')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0];
        if (!yt?.setVolume && !m) return { ok: false, error: 'no video or audio on this page' };
        if (m?.__novaVol != null) { m.volume = m.__novaVol; delete m.__novaVol; } // undo her ducking before measuring
        const cur = yt?.getVolume ? (yt.isMuted() ? 0 : yt.getVolume()) : Math.round((m.muted ? 0 : m.volume) * 100);
        const n = v === 'up' ? cur + 20 : v === 'down' ? cur - 20 : /half/.test(v) ? cur / 2 : /double/.test(v) ? cur * 2 : parseFloat(v);
        const next = Math.round(Math.min(100, Math.max(0, isNaN(n) ? 50 : n)));
        if (yt?.setVolume) { yt.unMute(); yt.setVolume(next); }
        if (m) { m.muted = false; m.volume = next / 100; }
        return { ok: true, did: 'volume ' + cur + '% to ' + next + '%' };
      })()`, true).catch(e => ({ ok: false, error: e.message }));
    },
    busy(tabId, on) { const t = tabs.find(x => x.id === tabId); if (t) { t.busy = on; pushTabs(); } },
    mute(tabId, on) { tabs.find(x => x.id === tabId)?.view.webContents.setAudioMuted(on); pushTabs(); },
    notify(title, body) { if (Notification.isSupported() && !process.env.NOVA_QUIET) new Notification({ title, body: body.slice(0, 200), icon: path.join(HERE, 'icon.png'), silent: true }).show(); },
    async reopen() { const c = closed.pop(); if (!c) return null; newTab(c.url); return c.title || c.url; },
    async privateTab() { newTab(START, { private: true }); },
    // find on the page: highlight it the browser's way, and give back the sentences it's in, to read out
    async find(tabId, q) {
      const wc = tabs.find(x => x.id === tabId)?.view.webContents;
      // count over the whole page; read back from real text blocks (paragraphs, list items, cells), not menus run together
      const r = await wc.executeJavaScript(`(() => { const q = ${JSON.stringify(String(q).toLowerCase())};
        const count = document.body.innerText.toLowerCase().split(q).length - 1;
        const lines = [];
        for (const el of [...document.querySelectorAll('p,blockquote'), ...document.querySelectorAll('li,dd,td,h1,h2,h3,h4,figcaption')]) { // prose first
          const text = el.innerText.replace(/\\s+/g, ' ').replace(/\\[\\d+\\]/g, '');
          if (!text.toLowerCase().includes(q) || el.closest('nav,header,footer,[role=navigation]')) continue;
          const s = text.split(/(?<=[.!?])\\s+/).find(x => x.toLowerCase().includes(q)) || text;
          if (s.length > 20 && !lines.includes(s)) lines.push(s.slice(0, 220));
          if (lines.length >= 2) break;
        }
        return { count, lines }; })()`).catch(() => ({ count: 0, lines: [] }));
      if (r.count) wc.findInPage(q);
      return r;
    },
    downloads: () => downloads.slice(-3).map(({ name, state, percent }) => ({ name, state, percent })),
    openDownloads: () => desktop.openPath(features.downloadDir()),
    async openDashboard(hash = 'nova') { openPage('settings', hash); },
  },
  commands: { onCommand: event(commandListeners) },
};
// keys.local.json and friends are read with fetch(chrome.runtime.getURL(...)) by the brain
const netFetch = globalThis.fetch;
globalThis.fetch = (u, o) => String(u).startsWith('nova-ext:')
  ? Promise.resolve(new Response(fs.readFileSync(path.join(EXT, String(u).slice(9)))))
  : netFetch(u, o);

ipcMain.handle('to-brain', (e, msg) => toBrain(msg, { tab: tabOf(e.sender) && info(tabOf(e.sender)) }));
ipcMain.handle('storage-get', (_e, name, keys) => areas[name] && area(name).get(keys));
ipcMain.handle('storage-set', (_e, name, obj) => areas[name] && area(name).set(obj));

// ---------- exec: Nova's free hand. The planner writes JavaScript that runs here, in the browser's main process, with the
// browser's own parts in scope, so anything the user could do (and more) she can work out and do herself, then check it worked.
// Secrets stay out of reach: her output goes back into the prompt, so keys, the password vault and the encrypted store must never be readable.
// ponytail: a deny-list, not a sandbox; the security audit decides what she keeps
const SECRET = /keys\.local\.json|vault\.bin|nova-storage|airouter|elevenlabs|\.env\b|Login Data|Cookies|Local State|safeStorage/i;
const guard = (obj, name) => new Proxy(obj, { get(t, k) {
  const v = t[k];
  if (typeof v !== 'function') return v;
  return (...a) => { if (a.some(x => SECRET.test(String(x?.href || x)))) throw new Error(`${name}.${String(k)}: that file holds secrets and is off limits`); return v.apply(t, a); };
} });
const { safeStorage: _s, ...electronSafe } = electron; // the one part that decrypts the user's secrets
async function runCode(code = '') {
  const tabInfo = t => t && { id: t.id, url: t.view.webContents.getURL(), title: t.view.webContents.getTitle(), active: t.id === activeId, private: !!t.private };
  const ctx = {
    electron: electronSafe, app, session, webContents: electron.webContents, ses: session.fromPartition('persist:nova'),
    tabs: () => tabs.map(tabInfo), activeTab: () => tabInfo(active()),
    wc: (id = activeId) => tabs.find(t => t.id === id)?.view.webContents, // a tab's webContents: wc().executeJavaScript(...) runs code in the page
    page: (js, id = activeId) => tabs.find(t => t.id === id)?.view.webContents.executeJavaScript(String(js), true),
    newTab, closeTab, selectTab: select,
    settings: Object.fromEntries(Object.entries(areas.local).filter(([k]) => !/key|secret|token|password|voicePrint/i.test(k))), setSettings: obj => area('local').set(obj),
    extensions, features, fetch: (u, o) => /^(https?|data):/i.test(String(u?.url || u)) ? netFetch(u, o) : Promise.reject(new Error('fetch: only http(s) addresses')), // nova-ext: and file: hold the keys
    fs: guard(fs, 'fs'), fsp: guard(fs.promises, 'fs.promises'), path, userData: app.getPath('userData'), downloads: app.getPath('downloads'),
    sleep: ms => new Promise(r => setTimeout(r, ms)), log,
  };
  if (SECRET.test(code)) return { ok: false, error: 'that code touches secrets (keys, the password vault, cookies), which are off limits' };
  log('exec', code.slice(0, 300).replace(/\s+/g, ' '));
  try {
    const AsyncFunction = (async () => {}).constructor;
    const v = await Promise.race([new AsyncFunction(...Object.keys(ctx), code)(...Object.values(ctx)), new Promise((_, no) => setTimeout(() => no(new Error('timed out after 60 s')), 60000))]);
    let out;
    try { out = typeof v === 'string' ? v : JSON.stringify(v, (k, x) => (typeof x === 'bigint' ? String(x) : x)); } catch { out = String(v); }
    out = out === undefined ? 'undefined (return a value to see it)' : out;
    if (SECRET.test(out)) out = out.replace(/\S*(keys\.local\.json|vault\.bin)\S*/gi, '[secret]');
    return { ok: true, did: `ran code → ${out.slice(0, 160)}`, value: out.length > 4000 ? out.slice(0, 4000) + '… (cut at 4000 characters)' : out };
  } catch (e) { return { ok: false, error: `${e.name}: ${e.message}` }; }
}

// ---------- voice out: ElevenLabs (key stays here), played by the voice line so the mic's echo cancelling hears it ----------
let voiceQueue = Promise.resolve(), playId = 0, hushed = 0, saying = ''; // saying: the line playing now, so the user's words can cut it off
const played = new Map();
ipcMain.on('played', (_e, id) => { played.get(id)?.(); played.delete(id); ticker?.webContents.send('ticker', { kind: 'nova-end', id }); });
// ElevenLabs gives a start time per character; the ticker wants one per word
function wordTimes(a) {
  if (!a?.characters?.length) return null;
  const out = [];
  let w = '', t = 0;
  a.characters.forEach((ch, i) => {
    if (/\s/.test(ch)) { if (w) out.push({ w, t }); w = ''; return; }
    if (!w) t = a.character_start_times_seconds[i];
    w += ch;
  });
  if (w) out.push({ w, t });
  return out;
}
function speak(text, settings = {}) {
  const gen = hushed;
  voiceQueue = voiceQueue.then(async () => {
    if (gen !== hushed || !text) return;
    let audio = null, words = null, align = null;
    // automated test runs (NOVA_DEBUG / NOVA_QUIET) use the free system voice: ElevenLabs credits are only spent when a person runs Novella
    if (settings.elevenKey && !process.env.NOVA_DEBUG && !process.env.NOVA_QUIET) {
      try {
        // with-timestamps: the same voice, plus when each character is spoken, so the ticker shows each word as she says it
        const res = await netFetch(`https://api.elevenlabs.io/v1/text-to-speech/${settings.voiceId || 'cgSgspJ2msm6clMCkdW9'}/with-timestamps?output_format=mp3_44100_128`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'xi-api-key': settings.elevenKey },
          body: JSON.stringify({ text, model_id: 'eleven_flash_v2_5' }),
        });
        if (res.ok) {
          const j = await res.json();
          audio = Buffer.from(j.audio_base64, 'base64');
          words = wordTimes(j.alignment); align = j.alignment;   // per character: the ticker's words and chibi Nova's mouth
        } else log('elevenlabs', res.status);
      } catch (e) { log('elevenlabs', e.message); }
    }
    if (gen !== hushed) return;
    const id = ++playId;
    ticker?.webContents.send('ticker', { kind: 'nova', id, text, words, rate: settings.rate || 1 });
    duck(true); saying = text;
    await new Promise(resolve => {
      played.set(id, resolve);
      shell.webContents.send('play', { id, audio, text, align, rate: settings.rate || 1, lang: settings.lang || 'en-IN' });
      setTimeout(resolve, Math.max(60000, (text.length * 130) / (settings.rate || 1))); // only a safety net: about twice as long as the text takes to say
    });
    duck(false); saying = '';
  }).catch(() => {});
  return voiceQueue;
}
// a video or song playing in any tab drops to a quarter while she talks, then comes back, like a phone's assistant
// ponytail: element volume only; players drawing sound through Web Audio don't duck
const DUCK = on => `document.querySelectorAll('video,audio').forEach(m => { if (${on}) { if (m.__novaVol == null && !m.paused) { m.__novaVol = m.volume; m.volume = m.__novaDucked = m.volume * 0.25; } } else if (m.__novaVol != null) { if (Math.abs(m.volume - m.__novaDucked) < 0.01) m.volume = m.__novaVol; delete m.__novaVol; } })`; // a volume set while she talked stays
let ducked = [];
function duck(on) {
  if (on) ducked = tabs.filter(t => !t.asleep && /^https?:/.test(t.view.webContents.getURL())); // the script itself only touches media that is playing
  for (const t of ducked) t.view.webContents.executeJavaScript(DUCK(on)).catch(() => {});
  if (!on) ducked = [];
}
// what was heard and said goes to the shell (its hidden live region, for screen readers) and to the ticker (for eyes)
function caption(c) {
  shell?.webContents.send('caption', c);
  ticker?.webContents.send('ticker', { kind: 'caption', kind2: c.kind, text: c.text });
}
function hush() {
  duck(false);
  hushed++;
  shell?.webContents.send('hush');
  ticker?.webContents.send('ticker', { kind: 'hush' });
  for (const r of played.values()) r();
  played.clear();
}

// "Noah, play music" is shown as "Nova, play music": the recogniser's guess at her name is not worth showing
// A frame has no content script to say whether its box is a secret (a bank's card form looks like any other), so no box in one is
// typed into. A player's shortcuts and rich text editors still work. Anything unclear counts as a box.
async function frameTakesKeys(wc) {
  const f = wc.focusedFrame;
  if (!f || f === wc.mainFrame) return false;
  const js = `(() => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; return !e || !/^(INPUT|TEXTAREA|SELECT|IFRAME|FRAME)$/.test(e.tagName); })()`;
  return (await Promise.race([f.executeJavaScript(js).catch(() => false), new Promise(r => setTimeout(r, 1000, false))])) === true;
}
let addressedFn = null, keyTypesText = () => true; // until the brain has loaded, every key counts as typing
import(pathToFileURL(path.join(EXT, 'agent.js')).href).then(m => { addressedFn = m.addressed; keyTypesText = m.typesText; });
function named(text) {
  const name = areas.local.name || 'Nova';
  const rest = addressedFn?.(text, name);
  return rest == null ? text : `${name}, ${rest}`;
}

// ---------- ears: ElevenLabs realtime speech-to-text (Scribe), one socket kept open while listening ----------
const EARS_LANG = { 'en-IN': 'en', 'hi-IN': 'hi', 'ta-IN': 'ta', 'kn-IN': 'kn', 'te-IN': 'te' };
const ears = {
  on: false, ws: null, ready: false, lang: 'en', backlog: [],
  async key() { return (await (await globalThis.fetch('nova-ext:keys.local.json')).json()).elevenKey; },
  // raw 16 kHz PCM from the mic goes out as base64 JSON chunks; we commit ourselves when the voice line hears the user stop
  send(b) { this.ws.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: Buffer.from(b).toString('base64'), commit: false, sample_rate: 16000 })); },
  async listen(on) {
    this.on = on;
    // macOS asks the user once, for the whole app; without it the microphone opens but hears only silence
    if (on && process.platform === 'darwin' && !(await systemPreferences.askForMediaAccess('microphone').catch(() => false)))
      caption({ kind: 'error', text: "I can't hear you: macOS is blocking the microphone. Allow it in System Settings, Privacy and Security, Microphone." });
    if (this.on !== on) return; // switched again while macOS was asking
    shell?.webContents.send('mic', on);
    if (!on) return this.close();
    this.lang = EARS_LANG[(await area('local').get('lang')).lang || 'en-IN'] || 'en';
    if (wakeMissing) caption({ kind: 'error', text: 'Her name is being listened for online: the on-device wake word isn\'t installed (run npm run fetch-model in nova).' });
    if (gateOpen()) this.open();
  },
  async open() {
    if (this.ws || this.opening) return;
    const turn = (this.opening = {}); // one at a time; close() while the key is being read cancels it
    const key = await this.key().catch(() => '');
    if (this.opening !== turn) return;
    this.opening = null;
    if (!key) return caption({ kind: 'error', text: 'Add an ElevenLabs key to hear you.' });
    const ws = (this.ws = new WebSocket(`wss://api.elevenlabs.io/v1/speech-to-text/realtime?model_id=scribe_v3_live&audio_format=pcm_16000&language_code=${this.lang}&keyterms=${encodeURIComponent(areas.local.name || 'Nova')}`, { headers: { 'xi-api-key': key } }));
    this.ready = false;
    // a session that never says it's started would hold every word in the backlog forever
    clearTimeout(this.readyTimer);
    this.readyTimer = setTimeout(() => this.ws === ws && !this.ready && this.recycle('no session_started after 8 s'), 8000);
    ws.on('message', (d, bin) => {
      if (bin) return;
      const m = JSON.parse(d);
      const t = m.message_type;
      if (t !== 'partial_transcript' || m.text) log('ears <-', t, (m.text || '').slice(0, 80));
      if (t === 'session_started' && this.ws === ws) { this.ready = true; log('ears ready', m.session_id || ''); for (const b of this.backlog.splice(0)) this.send(b); }
      else if (t === 'partial_transcript') { m.text = unfill(m.text); if (m.text) { this.partial = m.text; caption({ kind: 'partial', text: this.heardSoFar(m.text) }); bargeIn(m.text); } } // later partials replace earlier ones
      else if (t === 'committed_transcript') this.final(m.text);
      else if (/error/.test(t || '')) log('ears error', JSON.stringify(m).slice(0, 200));
    });
    ws.on('close', () => { if (this.ws !== ws) return; this.ws = null; this.ready = false; if (this.on && gateOpen()) setTimeout(() => this.on && gateOpen() && this.open(), 400); }); // leases expire: reconnect
    ws.on('error', e => log('ears socket', e.message));
  },
  // providers send finals in pieces; one utterance = everything final until the voice line says the user stopped
  utter: '', heardSoFar(delta) { return named((this.utter + ' ' + delta).trim()); },
  final(text) {
    text = unfill(text);
    // our commit can beat the recogniser to the last words: an empty final while the preview has words means those words
    if (!text?.trim()) text = this.partial;
    this.partial = '';
    if (text?.trim()) this.utter = (this.utter + ' ' + text.trim()).trim();
    caption({ kind: 'partial', text: named(this.utter) });
    if (this.committed && this.utter) this.flush();
  },
  flush() {
    const text = this.utter.trim();
    this.utter = ''; this.committed = false; this.partial = '';
    clearTimeout(this.flushTimer);
    if (!text) return;
    caption({ kind: 'heard', text: named(text) });
    if (setupLive()) return area('session').set({ setupHeard: { text, t: Date.now() } });
    toBrain({ type: 'heard', text });
  },
  // what the user used to do by hand with the mic button: a new microphone stream and a new session
  recycle(why) {
    log('ears stuck, starting fresh:', why);
    this.close();
    shell?.webContents.send('mic', false);
    setTimeout(() => { if (!this.on) return; shell?.webContents.send('mic', true); if (gateOpen()) this.open(); }, 300);
  },
  close() { clearTimeout(this.readyTimer); const ws = this.ws; this.ws = this.opening = null; this.ready = false; try { ws?.close(); } catch {} },
};
// Barge-in: the user talking over her cuts her off, like talking over a person. Her own voice leaking into the mic
// comes back in her words, so it never counts; her name or three words of the user's own do.
// ponytail: a TV talking over her while the gate is open can cut her off too; voice ID (if on) already filters it
// "mm-hmm", "hmm", "um", "uh", "erm" are never words for Nova: dropped from every partial and final ("uh-huh" stays, it can be a yes)
const FILL = /(^|[\s,.!?;:(\[])(?:m+-?h+m+|m{2,}|h+m+|u+m+|u+h+|e+r+m+)(?=[\s,.!?…;:)\]]|$)[,.!?…;:)\]]*/giu;
const unfill = s => String(s || '').replace(FILL, '$1').replace(/[([]\s*(?=\s|$)/g, '').replace(/\s{2,}/g, ' ').replace(/^[\s,.!?…;:]+/, '').trim();
function bargeIn(heard) {
  if (!saying) return;
  const words = x => String(x).toLowerCase().split(/[^\p{L}\p{M}\p{N}']+/u).filter(w => w.length > 1);
  const own = new Set(words(saying)), mine = words(heard).filter(w => !own.has(w));
  if (addressedFn?.(heard, areas.local.name || 'Nova') == null && mine.length < 3) return;
  log('barge-in: the user talked over her', JSON.stringify(heard.slice(0, 60)));
  hush();
}
// ---------- the mic gate: with the name gate on, audio stays on this computer until the local wake word hears her name ----------
// It stays open while she talks, works, waits for a yes/no, and for 10 s after (follow-ups need no name), then hangs up.
// ponytail: if the wake model fails to load she streams as before (logged); fail-closed would leave a blind user with no assistant
let wake = null;
const gate = { until: 0, ring: [] };
// ---------- first-run setup: the welcome page holds her ears, no name needed, and gets what was heard (it matches answers to its own buttons) ----------
const setupVoice = { wc: null, was: false };
const setupLive = () => setupVoice.wc && !setupVoice.wc.isDestroyed() && /welcome\.html/.test(setupVoice.wc.getURL());
function setupListen(wc, on) {
  if (on) {
    if (!setupLive()) { setupVoice.was = ears.on; wc.once('destroyed', () => setupVoice.wc === wc && setupListen(wc, false)); wc.on('did-navigate', () => setupVoice.wc === wc && setupListen(wc, false)); }
    setupVoice.wc = wc;
    if (ears.on) ears.open(); else ears.listen(true);
  } else if (setupVoice.wc) { setupVoice.wc = null; if (!setupVoice.was) ears.listen(false); }
  return true;
}
function gateOpen() {
  if (setupLive()) return true;
  if (!wake || (areas.local.wake || 'on') !== 'on') return true;
  const a = globalThis.__accessnull, s = a?.state();
  if (a?.busy() || s?.running || s?.pending) { if (process.env.NOVA_DEBUG && Date.now() >= gate.until) log('gate held open', JSON.stringify({ busy: a.busy(), running: s.running, pending: s.pending })); gate.until = Math.max(gate.until, Date.now() + 10000); }
  return Date.now() < gate.until;
}
function startWake() {
  try {
    wake = createWake({ name: areas.local.name || 'Nova', userData: app.getPath('userData'), log, onHit: k => {
      log('wake word heard', k);
      gate.until = Date.now() + 12000;
      ears.backlog = gate.ring.splice(0); // the name itself (last 2 s) goes first, so the brain hears "Nova, …"
      if (ears.on) ears.open();
    } });
  } catch (e) { wake = null; wakeMissing = true; log('wake word unavailable, streaming as before:', e.message); }
}
let wakeMissing = false; // said out loud on the voice line when listening starts: the privacy promise doesn't hold without it
storageListeners.push(c => { if (c.name && wake) wake.setName(c.name.newValue || 'Nova'); });
// ---------- the microphone: voice ID first (only the enrolled voice gets through), then the name gate, then the ears ----------
function hear(b) {
  if (!gateOpen()) {
    if (gate.wasOpen) { gate.wasOpen = false; log('mic gate closed'); }
    if (ears.ws) ears.close(); // nothing more leaves
    gate.ring.push(b); gate.ring.splice(0, gate.ring.length - 20);
    return wake.feed(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  }
  gate.wasOpen = true;
  if (ears.ready && ears.ws?.readyState === 1) ears.send(b);
  else { ears.backlog.push(b); ears.backlog.splice(0, ears.backlog.length - 40); if (!ears.ws) ears.open(); }
}
function endUtterance() {
  log('utterance end', gateOpen() ? '' : '(her name was not heard, so nothing was sent)');
  if (!ears.ws || ears.ws.readyState !== 1) return;
  ears.committed = true;
  ears.ws.send(JSON.stringify({ message_type: 'input_audio_chunk', audio_base_64: '', commit: true, sample_rate: 16000 }));
  clearTimeout(ears.flushTimer);
  ears.flushTimer = setTimeout(() => ears.flush(), 1200); // a commit always gets a final; this is only a safety net
}
// Voice ID holds each utterance until 1.5 s of it (or all of it, if shorter) has been compared with the enrolled voiceprint.
// Yours: everything held goes on, and the rest streams live. Anyone else's (the TV, a friend, her own voice): dropped here.
// ponytail: one voiceprint, one person; a family would need several prints and a "who is this" step
const VID_JUDGE_S = 1.5, VID_SHORT_EASE = 0.15, VID_LEARN = 0.12;
const vid = { frames: [], state: 'listen', enrol: null, log: [], ignored: 0, passed: 0 };
const vidOn = () => areas.local.voiceIdOn === 'on' && areas.local.voicePrint?.length > 0 && voiceid.available();
const secsOf = frames => frames.reduce((n, b) => n + b.length, 0) / 32000;
function judge() {
  const pcm = voiceid.join(vid.frames), secs = pcm.length / 16000;
  const print = Float32Array.from(areas.local.voicePrint), mine = voiceid.embed(pcm), score = voiceid.similarity(print, mine);
  const thr = (voiceid.THRESHOLDS[areas.local.voiceIdStrict] || voiceid.THRESHOLDS.normal) - (secs < VID_JUDGE_S ? VID_SHORT_EASE : 0);
  const ok = score >= thr;
  vid.state = ok ? 'me' : 'other';
  ok ? vid.passed++ : vid.ignored++;
  vid.log.push({ t: Date.now(), secs: +secs.toFixed(2), score: +score.toFixed(3), thr: +thr.toFixed(2), ok }); vid.log.splice(0, vid.log.length - 30);
  log('voice id', ok ? 'you' : 'not you, ignored', score.toFixed(3), '>=', thr.toFixed(2), secs.toFixed(1) + 's');
  // a confident match nudges the voiceprint, so it follows your voice through colds and new microphones
  if (ok && secs >= VID_JUDGE_S && score >= thr + VID_LEARN) areas.local.voicePrint = Array.from(voiceid.average([print, print, print, print, print, print, print, print, print, mine])), persist();
  if (ok) for (const f of vid.frames) hear(f);
  vid.frames = [];
}
ipcMain.on('pcm', (_e, buf) => {
  const b = Buffer.from(buf);
  if (vid.enrol) return void vid.enrol.frames.push(b); // enrolling: nothing goes anywhere else
  if (!ears.on) return;
  if (!vidOn()) return hear(b);
  if (vid.state === 'me') return hear(b);
  if (vid.state === 'other') return;
  vid.frames.push(b);
  if (secsOf(vid.frames) >= VID_JUDGE_S) judge();
});
// the voice line heard the user stop talking: ask for the final words, hand them to the brain
ipcMain.on('utterance-end', () => {
  if (vid.enrol) return enrolTake();
  if (vidOn()) { if (vid.state === 'listen' && vid.frames.length) judge(); const s = vid.state; vid.state = 'listen'; vid.frames = []; if (s !== 'me') return; }
  endUtterance();
});
// ---------- enrolling: three sentences read aloud make the voiceprint ----------
const ENROL_TAKES = 3;
function enrolState(extra = {}) { area('session').set({ voiceEnrol: vid.enrol ? { takes: vid.enrol.takes.length, need: ENROL_TAKES, ...extra } : { done: true, ...extra } }); }
function enrolStart() {
  if (!voiceid.available()) return { ok: false, error: 'The voice model is not installed. Run npm run fetch-model in nova.' };
  vid.enrol = { frames: [], takes: [] };
  shell?.webContents.send('mic', true); // the microphone, without the ears: nothing is sent anywhere while enrolling
  enrolState();
  return { ok: true };
}
function enrolTake() {
  const e = vid.enrol, pcm = voiceid.join(e.frames), secs = pcm.length / 16000;
  e.frames = [];
  if (secs < 1.8) return enrolState({ tooShort: true });
  e.takes.push(voiceid.embed(pcm));
  if (e.takes.length < ENROL_TAKES) return enrolState();
  const print = voiceid.average(e.takes);
  const spread = Math.min(...e.takes.map(t => voiceid.similarity(print, t)));
  vid.enrol = null;
  shell?.webContents.send('mic', ears.on);
  if (spread < 0.6) { log('voice id: takes disagree', spread.toFixed(2)); return enrolState({ done: false, failed: 'The three takes sounded like different voices. Try again somewhere quiet.' }); }
  area('local').set({ voicePrint: Array.from(print), voiceIdOn: 'on', voiceIdSince: Date.now() });
  enrolState({ ok: true });
}
function enrolCancel() { vid.enrol = null; shell?.webContents.send('mic', ears.on); enrolState({ cancelled: true }); }
storageListeners.push(c => { if (c.lang && ears.on) { ears.close(); ears.listen(true); } });
storageListeners.push(c => c.panel && layout());

// ---------- the voice line asks for things ----------
// ---------- chibi Nova out on a page (guide.js in the page preload) ----------
// The page asks to "enter": the shell plays her flip over the strip and reports the x where she went over; the page copy
// of her drops in there. She stays tied to that tab: switching tabs or loading a new page sends her home to the strip.
let guideWc = null, chibiCls = [], chibiOut = null;
function guideHome(tellPage) {
  if (tellPage && guideWc && !guideWc.isDestroyed()) guideWc.send('guide', { gone: true });
  guideWc = null; shell?.webContents.send('chibi', { cmd: 'back' });
}
ipcMain.handle('guide', async (e, m) => {
  if (m.op !== 'enter' || !shell) return null;
  const t = tabs.find(t => t.view.webContents === e.sender);
  if (!t || t.id !== activeId) return { refused: true };
  if (guideWc && guideWc !== e.sender) guideHome(true);
  guideWc = e.sender; guideWc.send('guide', { state: chibiCls });
  const out = await new Promise(ok => { chibiOut = ok; shell.webContents.send('chibi', { cmd: 'out' }); setTimeout(() => ok(null), 1500); });
  chibiOut = null;
  return out?.x == null ? null : { x: out.x - t.view.getBounds().x };
});
ipcMain.on('guide-left', e => { if (guideWc === e.sender) guideHome(); });

ipcMain.on('shell', async (_e, m) => {
  if (m.type === 'chibi-out') return chibiOut?.(m);
  if (m.type === 'chibi-state') { chibiCls = m.cls; if (guideWc && !guideWc.isDestroyed()) guideWc.send('guide', { state: m.cls }); return; }
  const t = active();
  if (m.type === 'navigate') {
    const q = m.text.trim();
    // an address goes straight there; anything else is a request for Nova
    if (/^nova:\/\//i.test(q)) t.view.webContents.loadURL(resolve(q));
    else if (/^\?/.test(q)) t.view.webContents.loadURL(searchUrl(q.slice(1).trim())); // "?words" is a plain web search
    else if (/^(https?:\/\/|www\.)|^[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(q)) t.view.webContents.loadURL(/^https?:/.test(q) ? q : 'https://' + q);
    else toBrain({ type: 'heard', text: q, typed: true });
  }
  else if (m.type === 'say') toBrain({ type: 'heard', text: m.text, typed: true });
  else if (m.type === 'back') t?.view.webContents.navigationHistory.goBack();
  else if (m.type === 'forward') t?.view.webContents.navigationHistory.goForward();
  else if (m.type === 'reload') t?.view.webContents.reload();
  else if (m.type === 'home') t?.view.webContents.loadURL(START);
  else if (m.type === 'newTab') newTab();
  else if (m.type === 'dashboard') chrome.nova.openDashboard();
  else if (m.type === 'panel') area('local').set({ panel: (m.on ?? areas.local.panel === 'off') ? 'on' : 'off' });
  else if (m.type === 'select') select(m.id);
  else if (m.type === 'group-toggle') groupOp('toggle', groups.get(m.id)?.name);
  else if (m.type === 'close') closeTab(m.id);
  else if (m.type === 'mute') chrome.nova.mute(m.id, !tabs.find(x => x.id === m.id)?.view.webContents.isAudioMuted());
  else if (m.type === 'stopAll') toBrain({ type: 'stop', all: true });
  else if (m.type === 'toggle') commandListeners.forEach(f => f('toggle-listen'));
  else if (m.type === 'stop') toBrain({ type: 'stop' });
  else if (m.type === 'confirm') toBrain({ type: 'confirm', ok: m.ok });
  else if (m.type === 'height') { shellH = m.h; shellSide = m.side || 0; layout(); }
  else if (m.type === 'hole') { pageRect = m.page?.width ? m.page : null; appRect = m.app; layout(); }
  else if (m.type === 'webapp') webApp(m.url);
  else if (m.type === 'open') newTab(m.url);
  else if (m.type === 'bookmark') toggleBookmark();
  else if (m.type === 'tab-menu') tabMenu(m.id);
  else if (m.type === 'find') findIn(m);
  else if (m.type === 'download-open') openDownload(m.id);
  else if (m.type === 'chrome-colors') { try { win.setTitleBarOverlay({ color: m.color, symbolColor: m.symbol, height: m.height }); } catch {} }
  else if (m.type === 'sideHeight') { if (m.h !== sideH || (m.w || SIDE_W) !== sideW) { sideH = m.h; sideW = m.w || SIDE_W; layout(); } }
  else if (m.type === 'voice-start') ticker?.webContents.send('ticker', { kind: 'nova-start', id: m.id, text: m.text });
  else if (m.type === 'ticker') { tickerH = m.show ? m.h : 0; layout(); }
  else if (m.type === 'sheet') { sheetOpen = m.open; layout(); }
  else if (m.type === 'look') {
    const { remodel } = await import(pathToFileURL(path.join(EXT, 'agent.js')).href);
    const settings = await getSettings();
    const r = await remodel(t.id, settings, m.view).catch(e => ({ say: "That page can't be changed." }));
    caption({ kind: 'nova', text: r.say });
    pushView();
  }
});
async function pushView() {
  const t = active();
  const cur = await toPage(t.id, { type: 'applyView', view: null }, 3000).catch(() => null);
  const { views = {} } = await area('local').get('views');
  let host = '';
  try { host = new URL(t.view.webContents.getURL()).hostname; } catch {}
  shell.webContents.send('view', { host, view: cur, saved: !!views[host] });
}
ipcMain.on('want-view', pushView);
// a site's own notification (new mail, a message): Nova reads it out
ipcMain.on('site-note', (e, n) => {
  let host = '';
  try { host = new URL(e.sender.getURL()).hostname; } catch {}
  // the page only claims it: a site the user never allowed notifications for can't make Nova talk, nor can a private tab
  let allowed = false; try { allowed = areas.local.sitePerms?.[new URL(e.sender.getURL()).origin]?.notifications === true; } catch {}
  const t = tabOf(e.sender);
  if (!allowed || t?.private) return;
  if (t) t.notifies = true; // keep it awake from now on
  toBrain({ type: 'siteNote', title: String(n.title || '').slice(0, 120), body: String(n.body || '').slice(0, 200), host });
});

// ---------- dashboard ----------
// Spent = how far the Speko balance has dropped since this session started / since the day's first start.
// Speko's usage endpoint reports totalCost 0 for chat calls, so the balance is the only honest number (ears + brain).
// ponytail: a top-up mid-session would read as negative spend; clamped to 0, re-baseline on top-up if it matters.
let sessionStart = null;
async function spekoBalance() {
  const r = await netFetch('https://api.speko.dev/v1/usage', { headers: { Authorization: `Bearer ${keysFile().spekoKey}` } }).catch(() => null);
  return r?.ok ? (await r.json()).balanceUsd ?? null : null;
}
async function spend() {
  const now = await spekoBalance();
  if (now == null) return null;
  sessionStart ||= { balance: now, t: Date.now() };
  const today = new Date().toLocaleDateString('en-CA');
  if (areas.local.spendDay?.date !== today) await area('local').set({ spendDay: { date: today, balance: now } });
  return { balanceUsd: now, session: Math.max(0, sessionStart.balance - now), sessionSince: sessionStart.t, today: Math.max(0, areas.local.spendDay.balance - now) };
}
const keysFile = () => JSON.parse(fs.readFileSync(path.join(EXT, 'keys.local.json'), 'utf8'));
ipcMain.handle('dash', (e, m) => isOurs(e.sender.getURL()) ? dashOp(m) : null);
async function dashOp(m) {
  if (m.op === 'balance') return spend();
  if (m.op === 'sites') {
    // sites that keep you signed in here: cookies in the browser profile, grouped by site
    const all = await session.fromPartition('persist:nova').cookies.get({});
    const by = {};
    for (const c of all) { const d = siteOf(c.domain); (by[d] ||= { site: d, cookies: 0, session: false }).cookies++; if (/sess|auth|token|login|sid|user/i.test(c.name)) by[d].session = true; }
    return Object.values(by).sort((a, b) => b.session - a.session || b.cookies - a.cookies);
  }
  if (m.op === 'signout') {
    const ses = session.fromPartition('persist:nova');
    for (const c of await ses.cookies.get({})) if (m.site && siteOf(c.domain) === m.site) await ses.cookies.remove(`http${c.secure ? 's' : ''}://${c.domain.replace(/^\./, '')}${c.path}`, c.name);
    return true;
  }
  if (m.op === 'forget') {
    await area('local').set({ prefs: [], views: {}, history: [], transcript: [], sitePerms: {}, usage: {}, downloadList: [], userName: '' });
    fs.rmSync(path.join(app.getPath('userData'), 'transcripts'), { recursive: true, force: true });
    return true;
  }
  if (m.op === 'transcripts') return desktop.openPath(path.join(app.getPath('userData'), 'transcripts'));
  if (m.op === 'models') { const k = keysFile(); return { quick: k.model, careful: k.smartModel, vision: k.visionModel, voice: `ElevenLabs ${VOICE_NAMES[areas.local.voiceId] || 'Jessica'}`, ears: 'ElevenLabs Scribe realtime' }; }
}
// ids → names for the Spending card; the full list with sample lines is in pages/settings.html
const VOICE_NAMES = { cgSgspJ2msm6clMCkdW9: 'Jessica', FGY2WhTYpPnrIDTdsKH5: 'Laura', EXAVITQu4vr4xnSDxMaL: 'Sarah', Xb7hH8MSUJpSbSDYk0k2: 'Alice', pFZP5JQG7iQjIQuC4Bku: 'Lily', SAz9YHcvj6GT2YYXdXww: 'River', N2lVS1w4EtoT3dr4eOWO: 'Callum', JBFqnCBsd6RMkjVDRZzb: 'George' };
function openSheet(which) { shell?.webContents.send('open-sheet', which); }

// ---------- keys: Alt+Shift+A talk, Esc stop, Ctrl+L address, Ctrl+T/W tabs ----------
function keys(e, input) {
  if (input.type !== 'keyDown') return;
  input = asPcKey(process.platform, input);
  const k = input.key.toLowerCase();
  if (input.alt && input.shift && k === 'a') { e.preventDefault(); commandListeners.forEach(f => f('toggle-listen')); }
  else if (input.control && k === 'l') { e.preventDefault(); shell.webContents.focus(); shell.webContents.send('focus-address'); }
  else if (input.control && k === 'f') { e.preventDefault(); shell.webContents.focus(); shell.webContents.send('find', { open: true }); }
  else if (input.control && k === 'd') { e.preventDefault(); toggleBookmark(); }
  else if (input.control && k === 'h') { e.preventDefault(); openPage('history'); }
  else if (input.control && k === 'j') { e.preventDefault(); openPage('downloads'); }
  else if (input.control && input.shift && k === 'b') { e.preventDefault(); area('local').set({ bmbar: (areas.local.bmbar || 'on') === 'on' ? 'off' : 'on' }); }
  else if (input.control && k === 'r') { e.preventDefault(); active()?.view.webContents.reload(); }
  else if (input.control && k === 'tab') { e.preventDefault(); const i = tabs.indexOf(active()); if (tabs.length) select(tabs[(i + (input.shift ? -1 : 1) + tabs.length) % tabs.length].id); }
  else if (input.control && /^[1-9]$/.test(k)) { e.preventDefault(); const tt = k === '9' ? tabs.at(-1) : tabs[+k - 1]; if (tt) select(tt.id); }
  else if (input.control && input.shift && k === 't') { e.preventDefault(); chrome.nova.reopen(); }
  else if (input.control && input.shift && k === 'n') { e.preventDefault(); newTab(START, { private: true }); }
  else if (input.control && k === 't') { e.preventDefault(); newTab(); }
  else if (input.control && k === 'w') { e.preventDefault(); closeTab(activeId); }
  else if (input.control && ['=', '+', '-', '0'].includes(k) && active()) { e.preventDefault(); features.run('zoom', k === '-' ? 'out' : k === '0' ? 'reset' : 'in', active().view.webContents); }
  else if (input.alt && k === 'arrowleft') { e.preventDefault(); active()?.view.webContents.navigationHistory.goBack(); }
  else if (k === 'f5') { e.preventDefault(); active()?.view.webContents.reload(); }
}

// downloads go straight to Downloads (no Save dialog a blind user can't see), and Nova says when they finish
const downloads = [];
const taken = new Set(); // names given to downloads still running: their files may not exist yet
function watchDownloads(ses, priv = false) {
  ses.on('will-download', (_e, item) => {
    const dir = features.downloadDir();
    let name = item.getFilename(), p = path.join(dir, name);
    for (let n = 1; fs.existsSync(p) || taken.has(p); n++) p = path.join(dir, name.replace(/(\.[^.]*)?$/, ` (${n})$1`)); // never overwrite
    item.setSavePath(p);
    taken.add(p);
    const d = { id: Date.now() + Math.random(), name: path.basename(p), path: p, url: item.getURL(), t: Date.now(), state: 'downloading', percent: 0 };
    downloads.push(d);
    const save = () => priv || area('local').set({ downloadList: [...(areas.local.downloadList || []).filter(x => x.id !== d.id), { ...d }].slice(-50) });
    save();
    let last = 0;
    item.on('updated', () => { d.percent = item.getTotalBytes() ? Math.round(100 * item.getReceivedBytes() / item.getTotalBytes()) : 0; if (Date.now() - last > 1000) { last = Date.now(); save(); } });
    item.once('done', (_ev, state) => {
      taken.delete(p);
      d.state = state; d.percent = 100;
      const kb = item.getReceivedBytes() / 1024;
      d.size = kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.round(kb)} KB`;
      save();
      toBrain({ type: 'downloaded', name: d.name, folder: path.basename(dir), ok: state === 'completed', size: kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.round(kb)} KB` });
    });
  });
}

let getSettings, askUser;
// site permissions: camera, mic, location and notifications are asked once per site, by voice or the Yes/No buttons,
// and remembered (settings → Site permissions to change). Full screen and copy are harmless; everything else is refused.
const ASKED = { media: 'use your microphone or camera', geolocation: 'know your location', notifications: 'show you notifications' };
const permKey = (perm, d) => perm === 'media' ? `media:${[...(d?.mediaTypes || ['audio'])].sort().join('+')}` : perm;
// the user signed in on a page themselves: offer to save it. The origin is the sender's real address, not anything the page says.
ipcMain.on('login-seen', (e, d) => {
  if (e.sender.session !== session.fromPartition('persist:nova')) return; // private tabs remember nothing
  vault.offer(e.sender.getURL(), d?.username, d?.password, askUser).catch(err => log('vault:', err.message));
});
function permissions(s, priv) {
  // Nova's own pages (the voice line with her microphone, the dashboard) are files we ship, never a website: always allowed
  // (a file: page that isn't ours, such as a saved web page, gets nothing)
  const ours = url => String(url || '').startsWith(OURS);
  s.setPermissionCheckHandler((wc, perm, origin, d) => ours(d?.requestingUrl || (/^file:/.test(origin) ? wc?.getURL() : origin)) || ['fullscreen', 'clipboard-sanitized-write'].includes(perm) || (!priv && areas.local.sitePerms?.[origin]?.[perm] === true));
  s.setPermissionRequestHandler(async (_wc, perm, cb, d) => {
    if (ours(d?.requestingUrl) || ['fullscreen', 'clipboard-sanitized-write'].includes(perm)) return cb(true);
    if (!ASKED[perm] || !askUser) return cb(false);
    let origin = 'null';
    try { origin = new URL(d?.requestingUrl).origin; } catch {}
    if (origin === 'null') return cb(false); // a sandboxed or data: frame has no address to name or remember: refused
    const key = permKey(perm, d);
    const saved = areas.local.sitePerms?.[origin]?.[key];
    if (saved != null) return cb(saved);
    const ok = await askUser(`${new URL(origin).hostname.replace(/^www\./, '')} wants to ${ASKED[perm]}. Allow it?`).catch(() => false);
    if (!priv) { const all = areas.local.sitePerms || {}; all[origin] = { ...all[origin], [key]: ok, ...(perm !== 'media' && { [perm]: ok }) }; areas.local.sitePerms = all; persist(); }
    cb(ok);
  });
}
// ---------- Novella's own pages ----------
function openPage(name, hash = '') {
  const u = page(name), t = tabs.find(x => x.view.webContents.getURL().startsWith(u));
  if (t) { select(t.id); if (hash) t.view.webContents.loadURL(u + '#' + hash); } else newTab(u + (hash ? '#' + hash : ''));
}
function toggleBookmark() {
  const t = active(); if (!t) return;
  const url = t.view.webContents.getURL();
  if (!/^https?:/.test(url)) return;
  const all = areas.local.bookmarks || [];
  area('local').set({ bookmarks: all.some(b => b.url === url) ? all.filter(b => b.url !== url) : [...all, { url, title: t.view.webContents.getTitle() || url, t: Date.now() }] });
}
function findIn({ q, next, back }) {
  const wc = active()?.view.webContents; if (!wc) return;
  if (!q) { wc.stopFindInPage('clearSelection'); shell.webContents.send('find', { result: { matches: 0 } }); return; }
  wc.findInPage(q, { forward: !back, findNext: !next });
}
function openDownload(id) {
  const d = (areas.local.downloadList || []).find(x => x.id === id);
  if (d?.state === 'completed' && fs.existsSync(d.path)) desktop.openPath(d.path); else if (d) desktop.showItemInFolder(d.path);
}
// right-click on a page: the usual browser menu, plus asking Nova. Native menus: screen readers read them.
function pageMenu(wc, p) {
  const sel = p.selectionText?.trim(), link = p.linkURL, img = p.mediaType === 'image' ? p.srcURL : '';
  const items = [];
  if (link) items.push({ label: 'Open link in new tab', click: () => newTab(link, { activate: false }) }, { label: 'Open link in private tab', click: () => newTab(link, { private: true }) },
    { label: 'Copy link address', click: () => clipboard.writeText(link) }, { label: 'Bookmark this link', click: () => area('local').set({ bookmarks: [...(areas.local.bookmarks || []), { url: link, title: p.linkText || link, t: Date.now() }] }) }, { type: 'separator' });
  if (img) items.push({ label: 'Open image in new tab', click: () => newTab(img) }, { label: 'Save image', click: () => wc.downloadURL(img) }, { label: 'Copy image', click: () => wc.copyImageAt(p.x, p.y) },
    { label: 'Ask Nova what this image shows', click: () => toBrain({ type: 'heard', text: 'Describe the image I just right-clicked on this page.', typed: true }) }, { type: 'separator' });
  if (p.isEditable) items.push({ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, { type: 'separator' });
  else if (sel) items.push({ role: 'copy' }, { label: `Search the web for “${sel.slice(0, 30)}${sel.length > 30 ? '…' : ''}”`, click: () => newTab(searchUrl(sel)) },
    { label: 'Ask Nova about this', click: () => toBrain({ type: 'heard', text: `Explain this, from the page I'm on: "${sel.slice(0, 600)}"`, typed: true }) },
    { label: 'Read this out loud', click: () => speakAs(sel.slice(0, 2000)) }, { type: 'separator' });
  if (!link && !img && !sel && !p.isEditable) items.push(
    { label: 'Back', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
    { label: 'Forward', enabled: wc.navigationHistory.canGoForward(), click: () => wc.navigationHistory.goForward() },
    { label: 'Reload', click: () => wc.reload() }, { type: 'separator' },
    { label: 'Bookmark this page', click: () => toggleBookmark() }, { label: 'Save page as PDF', click: () => features.run('pdf', null, wc) }, { label: 'Print…', click: () => wc.print() },
    { label: 'Find on page', click: () => shell.webContents.send('find', { open: true }) }, { type: 'separator' },
    { label: 'Ask Nova about this page', click: () => toBrain({ type: 'heard', text: 'What is this page about? Briefly.', typed: true }) });
  items.push({ type: 'separator' }, { label: 'Inspect', click: () => wc.inspectElement(p.x, p.y) });
  Menu.buildFromTemplate(items.filter((x, i, a) => !(x.type === 'separator' && (i === 0 || a[i - 1].type === 'separator')))).popup({ window: win });
}
const speakAs = text => getSettings().then(st => speak(text, st)).catch(() => {});
// what the toolbar, menus and sidebar do that features.js doesn't: so every button is also something Nova can do
async function browserOp(op, arg, t) {
  const wc = t?.view.webContents, a = String(arg || '').trim(), i = t && info(t), apps = areas.local.webApps || DEFAULT_APPS;
  const PANELS = { tasks: 'nova', errands: 'nova', nova: 'nova', bookmarks: 'bookmarks', history: 'history', downloads: 'downloads', notes: 'notes' };
  switch (op) {
    case 'forward': if (!wc?.navigationHistory.canGoForward()) return { ok: false, error: 'there is no page to go forward to' }; wc.navigationHistory.goForward(); return { ok: true, did: 'went forward' };
    case 'reload': wc?.reload(); return { ok: true, did: 'reloaded the page' };
    case 'duplicate': newTab(i.url); return { ok: true, did: 'duplicated the tab' };
    case 'import': { const r = importBookmarks(/edge/i.test(a) ? 'edge' : 'chrome'); return r.ok ? { ok: true, did: `imported ${r.count} bookmarks` } : r; }
    case 'open_downloads_folder': desktop.openPath(features.downloadDir()); return { ok: true, did: 'opened the downloads folder' };
    case 'setup': wc?.loadURL(resolve('nova://welcome')); return { ok: true, did: 'opened the setup' };
    case 'panel': { // a sidebar panel, or one of the user's web apps by name
      const app = apps.find(x => a && x.title.toLowerCase().includes(a.toLowerCase()));
      const name = PANELS[a.toLowerCase()] || app?.url;
      if (!name) return { ok: false, error: `no sidebar panel called ${a}; there are ${Object.keys(PANELS).join(', ')}, ${apps.map(x => x.title).join(', ')}` };
      shell.webContents.send('open-panel', name); return { ok: true, did: `opened ${a} in the sidebar` };
    }
    case 'add_app':
      if (!/^https?:/.test(i?.url || '')) return { ok: false, error: 'only a website can go in the sidebar' };
      if (!apps.some(x => x.url === i.url)) await area('local').set({ webApps: [...apps, { url: i.url, title: i.title }] });
      return { ok: true, did: `added ${i.title} to the sidebar` };
    case 'remove_app': {
      const keep = apps.filter(x => !x.title.toLowerCase().includes(a.toLowerCase()));
      if (!a || keep.length === apps.length) return { ok: false, error: `no sidebar app called ${a}; there are ${apps.map(x => x.title).join(', ')}` };
      await area('local').set({ webApps: keep }); return { ok: true, did: `removed ${a} from the sidebar` };
    }
    case 'note': { // add a line to the sidebar notes, or read them (empty value)
      const now = areas.local.noteText || '';
      if (!a) return { ok: true, did: 'read the notes', text: now || 'the notes are empty' };
      await area('local').set({ noteText: (now ? now.replace(/\n*$/, '\n') : '') + a }); return { ok: true, did: `added to the notes: ${a}` };
    }
  }
  return features.run(op, arg, wc);
}
// the sidebar's apps until the user changes them (the same list as in shell.js)
const DEFAULT_APPS = [{ url: 'https://web.whatsapp.com/', title: 'WhatsApp' }, { url: 'https://music.youtube.com/', title: 'YouTube Music' }];
// right-click on a tab
function tabMenu(id) {
  const t = tabs.find(x => x.id === id); if (!t) return;
  const i = info(t), wc = t.view.webContents;
  Menu.buildFromTemplate([
    { label: 'New tab', click: () => newTab() },
    { label: 'Reload', click: () => wc.reload() },
    { label: 'Duplicate', click: () => newTab(i.url) },
    { label: i.pinned ? 'Unpin' : 'Pin', click: () => groupOp(i.pinned ? 'unpin' : 'pin', null, id) },
    { label: i.muted ? 'Unmute site' : 'Mute site', click: () => chrome.nova.mute(id, !i.muted) },
    { label: i.group ? 'Remove from group' : 'Add to a new group', click: () => groupOp(i.group ? 'ungroup' : 'group', null, id) },
    { label: 'Add to the sidebar', enabled: /^https?:/.test(i.url), click: () => { const apps = areas.local.webApps || DEFAULT_APPS; if (!apps.some(a => a.url === i.url)) area('local').set({ webApps: [...apps, { url: i.url, title: i.title }] }); } },
    { type: 'separator' },
    { label: 'Close', click: () => closeTab(id) },
    { label: 'Close other tabs', click: () => tabs.filter(x => x.id !== id).map(x => x.id).forEach(closeTab) },
    { label: 'Reopen closed tab', enabled: closed.length > 0, click: () => chrome.nova.reopen() },
  ]).popup({ window: win });
}
// the door for Novella's own pages: only senders whose address is inside browser/pages get through
ipcMain.handle('internal', async (e, m) => {
  if (!isOurs(e.sender.getURL())) throw new Error('not allowed');
  const t = tabOf(e.sender);
  switch (m.op) {
    case 'get': return area(m.area === 'session' ? 'session' : 'local').get(m.keys);
    case 'set': return area(m.area === 'session' ? 'session' : 'local').set(m.obj);
    case 'open': return m.newTab ? newTab(m.url) && true : (t ? (t.view.webContents.loadURL(resolve(m.url)), true) : false);
    case 'say': return toBrain({ type: 'heard', text: String(m.text || '').slice(0, 500), typed: true });
    case 'tasks': return toBrain({ type: 'getTasks' });
    case 'search': return t?.view.webContents.loadURL(searchUrl(m.q));
    case 'dl-open': return openDownload(m.id);
    case 'dl-show': { const d = (areas.local.downloadList || []).find(x => x.id === m.id); return d && desktop.showItemInFolder(d.path); }
    case 'dl-folder': return desktop.openPath(features.downloadDir());
    case 'dl-pick': { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] }); if (!r.canceled) return features.run('download_folder', r.filePaths[0]); return null; }
    case 'dl-dir': return features.downloadDir();
    case 'vault-sites': return vault.sites();
    case 'vault-forget': return vault.forget(m.name);
    case 'ext-list': return session.fromPartition('persist:nova').extensions.getAllExtensions().map(e => ({ id: e.name, name: e.name, version: e.version }));
    case 'ext-remove': return extensions.remove(m.id);
    case 'import': return importBookmarks(m.from);
    case 'setup-voice': return setupListen(e.sender, !!m.on);
    case 'speak': if (m.cut) hush(); return speakAs(String(m.text || '').slice(0, 300));
    case 'setup-done': { const first = !areas.local.setupDone; setupListen(e.sender, false); await area('local').set({ setupDone: true }); if (first) { shell.webContents.send('setup', false); if (!process.env.NOVA_QUIET) commandListeners.forEach(f => f('toggle-listen')); } if (t) t.view.webContents.loadURL(START); return true; }
    case 'dash': return dashOp(m.data || {});
    case 'version': return app.getVersion();
    case 'voiceid-start': return enrolStart();
    case 'voiceid-cancel': return enrolCancel();
    case 'voiceid-clear': return area('local').set({ voicePrint: [], voiceIdOn: 'off' });
    case 'voiceid-status': return { available: voiceid.available(), enrolled: !!areas.local.voicePrint?.length, on: vidOn(), ignored: vid.ignored, passed: vid.passed, log: vid.log.slice(-8) };
  }
});
// Chrome and Edge keep bookmarks in a plain JSON file; passwords and history are locked or in SQLite, so only bookmarks come over
function importBookmarks(from) {
  const file = bookmarkFiles(process.platform, process.env, app.getPath('home'), from, path.join).find(f => fs.existsSync(f));
  if (!file) return { ok: false, error: `${from === 'edge' ? 'Edge' : 'Chrome'} has no bookmarks on this computer.` };
  const out = [], walk = (n, folder) => { if (n.type === 'url') out.push({ url: n.url, title: n.name, folder, t: Date.now() }); for (const c of n.children || []) walk(c, n.type === 'folder' && n.name !== 'Bookmarks bar' && n.name !== 'Favorites bar' ? n.name : folder); };
  const roots = JSON.parse(fs.readFileSync(file, 'utf8')).roots || {};
  walk(roots.bookmark_bar || {}, 'Bookmarks bar'); walk(roots.other || {}, 'Imported'); walk(roots.synced || {}, 'Imported');
  const have = new Set((areas.local.bookmarks || []).map(b => b.url)), fresh = out.filter(b => /^https?:/.test(b.url) && !have.has(b.url));
  area('local').set({ bookmarks: [...(areas.local.bookmarks || []), ...fresh] });
  return { ok: true, count: fresh.length };
}
// a Mac takes copy, paste, hide and quit from the app's menu. No close or reload items: those keys are Novella's own (keys())
if (process.platform === 'darwin') app.whenReady().then(() => Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' },
  { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }] }])));
app.whenReady().then(async () => {
  Object.assign(areas.local, loadStore());
  // the Notes panel used to share its key with the "read notifications" setting, which overwrote it
  if (typeof areas.local.notes === 'string' && !/^(on|off)$/.test(areas.local.notes)) { areas.local.noteText ??= areas.local.notes; delete areas.local.notes; persist(); }
  features.init(areas.local, () => area('local').set({ bookmarks: areas.local.bookmarks || [] })); // a save also tells the shell (bookmarks bar, star)
  // a download that was running when Novella closed didn't finish
  if (areas.local.downloadList) areas.local.downloadList = areas.local.downloadList.map(d => d.state === 'downloading' ? { ...d, state: 'interrupted' } : d);
  // retention: the in-app transcript keeps 1 day unless the user chose otherwise (0 = keep nothing)
  const keepDays = +(areas.local.keepDays ?? 1);
  if (areas.local.transcript) areas.local.transcript = areas.local.transcript.filter(e => e.t > Date.now() / 1000 - keepDays * 86400);
  globalThis.__novaNoLog = () => !!active()?.private || +(areas.local.keepDays ?? 1) === 0; // the brain asks before writing anything lasting
  txWritten = areas.local.transcript?.at(-1)?.t || 0; // already on disk from last time
  // she waits for her name unless the user said "stay on": people talk near her, and everything she hears could become a task
  if (!areas.local.wakeChosen) areas.local.wake = 'on';
  startWake();
  // `npm run demo`: back to the settings the demo expects, keeping logins (they live in the browser profile, not here)
  if (process.argv.includes('--demo-reset')) Object.assign(areas.local, { lang: 'en-IN', narrate: 'on', tier: 'cheap', rate: '1', wake: 'on', wakeChosen: false, views: {} }), persist();
  watchDownloads(session.fromPartition('persist:nova'));
  spend(); // the session's starting balance
  for (const s of [session.defaultSession, session.fromPartition('persist:nova')]) {
    s.setUserAgent(UA);
    permissions(s, false);
  }
  const priv = session.fromPartition('nova-private');
  priv.setUserAgent(UA);
  permissions(priv, true); // private tabs ask every time and remember nothing
  watchDownloads(priv, true); // a private tab's downloads stay out of the list
  await extensions.loadAll(); // before the first tab, so content scripts reach it
  win = new BaseWindow({ width: 1440, height: 900, minWidth: 720, minHeight: 480, title: 'Novella', icon: path.join(HERE, process.platform === 'win32' ? 'icon.ico' : 'icon.png'), ...(process.platform === 'darwin' && { trafficLightPosition: { x: 16, y: 19 } }),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#0B0B0D', symbolColor: '#F4F4EF', height: 52 }, backgroundColor: '#141418' }); // Street colours until the shell sends the theme's
  // an app ID no shortcut carries leaves Windows guessing the taskbar icon (a blank page): name it here
  if (process.platform === 'win32') win.setAppDetails?.({ appId: APP_ID, appIconPath: path.join(HERE, 'icon.ico'), relaunchDisplayName: process.argv.includes('--building') ? 'NovellaBuilding' : 'Novella' });
  shell = new WebContentsView({ webPreferences: { preload: path.join(HERE, 'shell-preload.cjs'), contextIsolation: true, sandbox: true } });
  shell.setBackgroundColor('#00000000');
  shell.webContents.on('before-input-event', (e, input) => keys(e, input));
  shell.webContents.on('console-message', e => log('line:', e.message));
  win.contentView.addChildView(shell);
  // ready once its own scripts have run: waiting for the full load meant waiting for web fonts, and no network meant no browser
  const shellUp = new Promise(ok => shell.webContents.once('dom-ready', ok));
  shell.webContents.loadFile(path.join(HERE, 'shell.html')).catch(e => log('shell:', e.message));
  await shellUp;
  // chibi Nova's eyes follow the cursor over the page too, not only over the voice line (the shell only gets its own pointer events)
  // ponytail: 20 Hz poll while the window has focus; an input hook would need a native module
  let lastCur = '';
  setInterval(() => {
    if (!win || win.isDestroyed() || !win.isFocused() || shell.webContents.isDestroyed()) return;
    const p = screen.getCursorScreenPoint(), b = win.getContentBounds(), key = p.x + ',' + p.y;
    if (key !== lastCur) { lastCur = key; shell.webContents.send('cursor', { x: p.x - b.x, y: p.y - b.y }); }
  }, 50);
  side = new WebContentsView({ webPreferences: { preload: path.join(HERE, 'shell-preload.cjs'), contextIsolation: true, sandbox: true } });
  side.setBackgroundColor('#00000000');
  side.webContents.on('before-input-event', (e, input) => keys(e, input));
  win.contentView.addChildView(side);
  side.webContents.loadFile(path.join(HERE, 'tasks.html'));
  ticker = new WebContentsView({ webPreferences: { preload: path.join(HERE, 'shell-preload.cjs'), contextIsolation: true, sandbox: true } });
  ticker.setBackgroundColor('#00000000'); // the drawer slides in over the page
  ticker.webContents.on('before-input-event', (e, input) => keys(e, input));
  ticker.webContents.on('console-message', e => log('ticker:', e.message));
  ticker.setVisible(false);
  win.contentView.addChildView(ticker);
  ticker.webContents.loadFile(path.join(HERE, 'ticker.html'));
  win.on('resize', layout);
  win.on('closed', () => app.quit());

  // Nova's brain: the extension's own service worker code, unchanged
  ({ getSettings, askUser } = await import(pathToFileURL(path.join(EXT, 'background.js')).href));
  const asked = process.argv.find(a => /^https?:\/\//.test(a));
  const restore = !asked && !process.env.NOVA_QUIET && !process.argv.includes('--demo-reset') ? (areas.local.openTabs || []).slice(0, 12) : [];
  const quiet = !!process.env.NOVA_QUIET;
  const startup = areas.local.startup || 'restore'; // where I left off (as before), Nova's start page, or a site
  if (!quiet && !asked && !areas.local.setupDone) newTab(page('welcome')); // first run: the walkthrough (skippable)
  else if (restore.length && startup === 'restore') { restore.forEach((u, k) => newTab(u, { activate: k === 0 })); select(tabs[0].id); }
  else newTab(asked || (startup === 'site' && /^https?:/.test(areas.local.startupUrl || '') ? areas.local.startupUrl : START));
  shell.webContents.send('boot', { splash: !quiet && areas.local.vibe !== 'calm' });
  if (!process.env.NOVA_QUIET && areas.local.setupDone) setTimeout(() => commandListeners.forEach(f => f('toggle-listen')), 600); // first run: the welcome page does the talking
  if (!areas.local.setupDone) shell.webContents.send('setup', true); // first run: only the welcome page, no browser around it until setup ends
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { if (persistTimer) { clearTimeout(persistTimer); saveStore(); } }); // the last change before quitting isn't lost

// test hooks (Playwright's Electron driver reaches main-process globals)
globalThis.__nova = {
  tabs: () => tabs.map(info),
  caption, // tests: what the ears would show, without a microphone
  wake: () => (wake ? 'on' : wakeMissing ? 'missing' : 'not started'),
  views: () => ({ ticker: ticker?.getVisible() ? ticker.getBounds() : null, side: side?.getVisible() ? side.getBounds() : null, page: active()?.view.getBounds() }),
  async shot(dir) {
    fs.writeFileSync(path.join(dir, 'line.png'), (await shell.webContents.capturePage()).toPNG());
    fs.writeFileSync(path.join(dir, 'page.png'), (await active().view.webContents.capturePage()).toPNG());
    if (side?.getVisible?.() !== false && side.getBounds().width) fs.writeFileSync(path.join(dir, 'side.png'), (await side.webContents.capturePage()).toPNG());
  },
  heard: text => toBrain({ type: 'heard', text }),
  voiceId: () => ({ on: vidOn(), state: vid.state, log: vid.log, ignored: vid.ignored, passed: vid.passed }),
  enrolFrom: wavs => { const prints = wavs.map(f => { const b = fs.readFileSync(f); return voiceid.embed(new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length))); }); return area('local').set({ voicePrint: Array.from(voiceid.average(prints)), voiceIdOn: 'on' }); },
  shotTab: async (dir, name) => fs.writeFileSync(path.join(dir, name), (await active().view.webContents.capturePage()).toPNG()),
  exec: js => active().view.webContents.executeJavaScript(js),
  execTab: (id, js) => tabs.find(t => t.id === id).view.webContents.executeJavaScript(js),
  activeId: () => activeId,
  shotOf: async (id, file) => fs.writeFileSync(file, (await tabs.find(t => t.id === id).view.webContents.capturePage(undefined, { stayHidden: true })).toPNG()),
  userData: () => app.getPath('userData'),
};

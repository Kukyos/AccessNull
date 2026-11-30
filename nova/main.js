// AccessNull: a browser built around Nova. Electron main process.
// Nova's brain is the same code as the extension (extension/background.js + agent.js); this file gives it a
// `chrome` it can talk to (tabs, storage, messaging, screenshots), her ears (Speko streaming speech-to-text)
// and her voice (ElevenLabs), and draws the window: Nova's voice line on top, the page below.
import { app, BaseWindow, WebContentsView, ipcMain, session, shell as desktop, Notification, safeStorage, screen } from 'electron';
import * as extensions from './extensions.js';
import * as vault from './vault.js';
import * as features from './features.js';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import WebSocket from 'ws';
import { createWake } from './wake.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.join(HERE, '..', 'extension');
const START = pathToFileURL(path.join(HERE, 'start.html')).href;
const DASH = pathToFileURL(path.join(HERE, 'dashboard.html')).href;
const UA = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
// Google sign-in is the exception: it rejects a Chromium-looking UA from Electron but accepts Electron's honest one
// (freedom-browser#1326, orca#11518). ponytail: host list + UA swap; if Google tightens again, hand sign-in to the system browser.
const STOCK_UA = app.userAgentFallback;
const GOOGLE_AUTH = /^https:\/\/accounts\.(google|youtube)\.com\//i;
const uaFor = url => GOOGLE_AUTH.test(url) ? STOCK_UA : UA;
app.userAgentFallback = UA; // sites (WhatsApp, Google) turn away browsers they don't recognise
app.setName('AccessNull');
app.setAppUserModelId?.('AccessNull.Nova');
// automated runs get their own profile, so tests never touch the user's logins or settings
if (process.env.NOVA_QUIET || process.env.NOVA_DEBUG) app.setPath('userData', app.getPath('userData') + '-test'); // its own taskbar entry and icon, not Electron's
// tests: feed a WAV file in as the microphone
if (process.env.NOVA_FAKE_MIC) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-file-for-fake-audio-capture', process.env.NOVA_FAKE_MIC);
}

let win, shell, side, ticker, shellH = 150, shellSide = 0, sheetOpen = false, fullTab = null, sideH = 0, sideW = 0, tickerH = 0; // shellSide: width of the tab sidebar (0 = tabs on top); tickerH: the transcript drawer, 0 when hidden
const SIDE_W = 340; // the floating task pills, top right over the page // fullTab: a page showing a video full screen
const log = (...a) => process.env.NOVA_DEBUG && console.log('[nova]', ...a);

// ---------- storage: chrome.storage.local in a JSON file, session in memory ----------
// encrypted at rest with the Windows login (DPAPI via safeStorage): memory, history and settings are unreadable to other accounts
const STORE = () => path.join(app.getPath('userData'), 'nova-storage.bin');
const OLD_STORE = () => path.join(app.getPath('userData'), 'nova-storage.json');
function loadStore() {
  try { return JSON.parse(safeStorage.decryptString(fs.readFileSync(STORE()))); } catch {}
  let d = {};
  try { d = JSON.parse(fs.readFileSync(OLD_STORE(), 'utf8')); } catch { return d; }
  try { fs.rmSync(OLD_STORE()); } catch {} // one-time move from the plaintext file; a failed delete must not lose the settings
  return d;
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
      const light = Object.fromEntries(Object.entries(changes).filter(([k]) => !['transcript', 'trace', 'history', 'openTabs'].includes(k)));
      if (Object.keys(light).length) for (const wc of [shell?.webContents, ...tabs.map(t => t.view.webContents)]) wc && !wc.isDestroyed() && wc.send('storage-changed', light, name);
    },
    async remove(keys) { for (const k of [].concat(keys)) delete data[k]; if (name === 'local') persist(); },
  };
}
let persistTimer;
function persist() { clearTimeout(persistTimer); persistTimer = setTimeout(() => fs.writeFileSync(STORE(), safeStorage.encryptString(JSON.stringify(areas.local))), 300); }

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
    pinned: !!t.pinned, group: t.group || null, groupName: groups.get(t.group)?.name || null };
}
// opts.activate=false: a background task's tab, loaded out of sight; opts.private: its own throwaway cookies, no history
function newTab(url = START, { activate = true, private: priv = false } = {}) {
  if (/^nova:\/\/dashboard/i.test(url)) url = DASH;
  const dash = url === DASH;
  const view = new WebContentsView({
    webPreferences: dash
      ? { preload: path.join(HERE, 'dash-preload.cjs'), contextIsolation: true, sandbox: true }
      // backgroundThrottling off: a hidden tab doing an errand must run its timers at full speed (typing, waiting)
      : { preload: path.join(HERE, 'page-preload.cjs'), partition: priv ? 'nova-private' : 'persist:nova', contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false },
  });
  const t = { id: nextId++, view, seen: activate ? Date.now() : 0, private: priv };
  tabs.push(t);
  const wc = view.webContents;
  wc.on('media-started-playing', () => pushTabs());
  wc.on('media-paused', () => pushTabs());
  wc.on('audio-state-changed', () => pushTabs());
  wc.on('page-title-updated', () => !priv && visited(wc));
  wc.on('did-navigate', () => features.applyZoom(wc)); // each site keeps its own zoom
  wc.setWindowOpenHandler(({ url }) => { wc.loadURL(url); return { action: 'deny' }; }); // no surprise windows: one journey, one tab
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
  win.contentView.addChildView(view);
  if (/^https?:/.test(url)) extensions.ready.then(() => view.webContents.loadURL(url)); // see extensions.js: ready
  else view.webContents.loadURL(url);
  if (activate) select(t.id); else layout(), pushTabs();
  return t;
}
function select(id) {
  activeId = id;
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
function layout() {
  if (!win) return;
  const { width, height } = win.getContentBounds();
  const top = fullTab === activeId ? 0 : shellH;
  const left = top === 0 ? 0 : shellSide; // tabs down the side: the page sits right of them
  shell.setVisible(top !== 0);
  // side tabs: the shell fills the window underneath, and the page view goes on top of it at its spot
  if (left) shell.setBounds({ x: 0, y: 0, width, height }), win.contentView.addChildView(shell);
  for (const t of tabs) {
    t.view.setVisible(t.id === activeId);
    t.view.setBounds({ x: left, y: top, width: Math.max(0, width - left), height: Math.max(0, height - top) });
    if (left && t.id === activeId) win.contentView.addChildView(t.view);
  }
  // the transcript drawer slides over the top of the page (never pushing it down), only while someone is talking
  const showTicker = ticker && top !== 0 && tickerH > 0;
  ticker?.setVisible(!!showTicker);
  if (showTicker) {
    ticker.setBounds({ x: left, y: top, width: Math.max(0, width - left), height: tickerH });
    win.contentView.addChildView(ticker);
  }
  // task pills dock on the right edge of the page; the view is exactly the pills' size, so the rest of the page stays clickable
  const showSide = side && top !== 0 && areas.local.panel !== 'off' && sideH > 0 && width > 500;
  side?.setVisible(!!showSide);
  if (side) {
    const w = Math.min(sideW || SIDE_W, width - left);
    side.setBounds({ x: width - w, y: top + 64, width: w, height: Math.min(sideH, Math.max(0, height - top - 80)) });
    win.contentView.addChildView(side); // above the page, below the voice line
  }
  // the voice line covers the whole window only while a sheet is open (with side tabs it always does, under the page)
  if (!left || sheetOpen) {
    shell.setBounds({ x: 0, y: 0, width, height: sheetOpen || left ? height : top });
    win.contentView.addChildView(shell); // keep it on top
  }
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
    getPlatformInfo: async () => ({ os: 'win' }),
    openOptionsPage: () => openSheet('settings'),
    async sendMessage(msg) {
      if (msg.target === 'offscreen') return msg.type === 'speak' ? speak(msg.text, msg.settings) : hush();
      if (msg.type === 'listen') ears.listen(msg.on);
      shell?.webContents.send('brain', msg); // 'ui' and 'listen' are for the voice line
      if (msg.type === 'ui') {
        ticker?.webContents.send('ticker', { kind: 'ui', ui: msg.ui }); // her questions wait in the ticker
        if (msg.ui?.state === 'confirm') ticker?.webContents.focus(); // so Tab and Enter reach its Yes/No
      }
      if (msg.type === 'tasks') side?.webContents.send('brain', msg);
    },
  },
  storage: { local: area('local'), session: area('session'), onChanged: event(storageListeners) },
  tabs: {
    async query(q = {}) { if (q.active) { const t = active(); return t ? [info(t)] : []; } return tabs.map(info); },
    async create({ url, active: on } = {}) { if (/^nova:\/\/dashboard/i.test(url || '')) return chrome.nova.openDashboard(), info(active()); return info(newTab(url, { activate: on !== false })); },
    async remove(ids) { for (const id of [].concat(ids)) closeTab(id); },
    async get(id) { const t = tabs.find(x => x.id === id); if (!t) throw new Error('no tab'); return info(t); },
    async update(id, { url, active: on }) { if (/^nova:\/\/dashboard/i.test(url || '')) return chrome.nova.openDashboard(), info(active()); const t = tabs.find(x => x.id === id); if (on) select(id); if (url) { t.pending = url; t.asleep = null; extensions.ready.then(() => t.view.webContents.loadURL(url)).catch(() => {}); } return info(t); },
    async goBack(id) { tabs.find(x => x.id === id)?.view.webContents.navigationHistory.goBack(); },
    sendMessage: (id, msg) => toPage(id, msg),
    async captureVisibleTab() { return 'data:image/jpeg;base64,' + (await active().view.webContents.capturePage()).toJPEG(60).toString('base64'); },
  },
  scripting: { executeScript: async () => [] }, // the preload is in every page already
  offscreen: { hasDocument: async () => true, createDocument: async () => {} },
  action: { onClicked: event(clickListeners) },
  // what only a browser can do for her: real key presses, true full screen, her own dashboard
  nova: {
    extensions: { install: extensions.install, check: extensions.check, list: extensions.list, remove: extensions.remove },
    groups: (op, name, tabId) => groupOp(op, name, tabId),
    browser: (op, arg, tabId) => features.run(op, arg, tabs.find(x => x.id === tabId)?.view.webContents),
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
        const key = NAMES[parts.at(-1).toLowerCase()] || parts.at(-1);
        const modifiers = parts.slice(0, -1).map(m => m.toLowerCase().replace(/^ctrl$/, 'control').replace(/^cmd$/, 'meta'));
        for (let n = 0; n < Math.min(20, times || 1); n++) {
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
    openDownloads: () => desktop.openPath(app.getPath('downloads')),
    async openDashboard() {
      const t = tabs.find(x => x.view.webContents.getURL() === DASH);
      if (t) select(t.id); else newTab(DASH);
    },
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

// ---------- voice out: ElevenLabs (key stays here), played by the voice line so the mic's echo cancelling hears it ----------
let voiceQueue = Promise.resolve(), playId = 0, hushed = 0;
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
    let audio = null, words = null;
    if (settings.elevenKey) {
      try {
        // with-timestamps: the same voice, plus when each character is spoken, so the ticker shows each word as she says it
        const res = await netFetch(`https://api.elevenlabs.io/v1/text-to-speech/${settings.voiceId || 'EXAVITQu4vr4xnSDxMaL'}/with-timestamps?output_format=mp3_44100_128`, {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'xi-api-key': settings.elevenKey },
          body: JSON.stringify({ text, model_id: 'eleven_flash_v2_5' }),
        });
        if (res.ok) {
          const j = await res.json();
          audio = Buffer.from(j.audio_base64, 'base64');
          words = wordTimes(j.alignment);
        } else log('elevenlabs', res.status);
      } catch (e) { log('elevenlabs', e.message); }
    }
    if (gen !== hushed) return;
    const id = ++playId;
    ticker?.webContents.send('ticker', { kind: 'nova', id, text, words, rate: settings.rate || 1 });
    duck(true);
    await new Promise(resolve => {
      played.set(id, resolve);
      shell.webContents.send('play', { id, audio, text, rate: settings.rate || 1, lang: settings.lang || 'en-IN' });
      setTimeout(resolve, 60000);
    });
    duck(false);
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
let addressedFn = null;
import(pathToFileURL(path.join(EXT, 'agent.js')).href).then(m => (addressedFn = m.addressed));
function named(text) {
  const name = areas.local.name || 'Nova';
  const rest = addressedFn?.(text, name);
  return rest == null ? text : `${name}, ${rest}`;
}

// ---------- ears: Speko streaming speech-to-text, one socket kept open while listening ----------
const SPEKO_LANG = { 'en-IN': 'en', 'hi-IN': 'hi', 'ta-IN': 'ta', 'kn-IN': 'kn', 'te-IN': 'te' };
const ears = {
  on: false, ws: null, ready: false, lang: 'en', backlog: [],
  async key() { return (await (await globalThis.fetch('nova-ext:keys.local.json')).json()).spekoKey; },
  async listen(on) {
    this.on = on;
    shell?.webContents.send('mic', on);
    if (!on) return this.close();
    this.lang = SPEKO_LANG[(await area('local').get('lang')).lang || 'en-IN'] || 'en';
    if (wakeMissing) caption({ kind: 'error', text: 'Her name is being listened for online: the on-device wake word isn\'t installed (run npm run fetch-model in nova).' });
    if (gateOpen()) this.open();
  },
  async open() {
    if (this.ws) return;
    const key = await this.key();
    if (!key) return caption({ kind: 'error', text: 'Add a Speko key to hear you.' });
    const ws = (this.ws = new WebSocket('wss://router.speko.dev/v1/stt/stream', { headers: { Authorization: `Bearer ${key}`, 'Idempotency-Key': `nova-${Date.now()}-${Math.random().toString(36).slice(2)}` } }));
    this.ready = false;
    ws.on('open', () => ws.send(JSON.stringify({
      type: 'session.configure',
      routing: this.lang === 'en' ? { mode: 'explicit', model: 'soniox/stt-rt-v6' } : { mode: 'auto', objective: 'latency' },
      audio: { encoding: 'pcm_s16le', sample_rate_hz: 16000, channels: 1 }, language: this.lang,
    })));
    ws.on('message', (d, bin) => {
      if (bin) return;
      const m = JSON.parse(d);
      if (m.type !== 'usage.updated') log('ears <-', m.type, (m.text || '').slice(0, 80));
      if (m.type === 'session.ready') { this.ready = true; log('ears ready', JSON.stringify(m.route)); for (const b of this.backlog.splice(0)) ws.send(b); }
      else if (m.type === 'transcript.delta') { this.partial = (this.partial || '') + ' ' + m.text; caption({ kind: 'partial', text: this.heardSoFar(m.text) }); }
      else if (m.type === 'transcript.final') this.final(m.text);
      else if (m.type === 'error') log('ears error', JSON.stringify(m).slice(0, 200));
    });
    ws.on('close', () => { this.ws = null; this.ready = false; if (this.on && gateOpen()) setTimeout(() => this.on && gateOpen() && this.open(), 400); }); // leases expire: reconnect
    ws.on('error', e => log('ears socket', e.message));
  },
  // providers send finals in pieces; one utterance = everything final until the voice line says the user stopped
  utter: '', heardSoFar(delta) { return named((this.utter + ' ' + delta).trim()); },
  final(text) {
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
    toBrain({ type: 'heard', text });
  },
  close() { const ws = this.ws; this.ws = null; try { ws?.send(JSON.stringify({ type: 'session.close' })); ws?.close(); } catch {} },
};
// ---------- the mic gate: with the name gate on, audio stays on this computer until the local wake word hears her name ----------
// It stays open while she talks, works, waits for a yes/no, and for 10 s after (follow-ups need no name), then hangs up.
// ponytail: if the wake model fails to load she streams as before (logged); fail-closed would leave a blind user with no assistant
let wake = null;
const gate = { until: 0, ring: [] };
function gateOpen() {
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
ipcMain.on('pcm', (_e, buf) => {
  if (!ears.on) return;
  const b = Buffer.from(buf);
  if (!gateOpen()) {
    if (gate.wasOpen) { gate.wasOpen = false; log('mic gate closed'); }
    if (ears.ws) ears.close(); // nothing more leaves
    gate.ring.push(b); gate.ring.splice(0, gate.ring.length - 20);
    return wake.feed(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  }
  gate.wasOpen = true;
  if (ears.ready && ears.ws?.readyState === 1) ears.ws.send(b);
  else { ears.backlog.push(b); ears.backlog.splice(0, ears.backlog.length - 40); if (!ears.ws) ears.open(); }
});
// the voice line heard the user stop talking: ask for the final words, hand them to the brain
ipcMain.on('utterance-end', () => {
  log('utterance end');
  if (!ears.ws || ears.ws.readyState !== 1) return;
  ears.committed = true;
  ears.ws.send(JSON.stringify({ type: 'input.commit' }));
  clearTimeout(ears.flushTimer);
  ears.flushTimer = setTimeout(() => ears.flush(), 1200); // a commit always gets a final; this is only a safety net
});
storageListeners.push(c => { if (c.lang && ears.on) { ears.close(); ears.listen(true); } });
storageListeners.push(c => c.panel && layout());

// ---------- the voice line asks for things ----------
ipcMain.on('shell', async (_e, m) => {
  const t = active();
  if (m.type === 'navigate') {
    const q = m.text.trim();
    // an address goes straight there; anything else is a request for Nova
    if (/^nova:\/\/dashboard/i.test(q)) chrome.nova.openDashboard();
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
  const t = tabOf(e.sender);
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
ipcMain.handle('dash', async (_e, m) => {
  if (m.op === 'balance') return spend();
  if (m.op === 'sites') {
    // sites that keep you signed in here: cookies in the browser profile, grouped by site
    const all = await session.fromPartition('persist:nova').cookies.get({});
    const by = {};
    for (const c of all) { const d = c.domain.replace(/^\./, '').split('.').slice(-2).join('.'); (by[d] ||= { site: d, cookies: 0, session: false }).cookies++; if (/sess|auth|token|login|sid|user/i.test(c.name)) by[d].session = true; }
    return Object.values(by).sort((a, b) => b.session - a.session || b.cookies - a.cookies);
  }
  if (m.op === 'signout') {
    const ses = session.fromPartition('persist:nova');
    for (const c of await ses.cookies.get({})) if (c.domain.replace(/^\./, '').endsWith(m.site)) await ses.cookies.remove(`http${c.secure ? 's' : ''}://${c.domain.replace(/^\./, '')}${c.path}`, c.name);
    return true;
  }
  if (m.op === 'forget') {
    await area('local').set({ prefs: [], views: {}, history: [], transcript: [], sitePerms: {}, usage: {} });
    fs.rmSync(path.join(app.getPath('userData'), 'transcripts'), { recursive: true, force: true });
    return true;
  }
  if (m.op === 'transcripts') return desktop.openPath(path.join(app.getPath('userData'), 'transcripts'));
  if (m.op === 'models') { const k = keysFile(); return { quick: k.model, careful: k.smartModel, vision: k.visionModel, voice: 'ElevenLabs Sarah', ears: 'Speko streaming (Soniox)' }; }
});
function openSheet(which) { shell?.webContents.send('open-sheet', which); }

// ---------- keys: Alt+Shift+A talk, Esc stop, Ctrl+L address, Ctrl+T/W tabs ----------
function keys(e, input) {
  if (input.type !== 'keyDown') return;
  const k = input.key.toLowerCase();
  if (input.alt && input.shift && k === 'a') { e.preventDefault(); commandListeners.forEach(f => f('toggle-listen')); }
  else if (input.control && k === 'l') { e.preventDefault(); shell.webContents.focus(); shell.webContents.send('focus-address'); }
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
function watchDownloads(ses) {
  ses.on('will-download', (_e, item) => {
    const dir = features.downloadDir();
    let name = item.getFilename(), p = path.join(dir, name);
    for (let n = 1; fs.existsSync(p); n++) p = path.join(dir, name.replace(/(\.[^.]*)?$/, ` (${n})$1`)); // never overwrite
    item.setSavePath(p);
    const d = { name: path.basename(p), state: 'downloading', percent: 0 };
    downloads.push(d);
    item.on('updated', () => { d.percent = item.getTotalBytes() ? Math.round(100 * item.getReceivedBytes() / item.getTotalBytes()) : 0; });
    item.once('done', (_ev, state) => {
      d.state = state; d.percent = 100;
      const kb = item.getReceivedBytes() / 1024;
      toBrain({ type: 'downloaded', name: d.name, ok: state === 'completed', size: kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.round(kb)} KB` });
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
  const ours = url => /^file:/.test(url || '');
  s.setPermissionCheckHandler((_wc, perm, origin, d) => ours(d?.requestingUrl || origin) || ['fullscreen', 'clipboard-sanitized-write'].includes(perm) || (!priv && areas.local.sitePerms?.[origin]?.[perm] === true));
  s.setPermissionRequestHandler(async (_wc, perm, cb, d) => {
    if (ours(d?.requestingUrl) || ['fullscreen', 'clipboard-sanitized-write'].includes(perm)) return cb(true);
    if (!ASKED[perm] || !askUser) return cb(false);
    const origin = new URL(d?.requestingUrl || 'about:blank').origin, key = permKey(perm, d);
    const saved = areas.local.sitePerms?.[origin]?.[key];
    if (saved != null) return cb(saved);
    const ok = await askUser(`${new URL(origin).hostname.replace(/^www\./, '')} wants to ${ASKED[perm]}. Allow it?`);
    if (!priv) { const all = areas.local.sitePerms || {}; all[origin] = { ...all[origin], [key]: ok, ...(perm !== 'media' && { [perm]: ok }) }; areas.local.sitePerms = all; persist(); }
    cb(ok);
  });
}
app.whenReady().then(async () => {
  Object.assign(areas.local, loadStore());
  features.init(areas.local, persist);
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
  watchDownloads(priv);
  await extensions.loadAll(); // before the first tab, so content scripts reach it
  win = new BaseWindow({ width: 1440, height: 900, minWidth: 720, minHeight: 480, title: 'AccessNull', icon: path.join(HERE, 'icon.ico'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#0B0B0D', symbolColor: '#F4F4EF', height: 44 }, backgroundColor: '#141418' }); // Street colours until the shell sends the theme's
  shell = new WebContentsView({ webPreferences: { preload: path.join(HERE, 'shell-preload.cjs'), contextIsolation: true, sandbox: true } });
  shell.setBackgroundColor('#00000000');
  shell.webContents.on('before-input-event', (e, input) => keys(e, input));
  shell.webContents.on('console-message', e => log('line:', e.message));
  win.contentView.addChildView(shell);
  await shell.webContents.loadFile(path.join(HERE, 'shell.html'));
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
  if (restore.length) { restore.forEach((u, k) => newTab(u, { activate: k === 0 })); select(tabs[0].id); }
  else newTab(asked || START);
  if (!process.env.NOVA_QUIET) setTimeout(() => commandListeners.forEach(f => f('toggle-listen')), 600);
});
app.on('window-all-closed', () => app.quit());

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
  shotTab: async (dir, name) => fs.writeFileSync(path.join(dir, name), (await active().view.webContents.capturePage()).toPNG()),
  exec: js => active().view.webContents.executeJavaScript(js),
  execTab: (id, js) => tabs.find(t => t.id === id).view.webContents.executeJavaScript(js),
  activeId: () => activeId,
  shotOf: async (id, file) => fs.writeFileSync(file, (await tabs.find(t => t.id === id).view.webContents.capturePage(undefined, { stayHidden: true })).toPNG()),
  userData: () => app.getPath('userData'),
};

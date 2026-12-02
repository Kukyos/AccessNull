// Novella (formerly AccessNull): a browser built around Nova. Electron main process.
// Nova's brain is the same code as the extension (extension/background.js + agent.js); this file gives it a
// `chrome` it can talk to (tabs, storage, messaging, screenshots), her ears (ElevenLabs realtime speech-to-text)
// and her voice (ElevenLabs), and draws the window: Nova's voice line on top, the page below.
import * as electron from 'electron';
import { app, BaseWindow, WebContentsView, ipcMain, session, shell as desktop, Notification, safeStorage, screen, utilityProcess, systemPreferences, Menu, clipboard, dialog, webContents, Tray } from 'electron';
import * as extensions from './extensions.js';
import * as vault from './vault.js';
import * as phoneLib from './phone.js';
import QRCode from 'qrcode';
import { importFrom } from './importer.js';
import * as features from './features.js';
import * as skillsLib from './skills.js';
import * as bookLib from './book.js';
import * as imports from './imports.js';
import * as mcp from './mcp.js';
import * as accountLib from './account.js';
import { createClient } from '@supabase/supabase-js';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import WebSocket from 'ws';
import { createWake } from './wake.js';
import * as voiceid from './voiceid.js';
import * as hearing from './hearing.js';
import { createVoiceCal, createLive } from './voicecal.js';
import { linuxPasswordStore, bookmarkFiles, uaSystem, asPcKey, siteOf } from './platform.js';
import { shortcut, isLate } from './keys.js';
import { pageItems, tabItems, linkItems } from './menus.js';
import { parse, dotCom, suggest } from './omnibox.js';
import { readSealed, writeSealed } from './safefile.js';
import { createUsage, actionForUrl } from './usage.js';
import { yesNo } from '../extension/rules.js';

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
  return ['settings', 'history', 'downloads', 'bookmarks', 'welcome', 'calibrate', 'skills', 'skill', 'me', 'learn', 'apps', 'demo', 'account'].includes(name) ? page(name) + (m[2] || '') : START;
}
const isOurs = u => String(u || '').startsWith(PAGES);
const failedUrl = u => String(u || '').startsWith(page('error')) ? new URL(u).searchParams.get('u') : null; // the address an error page stands for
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
// sites behind Cloudflare and Akamai turn away pages that report navigator.webdriver (set whenever a debugger is attached): a person's browser never does
app.commandLine.appendSwitch('disable-blink-features', 'AutomationControlled');
// automated runs get their own profile, so tests never touch the user's logins or settings
if (process.env.NOVA_PROFILE) app.setPath('userData', process.env.NOVA_PROFILE); // tests: a throwaway profile, e.g. a true first run
else if (process.env.NOVA_QUIET || process.env.NOVA_DEBUG) app.setPath('userData', app.getPath('userData') + '-test'); // its own taskbar entry and icon, not Electron's
// the NovellaBuilding launcher (live dev source) keeps its own profile, so testing never touches the stable demo profile
else if (process.argv.includes('--building')) app.setPath('userData', app.getPath('userData') + '-building');
// one Novella per profile: a second launch (e.g. while she waits in the tray for a monitor) brings that window back instead.
// Two copies on one profile each run the automations and fight over the WhatsApp link (440, every 5 s: ban risk)
if (!app.requestSingleInstanceLock()) app.exit(0);
else app.on('second-instance', () => { if (!win || win.isDestroyed()) return; if (win.isMinimized()) win.restore(); win.show(); win.focus(); });
// tests: feed a WAV file in as the microphone
if (process.env.NOVA_FAKE_MIC) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream');
  app.commandLine.appendSwitch('use-file-for-fake-audio-capture', process.env.NOVA_FAKE_MIC);
}

let win, shell, side, ticker, veil, drop, dropAt = null, // drop: the list under the address box, dropAt: where (null: closed)
   shellH = 150, shellSide = 0, sheetOpen = false, fullTab = null, sideH = 0, sideW = 0, tickerH = 0; // shellSide: width of the tab sidebar (0 = tabs on top); tickerH: the transcript drawer, 0 when hidden
const SIDE_W = 340; // the floating task pills, top right over the page // fullTab: a page showing a video full screen
// the NovellaBuilding launcher also writes its log to <profile>/debug.log, so a failed try at home can be read afterwards
// her skills: the ones Novella ships, then the ones she or the user made (in this profile)
const skills = skillsLib.make([path.join(HERE, 'skills'), path.join(app.getPath('userData'), 'skills')], () => areas.local.skillsOff);
// by voice or by hand, a deleted skill takes its automations with it: one that ran without its instructions would make things up
const libRemove = skills.remove;
skills.remove = name => {
  const r = libRemove(name);
  if (r.ok) area('local').set({ triggers: (areas.local.triggers || []).filter(t => !skillsLib.usesSkill(t, name)), skillsOff: [].concat(areas.local.skillsOff || []).filter(n => n !== name), skillsAt: Date.now() });
  return r;
};
const libSave = skills.save;
skills.save = x => { const r = libSave(x); if (r.ok) area('local').set({ skillsAt: Date.now() }); return r; }; // skillsAt: nova://skills looks again
skills.using = t => skills.all().filter(s => skillsLib.usesSkill(t, s.name, true)).sort((a, b) => b.name.length - a.name.length)[0]?.name || null; // "morning news", not "news"
// skills written by hand. Only from these two pages, and saving only from nova://skill, which the AI can't see or touch
function skillOp(wc, m) {
  const at = wc.getURL().split(/[?#]/)[0], made = n => skills.all().find(s => s.name === n && s.origin === 'made');
  if (m.do === 'delete' && [page('skills'), page('skill')].includes(at)) return skills.remove(String(m.name || ''));
  if (at !== page('skill')) return null;
  if (m.do === 'get') { const s = made(m.name); return s ? { ...s, body: skills.body(s.name) } : null; }
  if (m.do !== 'save') return null;
  const x = m.skill || {}, name = m.name || skillsLib.slug(x.name), old = made(m.name);
  if (m.name && !old) return { ok: false, error: 'That skill was deleted.' };
  if (!name) return { ok: false, error: 'Give it a name with English letters or numbers.' };
  if (!m.name && skills.all().some(s => s.name === name)) return { ok: false, error: 'There is already a skill called that. Pick another name.' };
  const r = skills.save({ ...x, name });
  // a time taken off the skill stops running too
  if (r.ok && old) { const now = made(name)?.triggers || [], gone = old.triggers.filter(w => !now.includes(w)); if (gone.length) area('local').set({ triggers: (areas.local.triggers || []).filter(t => !(t.skill === name && gone.includes(t.when))) }); }
  return { ...r, name };
}
// plaintext logs on disk carry tokens, never personal data (extension/pii.js); until it loads, nothing personal has been said yet
let redact = s => s;
import(pathToFileURL(path.join(EXT, 'pii.js')).href).then(m => { redact = m.redact; });
const LOG_FILE = process.argv.includes('--building') && !process.env.NOVA_PROFILE ? path.join(app.getPath('userData'), 'debug.log') : null;
const log = (...a) => {
  if (process.env.NOVA_DEBUG) console.log('[nova]', ...a);
  if (LOG_FILE) fs.appendFile(LOG_FILE, `${new Date().toLocaleTimeString('en-IN', { hour12: false })} ${redact(a.map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' '))}
`, () => {});
};
// a stray error in main is written down, not shown as a dialog: debug.log when building, <profile>/errors.log otherwise
const ERR_FILE = LOG_FILE || path.join(app.getPath('userData'), 'errors.log');
const oops = kind => e => {
  const text = `${new Date().toISOString()} ${kind} ${e?.stack || e}\n`;
  if (process.env.NOVA_DEBUG) console.error('[nova]', text);
  try { fs.appendFileSync(ERR_FILE, text); } catch {}
  try { track({ action: 'main error', target: e?.name || 'Error', ok: false }); } catch {}
};
process.on('uncaughtException', oops('uncaught'));
process.on('unhandledRejection', oops('unhandled rejection'));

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
// phone numbers live in the encrypted store and never reach logs, traces or the model
// tests point NOVA_SPEKO_BASE at a fake Speko, with a fake key, so a test never places a real call
const phoneKeys = () => { let k = {}; try { k = keysFile(); } catch {} return process.env.NOVA_SPEKO_BASE ? { ...k, spekoKey: 'sk_test' } : k; };
const phoneOf = role => (role === 'guardian' ? areas.local.guardian?.phone : areas.local.phone) || '';
const phoneCall = (role, text, listen, signal) => phoneLib.call({ keys: phoneKeys(), to: phoneOf(role), text, lang: areas.local.lang, listen, signal, log: t => log('phone', role, t) });
// WhatsApp (whatsapp-worker.js, a process of its own): linked by scanning a QR code, its login sealed in whatsapp.bin, and it
// talks to the owner (the "Your phone" number): messages from them go to the brain as a chat; Nova's go back. It also writes
// to the guardian for a second yes, and hands back only their replies, as answers (waAskGuardian), never as commands.
const WA_FILE = () => path.join(app.getPath('userData'), 'whatsapp.bin');
const wa = { proc: null, status: 'off', qr: '', why: '', self: false, waits: new Map(), n: 0, guardianReply: null };
const guardianDigits = () => String(areas.local.guardian?.phone || '').replace(/\D/g, '');
function waStart(link = false) {
  if (wa.proc) return true;
  if (process.env.NOVA_WA_FAKE) { // tests: a pretend WhatsApp that keeps what Nova sends (__waSent) and lets the test write to her (__waReceive)
    globalThis.__waSent = []; globalThis.__waReceive = text => toBrain({ type: 'chat', text }); globalThis.__waGuardian = text => wa.guardianReply?.(text);
    wa.proc = { kill() {}, postMessage: m => { if (m.type !== 'send') return; globalThis.__waSent.push({ text: m.text, image: m.image.length, to: m.to || 'me' }); setTimeout(() => { wa.waits.get(m.id)?.({ ok: true }); wa.waits.delete(m.id); }, 10); } };
    return (wa.status = 'ready'), true;
  }
  const owner = String(areas.local.phone || '').replace(/\D/g, ''), r = readSealed(WA_FILE(), b => safeStorage.decryptString(b));
  if (!owner || (!r.data && !link)) return false;
  wa.proc = utilityProcess.fork(path.join(HERE, 'whatsapp-worker.js'));
  Object.assign(wa, { status: 'starting', qr: '', why: '' });
  wa.proc.on('message', m => {
    if (m.type === 'save') writeSealed(WA_FILE(), safeStorage.encryptString(m.state));
    else if (m.type === 'qr') QRCode.toDataURL(m.qr, { margin: 1, width: 260 }).then(qr => wa.status !== 'ready' && Object.assign(wa, { qr, status: 'scan' }));
    else if (m.type === 'ready') { Object.assign(wa, { qr: '', status: 'ready', self: !!m.self }); log('whatsapp', 'linked'); }
    else if (m.type === 'closed') { log('whatsapp', m.why); Object.assign(wa, { status: m.loggedOut ? 'off' : 'reconnecting', why: m.why }); if (m.loggedOut) { wa.proc?.kill(); fs.rmSync(WA_FILE(), { force: true }); } }
    else if (m.type === 'message') toBrain({ type: 'chat', text: m.text });
    else if (m.type === 'guardian') wa.guardianReply?.(m.text); // heard only while Nova is waiting for their answer
    else if (m.type === 'sent') { wa.waits.get(m.id)?.(m); wa.waits.delete(m.id); }
  });
  wa.proc.on('exit', () => { wa.proc = null; if (wa.status !== 'off') Object.assign(wa, { status: 'off', why: 'stopped' }); });
  wa.proc.postMessage({ type: 'start', state: r.data ? JSON.stringify(r.data) : '', owner, guardian: guardianDigits() });
  return true;
}
// a hidden tab (a background errand's) paints nothing, so a capture of it is empty: shown for a moment, under the active tab
async function snapHidden(t) {
  const shown = t.view.getVisible?.() ?? t.id === activeId;
  if (shown) return t.view.webContents.capturePage();
  const a = active();
  if (a && a !== t) t.view.setBounds(a.view.getBounds());
  win.contentView.addChildView(t.view, 0); // at the bottom, under everything: the user sees no flicker
  t.view.setVisible(true);
  if (!t.view.getBounds().width) { const [w, h] = win.getContentSize(); t.view.setBounds({ x: 0, y: 0, width: w, height: h }); }
  // a hidden tab paints only after it is shown: a capture too soon is an empty picture (a QR sent as nothing). Ask again until it isn't
  try {
    let img;
    for (let i = 0; i < 20; i++) {
      await new Promise(r => setTimeout(r, 150));
      t.view.webContents.invalidate();
      img = await t.view.webContents.capturePage();
      if (!img.isEmpty() && img.getSize().width > 0) break;
    }
    return img;
  }
  finally { if (t.id !== activeId) t.view.setVisible(false); }
}
// a message to the owner (to 'guardian': to the guardian); with tabId, a picture of that tab goes with it (a payment QR, what's on the page)
async function waSend(text, tabId, to) {
  if (wa.status !== 'ready') return { ok: false, why: 'WhatsApp is not linked' };
  const t = tabId != null ? tabs.find(x => x.id === tabId) : null;
  const image = t ? (await snapHidden(t)).toPNG().toString('base64') : '';
  const id = ++wa.n;
  return new Promise(res => {
    wa.waits.set(id, res);
    wa.proc.postMessage({ type: 'send', id, text: String(text || '').slice(0, 1000), image, ...(to === 'guardian' && { to }) });
    setTimeout(() => wa.waits.delete(id) && res({ ok: false, why: 'timed out' }), 30000);
  });
}
const guardianReady = () => wa.status === 'ready' && /^\d{8,15}$/.test(guardianDigits());
// The guardian's second yes, on WhatsApp: Nova's question goes to their chat and only their own reply counts (yesNo decides,
// never a model). Unclear: asked once more. A no, no reply in 10 minutes, or anything but a clear yes is a no.
// One question at a time: a second ask while one is open is a no, so a reply can never be taken for the wrong question.
const GUARDIAN_WAIT = 10 * 60000;
async function waAskGuardian(text, signal) {
  if (!guardianReady()) return { ok: false, why: 'WhatsApp is not linked' };
  if (wa.guardianReply) return { ok: false, why: 'they are already answering another question' };
  let done;
  const answer = new Promise(res => { done = res; });
  let again = true;
  wa.guardianReply = heard => { // set before sending, so a quick reply isn't missed
    const yn = yesNo(heard);
    if (yn === null && again) { again = false; waSend('Nova: Sorry, I need a clear answer. Please reply just yes or no.', null, 'guardian'); return; }
    done({ ok: yn === true, heard, why: yn === true ? 'yes' : yn === false ? 'they said no' : 'not a clear yes' });
  };
  const stop = () => done({ ok: false, why: 'answered at the computer' });
  signal?.addEventListener('abort', stop);
  const timer = setTimeout(() => done({ ok: false, why: 'no reply in 10 minutes' }), GUARDIAN_WAIT);
  const sent = await waSend(`Nova: ${text} Please reply yes or no.`, null, 'guardian');
  if (!sent.ok) done({ ok: false, why: `couldn't message them (${sent.why})` });
  const r = await answer;
  clearTimeout(timer); signal?.removeEventListener('abort', stop); wa.guardianReply = null;
  log('whatsapp', 'guardian:', r.why);
  return r;
}
// Changing or removing a guardian needs the guardian's own yes, on WhatsApp: otherwise a scammer on the line just tells the user
// to remove them. So with a guardian set and WhatsApp unlinked, nothing changes (unlinking must not be the way round it).
async function setGuardian(next) {
  const cur = areas.local.guardian, name = String(next?.name || '').trim().slice(0, 30), phone = String(next?.phone || '').replace(/[\s()-]/g, '');
  if (next && !/^\+\d{8,15}$/.test(phone)) return { ok: false, why: 'Use the full number with the country code, like +91 98765 43210.' };
  if (next && phone.replace(/\D/g, '') === String(areas.local.phone || '').replace(/\D/g, '')) return { ok: false, why: 'The guardian needs a number of their own, not yours.' };
  if ((next || cur?.phone) && wa.status !== 'ready') return { ok: false, why: 'Link WhatsApp first (above): Nova asks the guardian there.' };
  if (cur?.phone) {
    const r = await waAskGuardian(`Hello ${cur.name || ''}, this is Nova. Someone on ${areas.local.userName || 'your family member'}'s computer wants to ${next ? `make ${name || 'someone else'} their guardian instead of you` : 'remove you as their guardian'}. Should I allow it?`);
    if (!r.ok) return { ok: false, why: `${cur.name || 'The guardian'} didn't say yes (${r.why}), so nothing changed.` };
  }
  await area('local').set({ guardian: next ? { name: name || 'your guardian', phone } : null });
  wa.proc?.postMessage({ type: 'guardian', guardian: guardianDigits() });
  if (next) waSend(`Nova: Hello ${name || ''}, this is Nova, the assistant in ${areas.local.userName || 'your family member'}'s Novella browser. They have made you their guardian: before I pay, send or book anything for them, I'll ask you here first.`, null, 'guardian');
  return { ok: true };
}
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
      // a theme or accent picked anywhere (settings, welcome, voice) wins over the one Nova made (restyle-browser), or the picker looks stuck
      if (name === 'local' && !('customTheme' in obj) && data.customTheme) {
        if ('theme' in obj) obj = { ...obj, customTheme: null };
        else if ('accent' in obj && data.customTheme['--accent']) { const { '--accent': _a, '--on-accent': _o, ...rest } = data.customTheme; obj = { ...obj, customTheme: rest }; }
      }
      const changes = {};
      for (const [k, v] of Object.entries(obj)) { changes[k] = { oldValue: data[k], newValue: v }; data[k] = structuredClone(v); }
      if (name === 'local') persist();
      if ('transcript' in obj) transcriptToDisk(changes.transcript);
      for (const f of storageListeners) try { f(changes, name); } catch {}
      // pages (saved looks) and the voice line (settings) follow changes too, but not the big transcript
      const light = Object.fromEntries(Object.entries(changes).filter(([k]) => !['transcript', 'trace', 'history', 'openTabs', 'voicePrint', 'voicePrintCal', 'phone', 'guardian'].includes(k)));
      if (Object.keys(light).length) for (const wc of [shell?.webContents, veil?.webContents, drop?.webContents, ...tabs.map(t => t.view.webContents)]) wc && !wc.isDestroyed() && wc.send('storage-changed', light, name);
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
  const lines = fresh.map(e => `${new Date(e.t * 1000).toLocaleTimeString('en-IN', { hour12: false })}  ${(e.kind === 'log' ? e.level : e.kind).padEnd(6)} ${redact(e.text || e.goal || '')}`);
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
      closeTabs(ids, { voice: true });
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
  return { id: t.id, windowId: 1, active: t.id === activeId, url: z?.url || wc.getURL() || t.pending || START, title: z?.title || wc.getTitle(), status: !z && (wc.isLoading() || t.waiting) ? 'loading' : 'complete', lastAccessed: t.seen,
    favicon: z?.favicon || t.favicon, canBack: wc.navigationHistory.canGoBack(), canForward: wc.navigationHistory.canGoForward(),
    audible: wc.isCurrentlyAudible(), muted: wc.isAudioMuted(), busy: !!t.busy, private: !!t.private, aiOk: !!t.aiOk, asleep: !!z,
    pinned: !!t.pinned, group: t.group || null, groupName: groups.get(t.group)?.name || null,
    shown: failedUrl(wc.getURL()), blocked: t.blocked?.length || 0, internal: internalName(z?.url || wc.getURL() || t.pending), start: (z?.url || wc.getURL() || t.pending || START).startsWith(START) };
}
// opts.activate=false: a background task's tab, loaded out of sight; opts.private: its own throwaway cookies, no history
// opts.opener: the tab whose link this is; the new tab goes beside it, in its group, and is private if it was
// opts.adopt: a page the browser engine already made for a pop-up, which keeps its link to the page that opened it; opts.postBody: a form sent to a new tab
// opts.asleep: from the last session, loaded only when looked at
const PAGE_PREFS = () => ({ preload: path.join(HERE, 'page-preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: false, focusOnNavigation: false }); // a page that loads doesn't pull the keyboard out of the address box
function newTab(url = START, { activate = true, private: priv = false, opener = null, referrer = '', adopt = null, postBody = null, asleep = false } = {}) {
  if (opener?.private) priv = true; // a private tab's links never open among the remembered ones
  url = resolve(url);
  // one preload for every tab: it gives Novella's own pages (and only those) their door to main, see page-preload.cjs
  // backgroundThrottling off: a hidden tab doing an errand must run its timers at full speed (typing, waiting)
  const view = new WebContentsView(adopt ? { webContents: adopt, webPreferences: PAGE_PREFS() } : { webPreferences: { ...PAGE_PREFS(), partition: priv ? 'nova-private' : 'persist:nova', backgroundThrottling: false } });
  const t = { popup: !!adopt, id: nextId++, view, seen: activate ? Date.now() : 0, private: priv };
  if (opener && tabs.includes(opener)) {
    t.opener = opener.id;
    if (!opener.pinned) t.group = opener.group || null;
    let i = tabs.indexOf(opener) + 1;
    while (tabs[i] && (tabs[i].pinned || tabs[i].opener === opener.id)) i++; // after the ones already opened from it, as in Chrome
    tabs.splice(i, 0, t);
    if (t.group) arrange();
  } else tabs.push(t);
  const wc = view.webContents;
  wc.on('media-started-playing', () => pushTabs());
  wc.on('media-paused', () => pushTabs());
  wc.on('audio-state-changed', () => { throttle(t); pushTabs(); });
  wc.on('page-title-updated', () => !priv && !t.asleep && visited(wc));
  wc.on('did-navigate', () => { features.applyZoom(wc); if (guideWc === wc) guideHome(); }); // each site keeps its own zoom; a new page has no Nova on it
  wc.on('dom-ready', () => wc.send('guide', { front: t.id === activeId }));   // a new page starts not knowing whether it is the tab in front
  watchInput(t, wc);
  wc.setWindowOpenHandler(o => openWindow(t, wc, o));
  wc.on('destroyed', () => { if (guideWc === wc) guideHome(); dropTab(t); }); // closed by us, or by the page itself (window.close)
  wc.on('will-prevent-unload', e => leaving(t, e));
  for (const ev of ['did-start-loading', 'did-stop-loading', 'page-title-updated', 'did-navigate', 'did-navigate-in-page']) wc.on(ev, () => pushTabs());
  wc.on('page-favicon-updated', (_e, icons) => { t.favicon = icons[0]; pushTabs(); });
  // a video asking for full screen gets the whole window, not just the page area
  wc.on('enter-html-full-screen', () => { if (fullTab == null) wasFull = win.isFullScreen(); fullTab = t.id; if (t.id !== activeId) return leaveFull(); win.setFullScreen(true); layout(); });
  wc.on('leave-html-full-screen', () => { if (fullTab === t.id) leaveFull(false); });
  // Google sign-in needs the stock user agent in the request itself. No webRequest header listener for that: Electron's
  // own webRequest handlers shadow extensions' (uBlock Origin stopped blocking YouTube ads), so a navigation that
  // arrives with the wrong agent is switched and started again, links and redirects first, then any other start
  const toGoogle = (e, u) => { if (GOOGLE_AUTH.test(u) && wc.getUserAgent() !== STOCK_UA) { e.preventDefault(); wc.setUserAgent(STOCK_UA); wc.loadURL(u); } };
  wc.on('will-navigate', toGoogle);
  wc.on('will-redirect', (e, u, inPage, main) => main && toGoogle(e, u));
  wc.on('did-start-navigation', (_e, u, inPage, main) => {
    if (!main || inPage) return;
    t.waiting = null;
    cover(t, u);
    t.favicon = null; t.to = u; t.blocked = [];
    if (wc.getUserAgent() === uaFor(u)) return;
    wc.setUserAgent(uaFor(u));
    if (GOOGLE_AUTH.test(u)) setImmediate(() => wc.loadURL(u)); // started by loadURL with the old agent: again, with the right one
  });
  wc.on('did-navigate', (_e, u) => { t.at = u; t.touched = t.media = t.drm = false; dropPrompts(t); if (!/^https?:/.test(u)) uncover(t); });
  // the status page counts each web page load with its HTTP status and time; never private tabs, never the address
  wc.on('did-start-navigation', (_e, u, inPage, main) => { if (main && !inPage) t.load = /^https?:/.test(u) && !t.private ? { at: performance.now(), status: 0 } : null; });
  wc.on('did-navigate', (_e, _u, code) => { if (t.load) t.load.status = code; });
  const loaded = (ok, status, target = null) => { if (!t.load) return; track({ action: 'page load', target, ok, status, ms: performance.now() - t.load.at }); t.load = null; };
  wc.on('did-finish-load', () => loaded(t.load?.status < 400, t.load?.status || 200));
  wc.on('did-fail-load', (_e, code, _d, _u, main) => main && code !== -3 && loaded(false, t.load?.status || 0, `net error ${code}`));
  wc.on('did-stop-loading', () => !wc.isLoading() && uncover(t));
  wc.on('render-process-gone', (_e, d) => {
    uncover(t);
    if (fullTab === t.id) leaveFull(false);
    dropPrompts(t); t.touched = false;
    if (d.reason === 'clean-exit' || t.closing || quitting) return;
    const u = failedUrl(wc.getURL()) || wc.getURL() || t.at;
    setTimeout(() => !wc.isDestroyed() && wc.loadURL(page('error') + '?' + new URLSearchParams({ u: /^(https?|file|view-source):/.test(u || '') && !isOurs(u) ? u : 'nova://start', c: 'crash', d: d.reason })).catch(() => {}), 50); // not the page itself: one that crashes at once would crash for ever
  });
  wc.on('unresponsive', async () => {
    if (t.hung || t.busy || t.id !== activeId) return;
    t.hung = true;
    const r = await dialog.showMessageBox(...ownWin(), { type: 'warning', buttons: ['Wait', 'Stop the page'], defaultId: 0, cancelId: 0, title: 'Novella', message: "This page isn't responding.", detail: 'You can wait for it, or stop it and load it again.' });
    t.hung = false;
    if (r.response === 1 && !wc.isDestroyed()) wc.forcefullyCrashRenderer();
  });
  wc.on('before-input-event', (e, input) => keys(e, input, true));
  wc.on('context-menu', (_e, p) => pageMenu(wc, p));
  wc.on('found-in-page', (_e, r) => t.id === activeId && shell?.webContents.send('find', { result: { matches: r.matches, active: r.activeMatchOrdinal } }));
  // a page that can't load gets Novella's own error page (not for aborted loads: downloads and redirects fire -3)
  wc.on('did-fail-load', (_e, code, desc, url, main) => {
    if (main) uncover(t);
    if (!main || code === -3 || !/^https?:/.test(url)) return;
    setTimeout(() => !wc.isDestroyed() && wc.loadURL(page('error') + '?' + new URLSearchParams({ u: url, c: code, d: desc })), 0); // after Chromium finishes its own error page
  });
  win.contentView.addChildView(view);
  if (asleep) t.asleep = { url, title: (areas.local.history || []).findLast(h => h.url === url)?.title || url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] };
  else if (adopt) t.pending = url; // the engine loads it itself, with the opener's address and any form it carries
  else if (/^https?:/.test(url)) {
    t.waiting = t.pending = url;
    cover(t, url);
    Promise.all([extensions.ready, priv && privGone]).then(() => { // see extensions.js: ready
      if (wc.isDestroyed() || t.waiting !== url) return; // closed, stopped or sent elsewhere meanwhile
      t.waiting = null;
      return wc.loadURL(url, { ...(referrer && { httpReferrer: referrer }), ...(postBody && { postData: postBody.data, extraHeaders: `content-type: ${postBody.contentType}${postBody.boundary ? `; boundary=${postBody.boundary}` : ''}` }) });
    }).catch(() => {}); // a page that can't load is did-fail-load's business
  }
  else view.webContents.loadURL(url).catch(() => {});
  if (activate) select(t.id); else layout(), pushTabs();
  return t;
}
// a sleeping tab comes back where it was, with its Back and Forward
function wakeUp(t) {
  const { url, slept } = t.asleep, wc = t.view.webContents;
  t.asleep = null; t.pending = url;
  extensions.ready.then(async () => {
    if (wc.isDestroyed()) return;
    if (slept && wc.getURL() === 'about:blank' && wc.navigationHistory.canGoBack()) { t.slept = true; return wc.navigationHistory.goBack(); } // it slept on a blank page after its own
    return wc.loadURL(url);
  }).catch(() => {});
}
// a page out of sight runs slowly, as in any browser, unless something there needs full speed
function throttle(t) {
  const wc = t.view.webContents;
  if (!wc || wc.isDestroyed()) return; // a closing tab can still fire audio-state-changed
  const slow = !(t.id === activeId || t.busy || t.popup || t.media || t.notifies || Date.now() - (t.acted || 0) < 60000 || wc.isCurrentlyAudible());
  if (t.slow !== slow) { t.slow = slow; wc.setBackgroundThrottling(slow); }
}
function select(id) {
  const was = active();
  if (was && was.id !== id && !was.view.webContents.isDestroyed()) was.view.webContents.stopFindInPage('clearSelection'); // the find bar closes with its tab
  if (fullTab != null && fullTab !== id) leaveFull(); // another tab: the video's full screen ends
  activeId = id;
  if (guideWc && guideWc !== active()?.view.webContents) guideHome(true);   // she was out on the tab you left: back to the strip
  for (const x of tabs) if (!x.view.webContents.isDestroyed()) x.view.webContents.send('guide', { front: x.id === id });   // only the tab in front may have her
  const t = active();
  if (t) t.seen = Date.now();
  if (t?.asleep) wakeUp(t);
  layout();
  pushTabs();
  focusPage();
  nextPrompt(); // a question that waited for this tab
}
// the keyboard goes to the page in front. Without this it stayed with the hidden or closed tab and every shortcut went dead.
// Not while it is somewhere on purpose (the toolbar, the tab strip, a question), unless the user asked for the page itself (force).
function focusPage(force = false) {
  const t = active();
  if (!t || !win || win.isDestroyed() || !win.isFocused() || askFocus || sheetOpen || t.view.webContents.isDestroyed()) return;
  if (!force && [shell, side, ticker, drop].some(v => v?.webContents.isFocused())) return;
  t.view.webContents.focus();
}
// a tab the user just opened: the address box is ready to type in, as in any browser (not while Nova's walkthrough has the window)
function focusAddress() {
  if (!areas.local.setupDone || askFocus || sheetOpen) return focusPage(true);
  shell.webContents.focus();
  shell.webContents.send('focus-address');
}
// ---------- links that want another tab ----------
// what a page may open in a tab: the web, and its own blobs and images. Never files or Novella's pages, except from Novella's pages.
const canOpen = (wc, u) => /^(https?|blob):/i.test(u || '') || /^data:image\//i.test(u || '') || (isOurs(u) && isOurs(wc.getURL()));
// a real press of the mouse or a key on the page (t: a tab, or a sidebar app), and whether it was Nova's
function watchInput(t, wc) {
  wc.on('before-mouse-event', (_e, m) => { if (m.type === 'mouseDown' || m.type === 'mouseUp') { t.mouse = { t: Date.now(), button: m.button, mods: m.modifiers || [] }; t.input = t.mouse.t; t.touched = true; } });
  wc.on('before-input-event', (_e, i) => { if (i.type === 'keyDown' && !['Control', 'Shift', 'Alt', 'Meta'].includes(i.key) && !(Date.now() - (t.acted || 0) < 1500)) { t.input = Date.now(); t.touched = true; } });
}
// Ctrl+click and middle click: a tab behind this one. With Shift: a tab in front. A link or button that asks for a window of
// its own: a tab in front, which keeps its link to this page (sign-in pop-ups report back through it) unless the page cut it.
// Nova's own clicks on links stay in this tab, as do an errand's: one journey, one tab.
function openWindow(t, wc, { url, disposition, referrer, postBody, features }) {
  const now = Date.now(), isTab = tabs.includes(t), nova = now - (t.acted || 0) < 3000 && !((t.input || 0) > t.acted);
  const m = !nova && t.mouse && now - t.mouse.t < 1500 ? t.mouse : null;
  const ctrl = m && (m.button === 'middle' || m.mods.includes('control') || m.mods.includes('meta')), shift = m?.mods.includes('shift');
  const front = (ctrl && shift) || (disposition === 'new-window' && shift && !features);
  const blank = !url || /^about:blank/i.test(url), ok = blank || canOpen(wc, url);
  const here = !isTab || t.view.webContents === wc;
  if (disposition === 'background-tab' || ctrl || front) { // ctrl: a site that opens the link by script reports a tab in front
    if (canOpen(wc, url)) newTab(url, { activate: front, opener: isTab ? t : null, referrer: referrer?.url, postBody });
    return { action: 'deny' };
  }
  if (!ok) return { action: 'deny' };
  if ((nova || t.busy) && !blank && !features && isTab && here) { wc.loadURL(url, postBody ? { postData: postBody.data, extraHeaders: `content-type: ${postBody.contentType}${postBody.boundary ? `; boundary=${postBody.boundary}` : ''}` } : {}).catch(() => {}); return { action: 'deny' }; }
  if (!nova && !t.busy && now - (t.input || 0) > 5000 && !isOurs(wc.getURL())) { // nobody pressed anything: an advert's pop-up. Kept back, with a button in the toolbar to open it
    if (isTab && !blank) { t.blocked = [...new Set([...(t.blocked || []), url])].slice(-5); pushTabs(); }
    return { action: 'deny' };
  }
  if (disposition === 'new-window' || features) t.input = 0; // one press, one pop-up
  return { action: 'allow', outlivesOpener: true, overrideBrowserWindowOptions: { webPreferences: PAGE_PREFS() },
    createWindow: o => newTab(blank ? 'about:blank' : url, { adopt: o.webContents || null, activate: !t.busy, opener: isTab ? t : null, referrer: referrer?.url, postBody }).view.webContents };
}
// ---------- questions that need the keyboard: a website's login, its prompt(), a screen to share. One sheet in the shell, one at a time.
// What is typed goes straight back to whoever asked: never to Nova, the settings file or the log.
const prompts = [];
let promptNow = null, promptId = 0;
function askShell(t, data) { return new Promise(done => { prompts.push({ id: ++promptId, t, data, done }); nextPrompt(); }); }
function nextPrompt() {
  if (promptNow?.t && tabs.includes(promptNow.t) && promptNow.t.id !== activeId) { prompts.unshift(promptNow); promptNow = null; shell?.webContents.send('prompt', { close: prompts[0].id }); } // it comes back with its tab
  if (promptNow || !shell) return;
  const i = prompts.findIndex(p => !p.t || !tabs.includes(p.t) || p.t.id === activeId);
  if (i < 0) return;
  [promptNow] = prompts.splice(i, 1);
  leaveFull();
  shell.webContents.focus();
  shell.webContents.send('prompt', { id: promptNow.id, ...promptNow.data });
}
function endPrompt(id, value) {
  if (promptNow?.id !== id) return;
  const p = promptNow; promptNow = null;
  p.done(value ?? null);
  nextPrompt();
  if (!promptNow) focusPage(true);
}
function dropPrompts(t) { // its page is gone
  for (const p of prompts.filter(p => p.t === t)) { prompts.splice(prompts.indexOf(p), 1); p.done(null); }
  if (promptNow?.t === t) { const p = promptNow; promptNow = null; shell?.webContents.send('prompt', { close: p.id }); p.done(null); setImmediate(nextPrompt); }
}
// a website or a proxy asks for a name and password (HTTP authentication)
app.on('login', async (e, wc, details, auth, done) => {
  const t = wc && tabOf(wc), appView = wc && [...appViews.values()].some(v => v.webContents === wc);
  if (!t && !appView) return; // Novella's own requests: refused, never asked
  e.preventDefault();
  if (t?.busy) return done(); // an errand has nobody to type it
  // a picture or script from another site must not raise a box that looks like this page's
  const hostOf = u => { try { return new URL(u).host; } catch { return ''; } };
  if (!auth.isProxy && ![t?.to, wc.getURL()].some(u => hostOf(u) === hostOf(details.url))) return done();
  if (t) uncover(t);
  const r = await askShell(t || null, { kind: 'login', host: auth.isProxy ? `the proxy ${auth.host}:${auth.port}` : auth.host + (details.url.startsWith('http:') && auth.port !== 80 ? ':' + auth.port : ''), insecure: !auth.isProxy && details.url.startsWith('http:') });
  if (r && typeof r.user === 'string') done(r.user, String(r.pass ?? '')); else done();
});
// the page's own prompt(), which Electron leaves out. The page waits for the answer, as in any browser.
ipcMain.on('page-prompt', async (e, m, d) => {
  const t = tabOf(e.sender);
  let answered = false; const give = v => { if (!answered) { answered = true; try { e.returnValue = v; } catch {} } };
  if (!t || t.busy || t.id !== activeId) return give(null);
  let host = 'This page'; try { host = new URL(e.senderFrame.url).host || host; } catch {}
  const v = await askShell(t, { kind: 'text', host, message: String(m).slice(0, 2000), value: String(d).slice(0, 2000) });
  give(typeof v === 'string' ? v : null);
});
// ---------- unsaved work: a page may ask "leave?" before it goes ----------
const ASK_LEAVE = { type: 'question', buttons: ['Leave', 'Stay'], defaultId: 1, cancelId: 1, title: 'Novella', message: 'Leave this page?', detail: 'What you typed or changed may not be saved.' };
const ownWin = () => (win && !win.isDestroyed() ? [win] : []);
function leaving(t, e) {
  if (t.closing) return void t.closing.stopped(); // closeTab asks
  if (t.busy || dialog.showMessageBoxSync(...ownWin(), ASK_LEAVE) === 0) e.preventDefault(); // reload, Back, a link: the page is let go
}
// ---------- the loading screen: over a tab that has no web page to show yet, until the new page draws its first words ----------
function cover(t, u) {
  clearTimeout(t.coverTimer);
  if (!/^https?:/.test(u)) return uncover(t);
  if (/^https?:/.test(t.at || '') && !t.cover) return; // going from page to page, the old one stays up (the toolbar's bar moves)
  let name = u; try { name = new URL(u).hostname.replace(/^www\./, ''); } catch {}
  const on = () => { t.cover = { name }; if (t.id === activeId) layout(); };
  t.at && t.at !== 'about:blank' && !t.cover ? t.coverTimer = setTimeout(on, 150) : on(); // a quick page replaces the start page without a flicker
}
function uncover(t) {
  clearTimeout(t.coverTimer);
  if (!t.cover) return;
  t.cover = null;
  if (t.id === activeId) layout();
}
ipcMain.on('painted', e => { const t = tabOf(e.sender); if (t) uncover(t); }); // page-preload.cjs: first words or picture on screen
// Back and Forward step over error pages, and Back from one over the address that failed (going there would only fail again)
function step(wc, by) {
  const h = wc.navigationHistory, all = h.getAllEntries(), at = h.getActiveIndex(), bad = by < 0 && failedUrl(wc.getURL());
  for (let i = at + by; i >= 0 && i < all.length; i += by) if (!failedUrl(all[i].url) && !(all[i].url === 'about:blank' && tabOf(wc)?.slept) && !(bad && all[i].url === bad)) return h.goToIndex(i);
}
// Reload on an error page tries the address again
function reload(wc, hard) { const u = failedUrl(wc.getURL()); if (u) wc.loadURL(resolve(u)).catch(() => {}); else if (hard) wc.reloadIgnoringCache(); else wc.reload(); }
function stopLoading(t) {
  if (!t) return;
  const wc = t.view.webContents, never = !t.at;
  t.waiting = null;
  wc.stop();
  uncover(t);
  if (never) wc.loadURL(START).catch(() => {}); // nothing was ever shown here
  pushTabs();
}
let wasFull = false; // the window was full screen (F11) before the video took it
function leaveFull(tell = true) {
  if (fullTab == null) return;
  const t = tabs.find(x => x.id === fullTab);
  fullTab = null;
  if (tell && t && !t.view.webContents.isDestroyed()) t.view.webContents.executeJavaScript('document.fullscreenElement && document.exitFullscreen()', true).catch(() => {});
  win.setFullScreen(wasFull);
  layout();
}
let privGone = null;
// the last private tab has closed: what its sites left behind goes with it. A new private tab waits until that is done.
function privateTabGone() {
  if (tabs.some(t => t.private)) return;
  const s = session.fromPartition('nova-private');
  const done = Promise.all([s.clearStorageData(), s.clearCache(), s.clearAuthCache(), downloads.some(d => d.priv && d.state === 'downloading') ? null : s.closeAllConnections()])
    .catch(e => log('private:', e.message)).then(() => { if (privGone === done) privGone = null; });
  privGone = done;
}
const closed = []; // for "reopen the tab I closed" / Ctrl+Shift+T
// resolves to false when the user chose to stay. A page nobody touched closes at once; one they used may first ask about unsaved work.
async function closeTab(id, { voice = false } = {}) {
  const t = tabs.find(x => x.id === id);
  if (!t || t.closing) return !t;
  const wc = t.view.webContents;
  if (!t.touched || t.asleep || wc.isCrashed()) { dropTab(t); wc.close(); return true; }
  const stopped = await new Promise(done => {
    t.closing = { stopped: () => done(true), gone: () => done(false) };
    wc.close({ waitForBeforeUnload: true });
    const slow = setInterval(() => { if (!tabs.includes(t)) return clearInterval(slow); if (!t.closing?.waiting) { clearInterval(slow); done('hung'); } }, 3000); // a page that doesn't answer doesn't hold the tab
  });
  if (!stopped) return true;
  if (stopped === true) {
    t.closing.waiting = true;
    select(id); // the question is about the page in front
    const yes = voice && askUser ? await askUser('This page may have unsaved changes. Close it anyway?').catch(() => false) : (await dialog.showMessageBox(...ownWin(), ASK_LEAVE)).response === 0;
    if (!yes) { t.closing = null; return false; }
  }
  if (tabs.includes(t)) { dropTab(t); if (!wc.isDestroyed()) wc.close(); }
  return true;
}
// one after another: each may have a question
async function closeTabs(ids, o) { let all = true; for (const id of ids) all = await closeTab(id, o) && all; return all; }
// takes the tab out of the window (its page is closed, or about to be)
function dropTab(t) {
  const i = tabs.indexOf(t);
  if (i < 0) return;
  if (fullTab === t.id) leaveFull(false);
  clearTimeout(t.coverTimer);
  let was = { url: t.asleep?.url || t.at || '', title: t.asleep?.title || t.at };
  try { if (t.view.webContents && !t.view.webContents.isDestroyed()) was = info(t); } catch {}
  tabs.splice(i, 1);
  dropPrompts(t);
  if (/^https?:/.test(was.url) && !t.private) closed.push({ url: was.url, title: was.title }), closed.splice(0, closed.length - 20);
  try { win.contentView.removeChildView(t.view); } catch {}
  t.closing?.gone();
  if (t.private) privateTabGone();
  if (quitting) return;
  const back = t.popup && tabs.find(x => x.id === t.opener); // a pop-up that closes returns to the page it came from
  if (!tabs.length) newTab();
  else if (activeId === t.id) select((back || tabs[Math.max(0, i - 1)]).id);
  else pushTabs();
}
// closing the window: every page that was used may ask, and so do downloads still running
let quitting = false, mayQuit = false;
// a page closing itself: only a tab that a page opened. (Electron's own window.close() would close all of Novella.)
ipcMain.on('page-close', e => { const t = tabOf(e.sender); if (t && (t.popup || t.opener) && e.sender.navigationHistory.length() <= 1 || t?.popup) closeTab(t.id); });
// With an automation on a schedule (a monitor every 30 minutes, a daily check), closing the window hides Novella in the tray
// instead of quitting, so the schedule keeps running. Quit from the tray, or any real quit (shutdown, app.quit), ends it.
let tray = null, reallyQuit = false;
app.on('before-quit', () => { reallyQuit = true; });
const scheduled = () => (areas.local.triggers || []).some(t => t && t.on !== false && /^(every|daily)\b/.test(t.when || ''));
function toTray() {
  win.hide();
  if (tray) return;
  tray = new Tray(path.join(HERE, process.platform === 'win32' ? 'icon.ico' : 'icon.png'));
  tray.setToolTip('Novella: Nova is keeping an eye on things');
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Open Novella', click: () => win.show() }, { type: 'separator' }, { label: 'Quit Novella (stops her automations)', click: () => { reallyQuit = true; closeWindow(); } }]));
  tray.on('click', () => win.show());
  new Notification({ title: 'Novella is still running', body: 'Nova keeps your automations going. Quit from the tray icon.' }).show();
}
async function closeWindow() {
  if (quitting) return;
  if (!reallyQuit && scheduled()) return toTray();
  const running = downloads.filter(d => d.state === 'downloading').length;
  if (running && (await dialog.showMessageBox(...ownWin(), { type: 'question', buttons: ['Close anyway', 'Keep open'], defaultId: 1, cancelId: 1, title: 'Novella', message: running > 1 ? `${running} downloads are still running.` : 'A download is still running.', detail: 'Closing Novella stops it.' })).response !== 0) return;
  clearTimeout(pushTabs.timer);
  const open = tabs.filter(t => !t.private).map(t => info(t).url).filter(u => /^https?:/.test(u)), front = activeId;
  quitting = true;
  const gone = [];
  for (const t of tabs.filter(t => t.touched && !t.asleep)) {
    const at = tabs.indexOf(t), i = info(t), keep = { at, url: i.url, private: t.private, pinned: t.pinned, group: t.group };
    if (await closeTab(t.id)) { gone.push(keep); continue; }
    quitting = false; // "Stay": the tabs already let go come back
    for (const k of gone.reverse()) { const n = newTab(k.url || START, { activate: false, private: k.private }); n.pinned = k.pinned; n.group = groups.has(k.group) ? k.group : null; tabs.splice(tabs.indexOf(n), 1); tabs.splice(Math.min(k.at, tabs.length), 0, n); }
    if (!tabs.some(x => x.id === activeId)) select(t.id); else pushTabs();
    return;
  }
  await area('local').set({ openTabs: open });
  mayQuit = true;
  win.close();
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
  for (const t of tabs) { throttle(t); t.view.setVisible(t.id === activeId); t.view.setBounds(r); }
  if (active()) win.contentView.addChildView(active().view);
  for (const [u, v] of appViews) {
    const on = !full && u === appOn && appRect?.width > 0;
    v.setVisible(on);
    if (on) { v.setBounds(appRect); win.contentView.addChildView(v); }
  }
  const covered = !full && active()?.cover; // the loading screen sits over the page, under everything else
  veil?.setVisible(!!covered);
  if (covered && veil) { veil.setBounds(r); win.contentView.addChildView(veil); }
  if (veil && covered?.name !== layout.covered) { layout.covered = covered?.name; veil.webContents.send('veil', covered || null); }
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
  const showDrop = drop && dropAt && !full && !sheetOpen;
  drop?.setVisible(!!showDrop);
  if (showDrop) { drop.setBounds(dropAt); win.contentView.addChildView(drop); }
  if (sheetOpen) win.contentView.addChildView(shell); // a sheet or the splash: the shell goes over everything
}
function webApp(url) {
  appOn = url;
  if (url && !appViews.has(url)) {
    const v = new WebContentsView({ webPreferences: { preload: path.join(HERE, 'page-preload.cjs'), partition: 'persist:nova', contextIsolation: true, sandbox: false } });
    const src = {}; watchInput(src, v.webContents);
    v.webContents.setWindowOpenHandler(o => openWindow(src, v.webContents, o)); // links from WhatsApp open as tabs
    v.webContents.on('context-menu', (_e, p) => pageMenu(v.webContents, p));
    v.webContents.on('before-input-event', (e, input) => keys(e, input));
    v.webContents.loadURL(url);
    appViews.set(url, v);
    win.contentView.addChildView(v);
  }
  layout();
}
function pushTabs() {
  if (quitting) return;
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
setInterval(() => sleepTabs(), 60000);
function sleepTabs() {
  for (const t of tabs) {
    const wc = t.view.webContents;
    if (t.id === activeId || t.busy || t.asleep || !t.seen || t.notifies || /mail\.google|web\.whatsapp|outlook\.|teams\.|slack\.com|discord\.com|messenger\.com|telegram\.org/.test(t.view.webContents.getURL()) || wc.isCurrentlyAudible() || Date.now() - t.seen < 30 * 60000) continue;
    const i = info(t);
    if (!/^https?:/.test(i.url)) continue;
    if (t.media || t.closing || t.popup || tabs.some(x => x.popup && x.opener === t.id)) continue; // a call, or a page another one talks to
    // something typed and not sent keeps it awake
    wc.executeJavaScript(`[...document.querySelectorAll('input,textarea')].some(e => e.type !== 'hidden' && (/^(checkbox|radio)$/.test(e.type) ? e.checked !== e.defaultChecked : e.value !== e.defaultValue)) || [...document.querySelectorAll('[contenteditable=true],[contenteditable=""]')].some(e => e.innerText.trim())`).catch(() => false).then(dirty => {
      if (dirty || wc.isDestroyed() || t.id === activeId || t.busy || t.asleep) return;
      t.asleep = { url: i.url, title: i.title, favicon: t.favicon, slept: true };
      wc.loadURL('about:blank').catch(() => {});
      pushTabs();
    });
  }
  pushTabs();
}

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
    if (/^(act|fill)/.test(msg?.type || '')) t.acted = Date.now(); // what opens now was Nova's click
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
    async remove(ids) { return closeTabs([].concat(ids), { voice: true }); },
    async get(id) { const t = tabs.find(x => x.id === id); if (!t) throw new Error('no tab'); return info(t); },
    async update(id, { url, active: on }) { if (url) url = resolve(url); const t = tabs.find(x => x.id === id); if (on) select(id); if (url) { t.pending = url; t.asleep = null; extensions.ready.then(() => t.view.webContents.loadURL(url)).catch(() => {}); } return info(t); },
    async goBack(id) { const t = tabs.find(x => x.id === id); if (t) step(t.view.webContents, -1); },
    sendMessage: (id, msg) => toPage(id, msg),
    async captureVisibleTab(_w, _o, tabId) { // tabId (Novella only): a background errand's hidden tab, painted for the picture
      const bg = tabId != null && tabs.find(x => x.id === tabId);
      if (bg && bg.id !== activeId) return 'data:image/jpeg;base64,' + (await snapHidden(bg)).toJPEG(60).toString('base64');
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
    // Nova on the phone: the user's own mobile is called (phone.js) for questions while they're away; the guardian is asked
    // for a second yes, and warned of scams, on WhatsApp (waAskGuardian)
    phone: {
      who: role => role === 'guardian' ? (guardianReady() ? areas.local.guardian?.name || 'your guardian' : '') : phoneLib.ready(phoneKeys(), phoneOf(role)) ? 'you' : '',
      ask: (role, text, signal) => role === 'guardian' ? waAskGuardian(text, signal) : phoneCall(role, text, true, signal),
      warn: text => waSend(`Nova: ${text}`, null, 'guardian'),
      tell: text => phoneCall('me', text, false),
      away: () => ['idle', 'locked'].includes(electron.powerMonitor.getSystemIdleState(120)), // no keys or mouse for 2 minutes, or the screen is locked
    },
    whatsapp: { ready: () => wa.status === 'ready', send: waSend },
    exec: code => runCode(code),
    extensions: { install: extensions.install, check: extensions.check, list: extensions.list, remove: extensions.remove },
    groups: (op, name, tabId) => groupOp(op, name, tabId),
    browser: (op, arg, tabId) => browserOp(op, arg, tabs.find(x => x.id === tabId)),
    vault: {
      has: url => vault.has(url), sites: () => vault.sites(), forget: name => vault.forget(name), unlock: why => vault.unlock(askUser, why), lock: () => (vault.lock(), { ok: true, did: 'locked the saved logins' }),
      fill: async tabId => { const wc = tabs.find(x => x.id === tabId)?.view.webContents; return wc ? vault.fill(wc) : { ok: false, error: 'no such tab' }; },
    },
    async keys(tabId, keys = '', times = 1) {
      const wc = tabs.find(x => x.id === tabId)?.view.webContents;
      if (!wc) return { ok: false, error: 'no such tab' };
      const acting = tabs.find(x => x.id === tabId); acting.acted = Date.now();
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
    debug: (...a) => log('brain', ...a), // the brain's errors land in debug.log too: its own transcript is encrypted at rest
    busy(tabId, on) { const t = tabs.find(x => x.id === tabId); if (t) { t.busy = on; throttle(t); pushTabs(); } },
    mute(tabId, on) { tabs.find(x => x.id === tabId)?.view.webContents.setAudioMuted(on); pushTabs(); },
    notify(title, body) { if (Notification.isSupported() && !process.env.NOVA_QUIET) new Notification({ title, body: body.slice(0, 200), icon: path.join(HERE, 'icon.png'), silent: true }).show(); },
    async reopen() { const c = closed.pop(); if (!c) return null; newTab(c.url); return c.title || c.url; },
    allowPrivate(tabId) { const t = tabs.find(x => x.id === tabId); if (t) t.aiOk = true; }, // the user said yes: Nova may read this private tab, until it closes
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
    downloads: () => downloads.filter(d => !d.priv).slice(-3).map(({ name, state, percent }) => ({ name, state, percent })),
    skills,
    apps: { list: () => { try { return apps.list(); } catch { return []; } }, app: id => apps.app(id), tools: id => apps.tools(id), call: (...a) => apps.call(...a) },
    comeHome: () => !!guideWc && areas.local.avatar === 'on' && (guideHome(true), true),
    demoChips: list => { demoChips = Array.isArray(list) ? list.slice(0, 3) : null; pushStrip(); },
    book: bookOp, learn: learnOp, move: name => move(name), sysVoice: () => sysVoices !== 0, // false only once the shell has said there is no voice at all
    openDownloads: () => desktop.openPath(features.downloadDir()),
    async openDashboard(hash = 'nova') { openPage('settings', hash); },
    async openAccount() { openPage('account'); }, // nova://account: sealed, she opens it and the user types
  },
  commands: { onCommand: event(commandListeners) },
};
// keys.local.json and friends are read with fetch(chrome.runtime.getURL(...)) by the brain
const netFetch = globalThis.fetch;
globalThis.fetch = (u, o) => {
  if (String(u).startsWith('nova-ext:')) return Promise.resolve(new Response(fs.readFileSync(path.join(EXT, String(u).slice(9)))));
  const t0 = performance.now(), { action, target } = actionForUrl(u?.url ?? String(u)); // timed for the status page: host only
  return netFetch(u, o).then(r => { track({ action, target, ok: r.ok, status: r.status, ms: performance.now() - t0 }); return r; },
    e => { if (e?.name !== 'AbortError') track({ action, target, ok: false, status: 0, ms: performance.now() - t0 }); throw e; });
};
// usage counts for <site>/status (usage.js); Settings, Privacy turns them off
let usage = null;
function track(e) {
  usage ||= createUsage({ ...accountConfig(), fetch: netFetch, device: () => areas.local.deviceId || (areas.local.deviceId = crypto.randomUUID(), persist(), areas.local.deviceId), on: () => areas.local.usageStats !== false });
  usage.track(e);
}

ipcMain.handle('to-brain', (e, msg) => toBrain(msg, { tab: tabOf(e.sender) && info(tabOf(e.sender)) }));
ipcMain.handle('storage-get', (_e, name, keys) => areas[name] && area(name).get(keys));
ipcMain.handle('storage-set', (_e, name, obj) => areas[name] && area(name).set(obj));

// ---------- the user's own book (book.js): spending and health, in an encrypted file of its own. What it holds goes only to the
// shell (the chips on the tab strip) and to nova://me, never to Nova's settings, a website, the log or the AI ----------
const book = bookLib.make({ file: () => path.join(app.getPath('userData'), 'me.bin'), seal: s => safeStorage.encryptString(s), open: b => safeStorage.decryptString(b),
  canSeal: () => safeStorage.isEncryptionAvailable(), changed: () => { pushStrip(); tellMe(); } });
// her character takes it personally: fixed moves, no code from the AI
const MOVES = {
  cheer: [{ t: 0, pose: 'crouch' }, { t: .25, pose: 'jump', T: -28, face: 'happy', mouth: 'wow' }, { t: .7, pose: 'cheer', hL: [50, 84], hR: [150, 84], face: 'happy' }, { t: 1.1, pose: 'cheer', hL: [64, 96], hR: [136, 96], lean: 8, face: 'happy' }, { t: 1.5, pose: 'cheer', lean: -8, face: 'happy', mouth: 'smile' }, { t: 2.1, pose: 'table', face: 'wink', mouth: 'smile' }],
  worried: [{ t: 0, pose: 'ponder', mood: 'ask', mouth: 'oh' }, { t: .8, pose: 'ponder', head: -10, mouth: 'oh' }, { t: 1.5, pose: 'ponder', head: 8 }, { t: 2.2, pose: 'table' }],
};
const move = name => { if (MOVES[name] && areas.local.avatar === 'on') shell?.webContents.send('chibi', { cmd: 'dance', seq: MOVES[name] }); };
MOVES.dance = [{ t: 0, pose: 'cheer', T: -10, face: 'happy', mouth: 'wow' }, ...Array.from({ length: 6 }, (_, i) => ({ t: .4 + i * .45, pose: 'cheer', hL: [40 + (i % 2) * 24, 80 + (i % 2) * 20], hR: [136 + (i % 2) * 24, 100 - (i % 2) * 20], lean: i % 2 ? 12 : -12, T: i % 2 ? -18 : -4, face: 'happy' })), { t: 3.2, pose: 'jump', rot: 360, T: -30, face: 'happy', mouth: 'wow' }, { t: 4.2, pose: 'table', face: 'wink', mouth: 'smile' }];
let stripDay = '', sysVoices = null, demoChips = null; // demoChips: the demo's sample numbers, shown instead of the user's while it runs
function pushStrip() {
  let list = [];
  try { list = demoChips || book.chips(); } catch (e) { log('strip:', e.message); } // a book that won't open never takes the strip with it
  stripDay = bookLib.dayOf(Date.now());
  if (shell && !shell.webContents.isDestroyed()) shell.webContents.send('strip', list);
}
setInterval(() => { if (shell && stripDay && stripDay !== bookLib.dayOf(Date.now())) { pushStrip(); tellMe(); } }, 20000); // midnight
// the apps the user connected (mcp.js): keys in apps.bin, nothing of them in the settings, the log or the prompt
const apps = mcp.make({ file: () => path.join(app.getPath('userData'), 'apps.bin'), seal: s => safeStorage.encryptString(s), open: b => safeStorage.decryptString(b), canSeal: () => safeStorage.isEncryptionAvailable(), fetch: (...a) => netFetch(...a),
  catalog: JSON.parse(fs.readFileSync(path.join(HERE, 'apps.json'), 'utf8')), lab: !!process.env.NOVA_MCP_LAB && !!process.env.NOVA_PROFILE, openTab: u => newTab(u), log: (...a) => log(...a),
  changed: () => { for (const t of tabs) if (!t.view.webContents.isDestroyed() && t.view.webContents.getURL().split(/[?#]/)[0] === page('apps')) t.view.webContents.send('storage-changed', { apps: { newValue: Date.now() } }, 'me'); } });
async function appsOp(m) {
  try { return m.do === 'view' ? apps.view() : m.do === 'connect' ? await apps.connect({ id: m.id, url: m.url }) : m.do === 'disconnect' ? apps.disconnect(String(m.id)) : null; }
  catch (e) { return { ok: false, text: /can't encrypt/.test(e.message) ? e.message : "That didn't work." }; }
}
const isMe = wc => wc && !wc.isDestroyed() && [page('me'), page('learn')].includes(wc.getURL().split(/[?#]/)[0]);
const tellMe = () => { for (const t of tabs) if (isMe(t.view.webContents)) t.view.webContents.send('storage-changed', { me: { newValue: Date.now() } }, 'me'); }; // "look again": no values in it
async function bookOp(op, ...a) {
  try {
    const r = op === 'add' ? book.add(a[0]) : op === 'undo' ? book.undo() : op === 'goal' ? book.goal(...a) : op === 'strip' ? book.strip(...a) : op === 'ask' ? book.ask(...a)
      : op === 'insights' ? book.sayInsights() : op === 'briefing' ? book.briefing() : op === 'summary' ? { ok: true, data: book.summary() } : op === 'passport' ? { ok: true, data: book.passportFor() }
      : op === 'page' ? (openPage('me'), { ok: true, text: 'Here is your page.' }) : { ok: false, text: "I can't do that." };
    if (r.mood) move(r.mood);
    return r;
  } catch (e) { log('book:', e.name); return { ok: false, text: /can't encrypt/.test(e.message) ? e.message : "I couldn't save that just now." }; }
}
function learnOp(op, x) { try { return op === 'due' ? book.due() : op === 'record' ? book.record(x) : op === 'graded' ? book.graded(x) : []; } catch (e) { log('learn:', e.name); return []; } }
// ---------- accounts (account.js): the product site's account, signed in here. The session is sealed in account.bin ----------
function accountConfig() {
  let c = {}, k = {};
  try { c = JSON.parse(fs.readFileSync(path.join(HERE, 'account.config.json'), 'utf8')); } catch {}
  try { k = keysFile(); } catch {}
  return { url: process.env.NOVELLA_SUPABASE_URL || k.supabaseUrl || c.url, key: process.env.NOVELLA_SUPABASE_KEY || k.supabaseKey || c.key, site: c.site || '' };
}
// the status names the user and their email: only the shell and Novella's own pages hear it, never websites
let accountNow = null;
const accountTell = st => {
  accountNow = st;
  for (const wc of [shell?.webContents, ...tabs.map(t => t.view.webContents)]) if (wc && !wc.isDestroyed() && (wc === shell?.webContents || isOurs(wc.getURL()))) wc.send('storage-changed', { account: { newValue: st } }, 'account');
};
const account = accountLib.make({
  config: accountConfig(), createClient, fetch: (...a) => globalThis.fetch(...a), log: (...a) => log(...a),
  file: () => path.join(app.getPath('userData'), 'account.bin'), seal: s => safeStorage.encryptString(s), open: b => safeStorage.decryptString(b), canSeal: () => safeStorage.isEncryptionAvailable(),
  readSealed, writeSealed, local: () => areas.local, setLocal: obj => area('local').set(obj), openExternal: u => desktop.openExternal(u), tell: accountTell,
});
storageListeners.push((c, n) => account.changed(c, n));
const ACCOUNT_PAGES = ['account', 'settings', 'welcome'];
async function accountOp(m) {
  switch (m.act) {
    case 'status': return account.status();
    case 'signin': return account.signIn(m.email, m.password);
    case 'google': return account.google();
    case 'cancel': return account.cancel();
    case 'signout': return account.signOut();
    case 'sync': return account.sync();
    case 'profile': return account.profile();
    case 'profile-save': return account.saveProfile(m.profile);
    default: return null;
  }
}
// nova://me asks for things. Only that page: every call checks who is asking
async function meOp(m) {
  try {
    switch (m.do) {
      case 'view': return { ...book.view(), voice: areas.local.meVoice || 'computer', sysVoices, avatar: areas.local.avatar === 'on' };
      case 'add': return bookOp('add', m.list);
      case 'remove': return book.remove(m.id);
      case 'goal': return book.goal(m.kind, m.n, m.per);
      case 'strip': return book.strip(m.kind, !!m.on);
      case 'import': {
        const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Statements and exports', extensions: ['csv', 'tsv', 'txt', 'xml'] }] });
        if (r.canceled || !r.filePaths[0]) return null;
        if (/\.xml$/i.test(r.filePaths[0])) { // Apple Health's export.xml, which can be a gigabyte: read a line at a time
          const got = await imports.appleHealth(fs.createReadStream(r.filePaths[0], 'utf8'));
          if (!got.length) return { ok: false, text: "I couldn't find steps, sleep, water, weight or exercise in that file. Choose export.xml from the Apple Health export." };
          const all = { added: 0, same: 0, skipped: 0 };
          for (const src of new Set(got.map(e => e.src))) { const x = book.bulk(got.filter(e => e.src === src), src); for (const k in all) all[k] += x[k]; }
          return { ok: true, text: `Added ${all.added}.${all.same ? ` ${all.same} were already here.` : ''}` };
        }
        if (fs.statSync(r.filePaths[0]).size > 30e6) return { ok: false, text: 'That file is too big.' };
        const got = imports.table(fs.readFileSync(r.filePaths[0], 'utf8'));
        if (!got.list.length) return { ok: false, text: "I couldn't find dates and amounts in that file." };
        const x = book.bulk(got.list, got.what === 'statement' ? 'bank' : 'file');
        return { ok: true, text: `Added ${x.added}.${x.same ? ` ${x.same} were already here.` : ''}${x.skipped ? ` ${x.skipped} couldn't be read.` : ''}` };
      }
      case 'export': {
        const r = await dialog.showSaveDialog(win, { defaultPath: path.join(features.downloadDir(), 'novella-my-data.json') });
        if (r.canceled || !r.filePath) return null;
        fs.writeFileSync(r.filePath, book.export());
        return { ok: true, text: `Saved as ${path.basename(r.filePath)}. That copy isn't encrypted: keep it somewhere safe.` };
      }
      case 'erase': return book.erase();
      case 'learn': return book.learnView();
      case 'forget-topic': return book.forgetTopic(String(m.topic));
      case 'passport': {
        const r = await dialog.showSaveDialog(win, { defaultPath: path.join(features.downloadDir(), 'skill-passport.txt') });
        if (r.canceled || !r.filePath) return null;
        fs.writeFileSync(r.filePath, `Skill passport, ${book.today()}\nEach line comes from questions answered in Novella.\n\n${book.passport().map(t => `${t.topic}: ${t.level}, ${t.right} of ${t.asked} answers right over ${t.questions} questions, last on ${t.last}`).join('\n')}\n`);
        return { ok: true, text: `Saved as ${path.basename(r.filePath)}.` };
      }
    }
  } catch (e) { log('me:', e.name); return { ok: false, text: /can't encrypt/.test(e.message) ? e.message : "That didn't work. Nothing was changed." }; }
  return { ok: false, text: "I can't do that." };
}

// ---------- exec: Nova's free hand. The planner writes JavaScript that runs here, in the browser's main process, with the
// browser's own parts in scope, so anything the user could do (and more) she can work out and do herself, then check it worked.
// Secrets stay out of reach: her output goes back into the prompt, so keys, the password vault and the encrypted store must never be readable.
// ponytail: a deny-list, not a sandbox (it is easy to get round): what protects the user is that every run asks them first (rules.js)
const SECRET = /keys\.local\.json|vault\.bin|\bme\.bin|\bapps\.bin|nova-storage|airouter|elevenlabs|\.env\b|Login Data|Cookies|Local State|safeStorage/i;
// her skills folder is read-only here: a new or changed skill goes through her "skill save" step, which the user confirms
const WRITES = /^(writeFile|appendFile|write|mkdir|rm|rmdir|unlink|rename|copyFile|cp|symlink|link|truncate|createWriteStream|chmod|utimes)(Sync)?$/; // ponytail: fs.open with 'w' still slips through; exec is a deny-list anyway
const inSkills = x => path.resolve(String(x?.href ? fileURLToPath(x) : x)).toLowerCase().startsWith(path.resolve(skills.dir).toLowerCase());
const guard = (obj, name) => new Proxy(obj, { get(t, k) {
  const v = t[k];
  if (typeof v !== 'function') return v;
  return (...a) => {
    if (a.some(x => SECRET.test(String(x?.href || x)))) throw new Error(`${name}.${String(k)}: that file holds secrets and is off limits`);
    if (WRITES.test(String(k)) && a.slice(0, 2).some(x => (typeof x === 'string' || x?.href) && inSkills(x))) throw new Error(`${name}.${String(k)}: the skills folder only changes through a "skill" save step, which the user confirms`);
    return v.apply(t, a);
  };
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
    // her character on the tab strip plays a timeline of poses (see the chibi-animate skill)
    chibi: timeline => {
      if (!Array.isArray(timeline) || !timeline.length) return 'chibi(timeline): give a non-empty array of keyframes';
      if (areas.local.avatar !== 'on') return 'her character is hidden: turn it on first (set avatar on)';
      shell.webContents.send('chibi', { cmd: 'dance', seq: JSON.parse(JSON.stringify(timeline)).slice(0, 60) });
      return `playing ${timeline.length} keyframes`;
    },
    // a theme of her own making: CSS tokens over the current theme (see the restyle-browser skill); null puts it back
    restyle: tokens => {
      if (tokens == null) return area('local').set({ customTheme: null }).then(() => 'back to the normal theme');
      const ok = Object.fromEntries(Object.entries(tokens || {}).filter(([k, v]) => /^--[a-z][a-z0-9-]{0,30}$/.test(k) && /^[^;{}<>]{1,120}$/.test(String(v))));
      return area('local').set({ customTheme: { ...(areas.local.customTheme || {}), ...ok } }).then(() => `set ${Object.keys(ok).length} tokens`);
    },
  };
  if (/\bnova:\/\/skill\b|\bskill\.html|novella\s*\.\s*call/i.test(code)) return { ok: false, error: 'skills only change through a "skill" save step, which the user confirms' };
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
// in front of a private tab she wasn't let into, what she says may be off that page: the computer's own voice says it, so it isn't sent anywhere
const privateFront = () => { const t = active(); return !!t?.private && !t.aiOk; };
function speak(text, settings = {}) {
  const gen = hushed, local = !!settings.localVoice || privateFront();
  voiceQueue = voiceQueue.then(async () => {
    if (gen !== hushed || !text) return;
    let audio = null, words = null, align = null;
    // automated test runs (NOVA_DEBUG / NOVA_QUIET) use the free system voice: ElevenLabs credits are only spent when a person runs Novella
    if (settings.elevenKey && !local && !process.env.NOVA_DEBUG && !process.env.NOVA_QUIET) {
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
    pushTalk();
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
      if (t === 'session_started' && this.ws === ws) { this.ready = true; log('ears ready', m.session_id || ''); for (const b of this.backlog.splice(0)) this.send(b); if (this.commitWhenReady) endUtterance(); }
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
    if (!text) return void (ptt.said = false);
    caption({ kind: 'heard', text: named(text) });
    if (setupLive()) return area('session').set({ setupHeard: { text, t: Date.now() } });
    const name = areas.local.name || 'Nova', held = ptt.said; ptt.said = false;
    toBrain({ type: 'heard', text: held && addressedFn?.(text, name) == null ? `${name}, ${text}` : text });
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
// ---------- push-to-talk (talkMode hold, the default): hold Space outside a text box, let go to send ----------
// The shell streams only while it is held; the brain gets it as said to her. Nova's own Space presses (her key action) never count.
const talkMode = () => areas.local.talkMode || 'hold';
const ptt = { held: false, tail: 0, said: false };
const pushTalk = () => shell?.webContents.send('ptt', { hold: talkMode() === 'hold' && !setupLive(), held: ptt.held });
ipcMain.on('ptt', e => {
  const t = tabOf(e.sender);
  const take = talkMode() === 'hold' && ears.on && !setupLive() && !vid.enrol && !(t && Date.now() - (t.acted || 0) < 1500);
  e.returnValue = take;
  if (!take || ptt.held) return;
  ptt.held = true; ptt.said = true;
  hush(); // talking over her cuts her off, as in a conversation
  caption({ kind: 'partial', text: 'Listening…' });
  if (!ears.ws) ears.open();
  pushTalk();
});
const pttUp = () => { if (!ptt.held) return; ptt.held = false; ptt.tail = Date.now() + 4000; pushTalk(); };
ipcMain.on('ptt-up', pttUp);
storageListeners.push(c => { if (c.talkMode) pushTalk(); });
// ---------- first-run setup: the welcome page holds her ears, no name needed, and gets what was heard (it matches answers to its own buttons) ----------
const setupVoice = { wc: null, was: false };
const setupLive = () => setupVoice.wc && !setupVoice.wc.isDestroyed() && /welcome\.html/.test(setupVoice.wc.getURL());
function setupListen(wc, on) {
  if (on) {
    if (!setupLive()) { setupVoice.was = ears.on; wc.once('destroyed', () => setupVoice.wc === wc && setupListen(wc, false)); wc.on('did-navigate', () => setupVoice.wc === wc && setupListen(wc, false)); }
    setupVoice.wc = wc;
    if (ears.on) ears.open(); else ears.listen(true);
  } else if (setupVoice.wc) { setupVoice.wc = null; if (!setupVoice.was) ears.listen(false); }
  pushTalk(); // the walkthrough listens hands-free; push-to-talk comes back after it
  return true;
}
function gateOpen() {
  if (setupLive()) return true;
  if (talkMode() === 'hold') return ptt.held || Date.now() < ptt.tail;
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
    if (talkMode() === 'hold' || !wake) return;
    gate.ring.push(b); gate.ring.splice(0, gate.ring.length - 20);
    return wake.feed(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)));
  }
  gate.wasOpen = true;
  if (ears.ready && ears.ws?.readyState === 1) ears.send(b);
  else { ears.backlog.push(b); ears.backlog.splice(0, ears.backlog.length - 40); if (!ears.ws) ears.open(); }
}
function endUtterance() {
  log('utterance end', gateOpen() ? '' : '(her name was not heard, so nothing was sent)');
  if (!ears.ws || ears.ws.readyState !== 1 || !ears.ready) { if (ears.ws || ears.opening) ears.commitWhenReady = true; return; }
  ears.commitWhenReady = false;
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
// the pass mark: the exact value from Settings' advanced slider if set (0.3–0.95), else the mode's (relaxed / normal / strict)
const vidGate = () => { const g = +areas.local.voiceIdGate; return areas.local.voiceIdGate != null && g >= 0.3 && g <= 0.95 ? g : (voiceid.THRESHOLDS[areas.local.voiceIdStrict] || voiceid.THRESHOLDS.normal); };
const secsOf = frames => frames.reduce((n, b) => n + b.length, 0) / 32000;
function judge() {
  const pcm = voiceid.join(vid.frames), secs = pcm.length / 16000;
  const print = Float32Array.from(areas.local.voicePrint), mine = voiceid.embed(pcm), score = voiceid.similarity(print, mine);
  const thr = vidGate() - (secs < VID_JUDGE_S ? VID_SHORT_EASE : 0);
  const ok = score >= thr;
  vid.state = ok ? 'me' : 'other';
  ok ? vid.passed++ : vid.ignored++;
  vid.log.push({ t: Date.now(), secs: +secs.toFixed(2), score: +score.toFixed(3), thr: +thr.toFixed(2), ok }); vid.log.splice(0, vid.log.length - 30);
  area('session').set({ voiceIdLast: vid.log.at(-1) }); // Settings shows it: the score the last utterance reached, against the gate
  log('voice id', ok ? 'you' : 'not you, ignored', score.toFixed(3), '>=', thr.toFixed(2), secs.toFixed(1) + 's');
  // a confident match nudges the voiceprint, so it follows your voice through colds and new microphones
  if (ok && secs >= VID_JUDGE_S && score >= thr + VID_LEARN) areas.local.voicePrint = Array.from(voiceid.average([print, print, print, print, print, print, print, print, print, mine])), persist();
  if (ok) for (const f of vid.frames) hear(f);
  vid.frames = [];
}
ipcMain.on('pcm', (_e, buf) => {
  const b = Buffer.from(buf);
  if (vid.enrol) return void vid.enrol.frames.push(b); // enrolling: nothing goes anywhere else
  // holding Space is the user saying "this is me, talking to you": no voice check and no detector can drop it
  if (ptt.held && ears.on && !vid.cal?.active) return hear(b);
  if (!ears.on || vid.cal?.active || vid.live?.on) return; // calibrated hearing takes 'frame' instead
  if (!vidOn()) return hear(b);
  if (vid.state === 'me') return hear(b);
  if (vid.state === 'other') return;
  vid.frames.push(b);
  if (secsOf(vid.frames) >= VID_JUDGE_S) judge();
});
// the voice line heard the user stop talking: ask for the final words, hand them to the brain
ipcMain.on('utterance-end', () => {
  if (vid.enrol) return enrolTake();
  if (talkMode() === 'hold' && Date.now() < ptt.tail) { vid.state = 'listen'; vid.frames = []; return endUtterance(); } // a push-to-talk sentence, let go of
  if (vid.cal?.active || vid.live?.on) return;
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
// ---------- calibrated hearing (voicecal.js, hearing.js): when the user has calibrated and it's on, it replaces the loudness detector and
// Voice ID above. The name gate stays. Off, not calibrated, or broken: 'pcm' works exactly as before.
vid.live = createLive({
  saved: () => areas.local.voicePrintCal, on: () => areas.local.hearing === 'on', send: p => hear(Buffer.from(p.buffer, p.byteOffset, p.byteLength)), end: endUtterance,
  failed: e => { log('calibrated hearing failed, back to the usual hearing:', e.message); caption({ kind: 'error', text: 'Calibrated hearing stopped working, so I\'m listening the usual way.' }); },
});
vid.cal = createVoiceCal({
  mic: on => { if (on) { hush(); ears.close(); } if (shell?.webContents && !shell.webContents.isDestroyed()) shell.webContents.send('mic', on || ears.on); },
  keep: r => area('local').set({ voicePrintCal: r, hearing: 'on' }), saved: () => areas.local.voicePrintCal,
  fit: takes => new Promise((done, fail) => {
    const p = utilityProcess.fork(path.join(HERE, 'calibrate-worker.js')), end = (f, v) => { clearTimeout(limit); p.kill(); f(v); };
    const limit = setTimeout(() => end(fail, new Error('Calibration took too long.')), 300000);
    p.once('message', r => r.ok ? end(done, r.result) : end(fail, new Error(r.error)));
    p.once('exit', () => end(fail, new Error('Calibration stopped unexpectedly. Try again.')));
    p.once('spawn', () => p.postMessage(takes));
  }),
});
ipcMain.on('frame', (e, buf) => {
  if (e.sender !== shell?.webContents) return;
  if (!vid.cal.active && (vid.enrol || !ears.on || !vid.live.on || ptt.held)) return; // push-to-talk: the key says when, not the detector
  const pcm = new Int16Array(buf instanceof ArrayBuffer ? buf : buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  if (pcm.length !== 1600) return;
  vid.cal.active ? vid.cal.frame(pcm) : vid.live.frame(pcm);
});
function calStart(wc) {
  if (vid.enrol) return { ok: false, error: 'Voice ID is being set up. Finish that first.' };
  const r = vid.cal.start(wc.id);
  if (r.ok) { const id = wc.id, over = () => vid.cal.end(id); wc.once('destroyed', over); wc.once('did-navigate', over); }
  return r;
}
const LAB_RESULT = path.join(HERE, '..', 'voice-lab', 'data', 'calibration', 'result.json');
const labResult = () => { if (app.isPackaged) return null; try { const r = JSON.parse(fs.readFileSync(LAB_RESULT, 'utf8')); return hearing.valid(r) ? r : null; } catch { return null; } };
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
    // as in any browser: an address opens, anything else is a web search. Requests for Nova have their own box, in her panel.
    const go = parse(m.com ? dotCom(m.text) : m.text);
    if (!go) return;
    const u = go.url ? resolve(go.url) : searchUrl(go.search);
    if (m.newTab) newTab(u, { private: !!t?.private }); else t?.view.webContents.loadURL(u).catch(() => {});
    if (m.typed) focusPage(true);
  }
  else if (m.type === 'say') toBrain({ type: 'heard', text: m.text, typed: true });
  else if (m.type === 'back') t && step(t.view.webContents, -1);
  else if (m.type === 'forward') t && step(t.view.webContents, 1);
  else if (m.type === 'reload') t && reload(t.view.webContents);
  else if (m.type === 'home') t?.view.webContents.loadURL(START);
  else if (m.type === 'newTab') { newTab(); focusAddress(); }
  else if (m.type === 'suggest') {
    const s = areas.local, items = m.q == null ? [] : suggest(m.q, { history: t?.private ? [] : s.history, bookmarks: s.bookmarks, engine: { duckduckgo: 'DuckDuckGo', bing: 'Bing', brave: 'Brave' }[s.search] || 'Google' }); // a private tab shows no history
    shell.webContents.send('suggest', { q: m.q, items });
  }
  else if (m.type === 'suggest-show') { // the rows as the shell has them, and which is picked
    dropAt = m.items?.length ? { x: m.x, y: m.y, width: m.w, height: m.items.length * 36 + 26 } : null;
    if (dropAt) drop?.webContents.send('suggest', { items: m.items, at: m.at });
    layout();
  }
  else if (m.type === 'suggest-pick') shell.webContents.send('suggest', { pick: m.i, newTab: !!m.newTab });
  else if (m.type === 'stopLoad') stopLoading(t);
  else if (m.type === 'link-menu') linkMenu(m);
  else if (m.type === 'dashboard') chrome.nova.openDashboard();
  else if (m.type === 'panel') area('local').set({ panel: (m.on ?? areas.local.panel === 'off') ? 'on' : 'off' });
  else if (m.type === 'select') { select(m.id); if (m.mouse) focusPage(true); } // a click goes to the page; Enter on the strip stays there
  else if (m.type === 'group-toggle') groupOp('toggle', groups.get(m.id)?.name);
  else if (m.type === 'close') closeTab(m.id);
  else if (m.type === 'prompt-answer') endPrompt(m.id, m.value);
  else if (m.type === 'open-blocked' && t?.blocked?.length) { const list = t.blocked; t.blocked = []; list.forEach((u, i) => canOpen(t.view.webContents, u) && newTab(u, { activate: !i, opener: t })); pushTabs(); }
  else if (m.type === 'mute') chrome.nova.mute(m.id, !tabs.find(x => x.id === m.id)?.view.webContents.isAudioMuted());
  else if (m.type === 'stopAll') toBrain({ type: 'stop', all: true });
  else if (m.type === 'toggle') commandListeners.forEach(f => f('toggle-listen'));
  else if (m.type === 'stop') toBrain({ type: 'stop' });
  else if (m.type === 'confirm') toBrain({ type: 'confirm', ok: m.ok });
  else if (m.type === 'height') { shellH = m.h; shellSide = m.side || 0; layout(); }
  else if (m.type === 'hole') { pageRect = m.page?.width ? m.page : null; appRect = m.app; layout(); }
  else if (m.type === 'webapp') webApp(m.url);
  else if (m.type === 'open') newTab(m.url, { activate: !m.background });
  else if (m.type === 'me') _e.sender === shell.webContents && openPage(m.kind === 'cards' ? 'learn' : 'me');
  else if (m.type === 'strip-off') _e.sender === shell.webContents && bookOp('strip', m.kind, false);
  else if (m.type === 'voices') { if (_e.sender === shell.webContents) sysVoices = m.n; }
  else if (m.type === 'bookmark') toggleBookmark();
  else if (m.type === 'tab-menu') tabMenu(m.id);
  else if (m.type === 'find') findIn(m);
  else if (m.type === 'download-open') openDownload(m.id);
  else if (m.type === 'chrome-colors') { try { win.setTitleBarOverlay({ color: m.color, symbolColor: m.symbol, height: m.height }); } catch {} }
  else if (m.type === 'sideHeight') { if (m.h !== sideH || (m.w || SIDE_W) !== sideW) { sideH = m.h; sideW = m.w || SIDE_W; layout(); } }
  else if (m.type === 'voice-start') ticker?.webContents.send('ticker', { kind: 'nova-start', id: m.id, text: m.text });
  else if (m.type === 'ticker') { tickerH = m.show ? m.h : 0; layout(); }
  else if (m.type === 'sheet') { sheetOpen = m.open; layout(); if (!m.open) focusPage(); }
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
  const key = keysFile().spekoKey; if (!key) return null; // release builds carry no keys
  const r = await netFetch('https://api.speko.dev/v1/usage', { headers: { Authorization: `Bearer ${key}` } }).catch(() => null);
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
const keysFile = () => { const f = path.join(EXT, 'keys.local.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {}; };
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

// ---------- keys (the list is in keys.js). fromPage: the press happened in a tab, which gets the LATE ones first ----------
function keys(e, input, fromPage = false) {
  if (input.type !== 'keyDown' || input.isComposing) return; // half-typed Hindi or Japanese is the input method's
  const action = shortcut(asPcKey(process.platform, input));
  if (!action) return;
  if (action === 'stop') { const t = active(); if (t && (t.waiting || t.cover || t.view.webContents.isLoadingMainFrame())) stopLoading(t); return; } // the page, and Nova, still get their Esc
  if (fromPage && isLate(action)) return;
  e.preventDefault();
  runKey(action);
}
// a LATE press the page didn't use itself
ipcMain.on('page-key', (e, k) => {
  if (tabOf(e.sender) !== active()) return;
  const action = shortcut(asPcKey(process.platform, { key: String(k?.key || ''), code: String(k?.code || ''), control: !!k?.control, alt: !!k?.alt, shift: !!k?.shift, meta: !!k?.meta, isAutoRepeat: !!k?.repeat }));
  if (isLate(action)) runKey(action);
});
ipcMain.on('page-mouse', (e, by) => { if (tabOf(e.sender) === active() && Math.abs(by) === 1) step(e.sender, by); }); // the mouse's Back and Forward buttons, when the page left them alone
// a film site asked for copy protection and was refused: say why, once
ipcMain.on('drm', e => { const t = tabOf(e.sender); if (!t || t.drm || t.busy || t.id !== activeId) return; t.drm = true; caption({ kind: 'nova', text: "Novella can't play this site's protected video yet. It will play in Chrome or Firefox." }); });
function moveTab(t, by) {
  const i = tabs.indexOf(t), o = tabs[i + by];
  if (!t || !o || !!o.pinned !== !!t.pinned || (o.group || null) !== (t.group || null)) return;
  [tabs[i], tabs[i + by]] = [o, t];
  pushTabs();
}
function runKey(action) {
  const t = active(), wc = t?.view.webContents;
  const shellFocus = (...msg) => { shell.webContents.focus(); shell.webContents.send(...msg); };
  const go = x => { if (x) { select(x.id); focusPage(true); } };
  if (/^tab-\d$/.test(action)) return go(action === 'tab-9' ? tabs.at(-1) : tabs[+action.at(-1) - 1]);
  switch (action) {
    case 'talk': return commandListeners.forEach(f => f('toggle-listen'));
    case 'open-file': return dialog.showOpenDialog(...ownWin(), { properties: ['openFile'] }).then(r => { if (!r.canceled) newTab(pathToFileURL(r.filePaths[0]).href), focusPage(true); });
    case 'clear-data': openPage('settings', 'privacy'); return focusPage(true);
    case 'address': case 'address-k': return shellFocus('focus-address');
    case 'find': return shellFocus('find', { open: true });
    case 'find-next': case 'find-prev': return shellFocus('find', { open: true, step: true, back: action === 'find-prev' });
    case 'bookmark': return toggleBookmark();
    case 'bookmarks-bar': return area('local').set({ bmbar: (areas.local.bmbar || 'on') === 'on' ? 'off' : 'on' });
    case 'history': case 'downloads': case 'bookmarks': openPage(action); return focusPage(true);
    case 'reload': return wakeTab(t) || (wc && reload(wc));
    case 'hard-reload': return wakeTab(t) || (wc && reload(wc, true));
    case 'next-tab': case 'prev-tab': return go(tabs[(tabs.indexOf(t) + (action === 'prev-tab' ? -1 : 1) + tabs.length) % tabs.length]);
    case 'move-left': return moveTab(t, -1);
    case 'move-right': return moveTab(t, 1);
    case 'new-tab': newTab(); return focusAddress();
    case 'private-tab': newTab(START, { private: true }); return focusAddress();
    case 'reopen': return chrome.nova.reopen().then(() => focusPage(true));
    case 'close-tab': closeTab(activeId).then(() => focusPage(true)); return focusPage(true);
    case 'close-window': return win.close();
    case 'zoom-in': case 'zoom-out': case 'zoom-reset': return wc && features.run('zoom', action.slice(5), wc);
    case 'back': return wc && step(wc, -1);
    case 'forward': return wc && step(wc, 1);
    case 'home': return wc?.loadURL(START).catch(() => {});
    case 'fullscreen':
      if (fullTab != null) return tabs.find(x => x.id === fullTab)?.view.webContents.executeJavaScript('document.exitFullscreen()', true).catch(() => {});
      return win.setFullScreen(!win.isFullScreen());
    case 'devtools': return wc?.toggleDevTools();
    case 'source': return t && viewSource(t);
    case 'print': return wc?.print();
    case 'save': return wc && savePage(wc);
  }
}
const wakeTab = t => { if (!t?.asleep) return false; select(t.id); return true; }; // a sleeping tab has nothing to reload: waking it loads it
function viewSource(t) { const u = t.view.webContents.getURL(); if (/^https?:/.test(u)) { newTab('view-source:' + u, { opener: t }); focusPage(true); } }
// the two that ask where: "Save as…". What the user picked waits in saveTo for the download to start.
async function saveAs(name) {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(features.downloadDir(), name.replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ').trim().slice(0, 120) || 'download') });
  return r.canceled ? null : r.filePath;
}
async function saveUrl(wc, url) {
  let name = 'download'; try { const u = new URL(url); name = /^https?:$/.test(u.protocol) ? decodeURIComponent(u.pathname.split('/').pop()) || u.hostname + '.html' : 'image.' + (/^data:image\/(\w+)/.exec(url)?.[1] || 'png'); } catch {}
  const file = await saveAs(name);
  if (!file || wc.isDestroyed()) return;
  saveTo.set(url, file);
  wc.downloadURL(url);
}
async function savePage(wc) {
  if (!/^https?:/.test(wc.getURL())) return;
  const file = await saveAs((wc.getTitle() || 'page') + '.html');
  if (file && !wc.isDestroyed()) wc.savePage(file, 'HTMLComplete').then(() => caption({ kind: 'nova', text: 'Page saved.' }), () => caption({ kind: 'error', text: "That page couldn't be saved." }));
}

// downloads go straight to Downloads (no Save dialog a blind user can't see), and Nova says when they finish
const downloads = [];
const taken = new Set(); // names given to downloads still running: their files may not exist yet
const saveTo = new Map(); // address → the place picked in "Save as…"
function watchDownloads(ses, priv = false) {
  ses.on('will-download', (_e, item) => {
    const dir = features.downloadDir();
    let name = item.getFilename(), p = path.join(dir, name);
    for (let n = 1; fs.existsSync(p) || taken.has(p); n++) p = path.join(dir, name.replace(/(\.[^.]*)?$/, ` (${n})$1`)); // never overwrite
    const from = saveTo.size ? item.getURLChain()[0] : '', picked = saveTo.get(from);
    if (picked) { saveTo.delete(from); p = picked; } // "Save as…": the user chose the place, and agreed to replace what was there
    item.setSavePath(p);
    taken.add(p);
    const d = { id: Date.now() + Math.random(), name: path.basename(p), path: p, url: item.getURL(), t: Date.now(), state: 'downloading', percent: 0, priv };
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
      toBrain({ type: 'downloaded', priv, name: priv ? 'a file from a private tab' : d.name, folder: path.basename(dir), ok: state === 'completed', size: kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${Math.round(kb)} KB` });
    });
  });
}

let getSettings, askUser;
// site permissions: camera, mic, location and notifications are asked once per site, by voice or the Yes/No buttons,
// and remembered (settings → Site permissions to change). Full screen and copy are harmless; everything else is refused.
const ASKED = { media: 'use your microphone or camera', geolocation: 'know your location', notifications: 'show you notifications', 'clipboard-read': 'read what you copied', pointerLock: 'hide and hold your mouse pointer' };
// the user signed in on a page themselves: offer to save it. The origin is the sender's real address, not anything the page says.
ipcMain.on('login-seen', (e, d) => {
  if (e.sender.session !== session.fromPartition('persist:nova')) return; // private tabs remember nothing
  vault.offer(e.sender.getURL(), d?.username, d?.password, askUser).catch(err => log('vault:', err.message));
});
const originOf = u => { try { const o = new URL(u).origin; return o === 'null' ? null : o; } catch { return null; } };
// what was answered for a site: the microphone and the camera apart, older answers kept them together
function savedPerm(origin, perm, types) {
  const s = areas.local.sitePerms?.[origin] || {};
  if (perm !== 'media') return s[perm];
  const each = types.map(x => s[`media:${x}`] ?? s['media:audio+video']);
  return each.includes(false) ? false : each.every(x => x === true) ? true : undefined;
}
const FREE = ['fullscreen', 'clipboard-sanitized-write', 'display-capture']; // display-capture: the picker asks
const NEVER_OPEN = /^(file|javascript|data|vbscript|shell|about|blob|chrome|devtools|nova|search(-ms)?|ms-.*|res|jar|view-source):/i; // a link must not start these programs
const asking = new Map(); // the same question twice at once is asked once
function permissions(s, priv) {
  // Nova's own pages (the voice line with her microphone, the dashboard) are files we ship, never a website: always allowed
  // (a file: page that isn't ours, such as a saved web page, gets nothing)
  const ours = url => String(url || '').startsWith(OURS);
  s.setPermissionCheckHandler((wc, perm, origin, d) => {
    if (ours(d?.requestingUrl || (/^file:/.test(origin) ? wc?.getURL() : origin)) || FREE.includes(perm)) return true;
    if (priv) return false;
    const o = originOf(origin), type = d?.mediaType;
    if (perm === 'speaker-selection') return savedPerm(o, 'media', ['audio']) === true;
    return savedPerm(o, perm, type === 'audio' || type === 'video' ? [type] : ['audio', 'video']) === true;
  });
  s.setPermissionRequestHandler(async (wc, perm, cb, d) => {
    if (ours(d?.requestingUrl) || FREE.includes(perm)) return cb(true);
    const t = wc && tabOf(wc);
    if (perm === 'openExternal') { // mailto:, zoommtg: and the like: asked every time, and only after a real press
      const u = String(d?.externalURL || '');
      if (!u || NEVER_OPEN.test(u) || !t || t.busy || t.id !== activeId || Date.now() - (t.input || 0) > 10000) return cb(false);
      const r = await dialog.showMessageBox(...ownWin(), { type: 'question', buttons: ['Open', 'Cancel'], defaultId: 1, cancelId: 1, title: 'Novella', message: `Open this ${u.split(':')[0]} link in another app?`, detail: `${originOf(d?.requestingUrl) || 'This page'} asks for it.\n${u.slice(0, 200)}` });
      return cb(r.response === 0);
    }
    if (!ASKED[perm] || !askUser) return cb(false);
    const origin = originOf(d?.requestingUrl);
    if (!origin) return cb(false); // a sandboxed or data: frame has no address to name or remember: refused
    const types = perm === 'media' ? (d?.mediaTypes?.length ? [...d.mediaTypes] : ['audio']) : [];
    const give = yes => { if (yes && perm === 'media' && t) t.media = true; cb(yes); };
    const saved = savedPerm(origin, perm, types);
    if (saved != null) return give(saved);
    const key = `${priv} ${origin} ${perm} ${types}`;
    const what = perm !== 'media' ? ASKED[perm] : types.length > 1 ? 'use your microphone and camera' : types[0] === 'video' ? 'use your camera' : 'use your microphone';
    if (!asking.has(key)) asking.set(key, askUser(`${new URL(origin).hostname.replace(/^www\./, '')} wants to ${what}. Allow it?`).catch(() => false).finally(() => asking.delete(key)));
    const ok = await asking.get(key);
    if (!priv) { const all = { ...areas.local.sitePerms }; all[origin] = { ...all[origin], ...(perm === 'media' ? Object.fromEntries(types.map(x => [`media:${x}`, ok])) : { [perm]: ok }) }; areas.local.sitePerms = all; persist(); }
    give(ok);
  });
  // sharing a screen or a window. Wayland and macOS show their own picker; elsewhere it is Novella's
  s.setDisplayMediaRequestHandler(async (req, cb) => {
    const give = v => { try { cb(v); } catch {} };
    const wc = req.frame && webContents.fromFrame(req.frame), t = wc && tabOf(wc);
    if (!t || t.busy || t.id !== activeId || !req.videoRequested) return give(null);
    const list = await electron.desktopCapturer.getSources({ types: ['screen', 'window'], thumbnailSize: { width: 320, height: 200 } }).catch(() => []);
    if (!list.length) return give(null);
    let pick;
    if (process.platform === 'linux' && app.commandLine.getSwitchValue('ozone-platform') === 'wayland') pick = list[0];
    else { const id = await askShell(t, { kind: 'pick', host: originOf(req.securityOrigin)?.replace(/^https?:\/\//, '') || 'This page', sources: list.map(x => ({ id: x.id, name: x.name, thumb: x.thumbnail.toDataURL() })) }); pick = list.find(x => x.id === id); }
    if (pick) t.media = true;
    give(pick ? { video: pick } : null);
  }, { useSystemPicker: true });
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
// right-click on a page: the usual browser menu, plus asking Nova (the list is in menus.js). Native menus: screen readers read them.
const popup = items => Menu.buildFromTemplate(items).popup({ window: win });
function pageMenu(wc, p) {
  const t = tabOf(wc), url = wc.getURL(), fromShell = wc === shell?.webContents;
  const all = areas.local.bookmarks || [];
  const media = (what, n) => p.frame?.executeJavaScript(`(() => {
    const all = [...document.querySelectorAll('video, audio')], m = all.find(x => x.currentSrc === ${JSON.stringify(p.srcURL || '')}) || all[0];
    if (!m) return;
    switch (${JSON.stringify(what)}) {
      case 'play': return m.paused ? void m.play() : m.pause();
      case 'mute': m.muted = !m.muted; return;
      case 'loop': m.loop = !m.loop; return;
      case 'controls': m.controls = !m.controls; return;
      case 'speed': m.playbackRate = ${Number(n) || 1}; return;
      case 'pip': return void (document.pictureInPictureElement ? document.exitPictureInPicture() : m.requestPictureInPicture());
    } })()`, true)?.catch(() => {});
  const items = pageItems(p, {
    canBack: wc.navigationHistory.canGoBack(), canForward: wc.navigationHistory.canGoForward(), loading: wc.isLoadingMainFrame(), muted: wc.isAudioMuted(), zoom: Math.round(wc.getZoomFactor() * 100),
    private: !!t?.private, bookmarked: all.some(b => b.url === url), web: !!t && /^https?:/.test(url), tab: !!t, app: fromShell, ours: isOurs(url), url,
  }, {
    canOpen: u => canOpen(wc, u),
    open: (u, o) => canOpen(wc, u) && newTab(u, { ...o, opener: o?.private ? null : t }),
    search: q => newTab(searchUrl(q), { opener: t }),
    copyText: x => clipboard.writeText(x), copyImage: () => wc.copyImageAt(p.x, p.y), download: u => wc.downloadURL(u), saveUrl: u => saveUrl(wc, u),
    bookmarkLink: (u, title) => { const have = areas.local.bookmarks || []; if (!have.some(b => b.url === u)) area('local').set({ bookmarks: [...have, { url: u, title, t: Date.now() }] }); },
    bookmarkPage: () => toggleBookmark(), ask: text => toBrain({ type: 'heard', text, typed: true }), read: x => speakAs(x),
    external: u => desktop.openExternal(u), spell: w => wc.replaceMisspelling(w), learn: w => wc.session.addWordToSpellCheckerDictionary(w),
    edit: what => wc[what](), media, emoji: app.isEmojiPanelSupported() ? () => app.showEmojiPanel() : null,
    back: () => step(wc, -1), forward: () => step(wc, 1), reload: () => reload(wc), hardReload: () => wc.reloadIgnoringCache(), stop: () => t ? stopLoading(t) : wc.stop(),
    savePage: () => savePage(wc), pdf: () => features.run('pdf', null, wc), print: () => wc.print(), find: () => runKey('find'), zoom: how => features.run('zoom', how, wc),
    mute: () => { wc.setAudioMuted(!wc.isAudioMuted()); pushTabs(); }, fullscreen: () => runKey('fullscreen'), reloadFrame: () => p.frame?.reload(), source: () => t && viewSource(t), inspect: () => wc.inspectElement(p.x, p.y),
  });
  popup(fromShell ? items.filter(x => x.label !== 'Inspect') : items);
}
// right-click on a bookmark or a history row in Novella's own frame
function linkMenu({ url, removable }) {
  if (!/^https?:/.test(url)) return;
  popup(linkItems({
    here: () => active()?.view.webContents.loadURL(url).catch(() => {}), tab: () => newTab(url, { activate: false }), private: () => newTab(url, { private: true }), copy: () => clipboard.writeText(url),
    remove: () => area('local').set({ bookmarks: (areas.local.bookmarks || []).filter(b => b.url !== url) }),
  }, { removable }));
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
    case 'import': { if (/vivaldi/i.test(a)) return importSignIns('vivaldi'); const r = importBookmarks(/edge/i.test(a) ? 'edge' : 'chrome'); return r.ok ? { ok: true, did: `imported ${r.count} bookmarks` } : r; }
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
  const at = tabs.indexOf(t), free = x => x !== t && !x.pinned; // "close others" keeps the pinned ones
  const right = tabs.slice(at + 1).filter(free), left = tabs.slice(0, at).filter(free), near = o => !!o && !!o.pinned === !!t.pinned && (o.group || null) === (t.group || null);
  const all = areas.local.bookmarks || [], shut = list => closeTabs(list.map(x => x.id));
  popup(tabItems(i, { groups: [...groups.entries()].filter(([g]) => g !== t.group).map(([, g]) => g.name), bookmarked: all.some(b => b.url === i.url), canLeft: near(tabs[at - 1]), canRight: near(tabs[at + 1]),
    left: left.length, right: right.length, others: left.length + right.length, canReopen: closed.length > 0 }, {
    newBeside: () => { newTab(START, { opener: t, private: t.private }); focusAddress(); }, newPrivate: () => { newTab(START, { private: true }); focusAddress(); },
    reload: () => wakeTab(t) || reload(wc), stop: () => stopLoading(t), duplicate: () => newTab(i.url, { opener: t }), pin: () => groupOp(i.pinned ? 'unpin' : 'pin', null, id),
    mute: () => chrome.nova.mute(id, !i.muted), group: () => groupOp(i.group ? 'ungroup' : 'group', null, id), joinGroup: g => groupOp('group', g, id), move: by => moveTab(t, by), copy: () => clipboard.writeText(i.url),
    bookmark: () => area('local').set({ bookmarks: all.some(b => b.url === i.url) ? all.filter(b => b.url !== i.url) : [...all, { url: i.url, title: i.title || i.url, t: Date.now() }] }),
    sidebar: () => { const apps = areas.local.webApps || DEFAULT_APPS; if (!apps.some(a => a.url === i.url)) area('local').set({ webApps: [...apps, { url: i.url, title: i.title }] }); },
    close: () => closeTab(id), closeOthers: () => shut([...left, ...right]), closeRight: () => shut(right), closeLeft: () => shut(left), reopen: () => chrome.nova.reopen(),
  }));
}
// the door for Novella's own pages: only senders whose address is inside browser/pages get through
ipcMain.handle('internal', async (e, m) => {
  if (!isOurs(e.sender.getURL())) throw new Error('not allowed');
  const t = tabOf(e.sender);
  if (m.op === 'apps') return e.sender.getURL().split(/[?#]/)[0] === page('apps') ? appsOp(m) : null;
  if (m.op === 'me') return isMe(e.sender) ? meOp(m) : null;
  if (m.op === 'account') return ACCOUNT_PAGES.some(n => e.sender.getURL().split(/[?#]/)[0] === page(n)) ? accountOp(m) : null;
  switch (m.op) {
    case 'get': return area(m.area === 'session' ? 'session' : 'local').get(m.keys);
    case 'set': if (m.obj && 'guardian' in m.obj) throw new Error('not allowed'); return area(m.area === 'session' ? 'session' : 'local').set(m.obj);
    case 'guardian-set': return setGuardian(m.guardian || null);
    case 'wa-link': { if (wa.proc && wa.status !== 'ready') wa.proc.kill(), (wa.proc = null); return waStart(true) ? { ok: true } : { ok: false, why: 'First type your own mobile under "Your phone" and press Enter: Nova only talks to that number.' }; }
    case 'wa-status': return { status: wa.status, qr: wa.qr, why: wa.why, self: wa.self };
    case 'wa-unlink': { if (wa.proc) wa.proc.postMessage({ type: 'unlink' }); else fs.rmSync(WA_FILE(), { force: true }); wa.status = 'off'; return true; }
    case 'wa-test': return waSend('Hello from Nova. WhatsApp works.');
    case 'phone-test': return phoneCall('me', `Hello, this is Nova. This is a test call. If you can hear me, say yes.`, true);
    case 'guardian-test': return waAskGuardian('Hello, this is Nova. This is a test message, to check I can reach you.');
    case 'open': return m.newTab ? newTab(m.url, { activate: !m.background, opener: m.background ? t : null }) && true : (t ? (t.view.webContents.loadURL(resolve(m.url)), true) : false);
    case 'say': return toBrain({ type: 'heard', text: String(m.text || '').slice(0, 500), typed: true });
    case 'tasks': return toBrain({ type: 'getTasks' });
    case 'search': return t?.view.webContents.loadURL(searchUrl(m.q));
    case 'dl-open': return openDownload(m.id);
    case 'dl-show': { const d = (areas.local.downloadList || []).find(x => x.id === m.id); return d && desktop.showItemInFolder(d.path); }
    case 'dl-folder': return desktop.openPath(features.downloadDir());
    case 'dl-pick': { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory'] }); if (!r.canceled) return features.run('download_folder', r.filePaths[0]); return null; }
    case 'dl-dir': return features.downloadDir();
    case 'vault-sites': return vault.sites();
    case 'skill': return skillOp(e.sender, m);
    case 'skills': return { skills: skills.all().map(s => ({ ...s, body: skills.body(s.name) })), ready: { avatar: areas.local.avatar === 'on', app: apps.list().length > 0 } };
    case 'vault-forget': return vault.forget(m.name);
    case 'ext-list': return session.fromPartition('persist:nova').extensions.getAllExtensions().map(e => ({ id: e.name, name: e.name, version: e.version }));
    case 'ext-remove': return extensions.remove(m.id);
    case 'import': return m.from === 'vivaldi' ? importSignIns('vivaldi') : importBookmarks(m.from);
    case 'setup-voice': return setupListen(e.sender, !!m.on);
    case 'speak': if (m.cut) hush(); return speakAs(String(m.text || '').slice(0, 300));
    case 'setup-done': { const first = !areas.local.setupDone; setupListen(e.sender, false); await area('local').set({ setupDone: true }); if (first) { shell.webContents.send('setup', false); if (!process.env.NOVA_QUIET) commandListeners.forEach(f => f('toggle-listen')); } if (t) t.view.webContents.loadURL(START); return true; }
    case 'dash': return dashOp(m.data || {});
    case 'version': return app.getVersion();
    case 'voiceid-start': return vid.cal.active ? { ok: false, error: 'Close the calibration page first.' } : enrolStart();
    case 'voiceid-cancel': return enrolCancel();
    case 'voiceid-clear': return area('local').set({ voicePrint: [], voiceIdOn: 'off', voicePrintCal: null, hearing: 'off' });
    case 'cal-info': return { steps: vid.cal.steps(), have: hearing.valid(areas.local.voicePrintCal), on: vid.live.on, at: areas.local.voicePrintCal?.at || null, lab: !!labResult(), ...vid.live.stats };
    case 'cal-start': return calStart(e.sender);
    case 'cal-rec': return vid.cal.rec(m.id);
    case 'cal-stop': return vid.cal.stop();
    case 'cal-run': return vid.cal.run();
    case 'cal-use': return vid.cal.use();
    case 'cal-try': return vid.cal.try(!!m.on);
    case 'cal-status': return vid.cal.status();
    case 'cal-forget': return area('local').set({ voicePrintCal: null, hearing: 'off' });
    case 'cal-lab': { const r = labResult(); if (!r) return { ok: false, error: 'No usable Voice Lab calibration was found.' }; await area('local').set({ voicePrintCal: { print: r.print, config: r.config, measured: r.measured, at: r.at }, hearing: 'on' }); return { ok: true }; }
    case 'voiceid-status': return { calibrated: vid.live.on, available: voiceid.available(), enrolled: !!areas.local.voicePrint?.length, on: vidOn(), ignored: vid.ignored, passed: vid.passed, log: vid.log.slice(-8), gate: vidGate(), custom: areas.local.voiceIdGate != null, ease: VID_SHORT_EASE, judgeSecs: VID_JUDGE_S };
  }
});
// Chrome and Edge keep bookmarks in a plain JSON file; passwords and history are locked or in SQLite, so only bookmarks come over
// Vivaldi's sign-ins (cookies), saved passwords and bookmarks, in one go. Opening the vault is the user's check (Windows Hello or a spoken yes).
// Its cookie file is locked while Vivaldi runs: then only passwords and bookmarks come over, and the answer says to close it and import again.
const SIGNIN_ROOTS = { vivaldi: () => path.join(process.env.LOCALAPPDATA || '', 'Vivaldi', 'User Data') };
async function importSignIns(from) {
  if (!(await vault.unlock(askUser, `bring your ${from[0].toUpperCase() + from.slice(1)} sign-ins and passwords into Novella`))) return { ok: false, error: 'the user did not unlock saved logins, so nothing was imported' };
  const name = from[0].toUpperCase() + from.slice(1);
  const run = () => importFrom({ root: SIGNIN_ROOTS[from](), ses: session.fromPartition('persist:nova'), saveLogins: list => vault.importLogins(list) });
  let r;
  try {
    r = await run();
    // the open browser holds its cookie file: with a yes, close it politely (like clicking X, never killed) and read again
    if (r.ok && r.busy && await askUser(`${name} is open, which locks its sign-ins. Should I close ${name} for a moment to bring them over?`).catch(() => false) && await closeApp(`${from}.exe`)) {
      const again = await run();
      r = { ...again, logins: r.logins + again.logins };
    }
  } catch (e) { return { ok: false, error: e.message }; }
  if (!r.ok) return r;
  const b = importBookmarks(from);
  log('import', from, JSON.stringify({ cookies: r.cookies, logins: r.logins, skipped: r.skipped, busy: r.busy, bookmarks: b.count || 0 })); // counts only
  const did = `brought over ${r.cookies} sign-in cookies, ${r.logins} saved passwords and ${b.count || 0} bookmarks from ${name}` + (r.busy ? `. ${name} is open, so its sign-ins are locked: close ${name} and import again to bring those over too` : '. Pages already open need a reload');
  return { ok: true, did, count: b.count || 0, ...r };
}
// ask a Windows app to close (taskkill without /F: the same as its close button, so it saves its session), true once it's gone
async function closeApp(exe) {
  const { execFile } = await import('node:child_process');
  const run = (cmd, args) => new Promise(ok => execFile(cmd, args, { windowsHide: true }, (_e, so) => ok(String(so || ''))));
  await run('taskkill', ['/IM', exe]);
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 500));
    if (!(await run('tasklist', ['/FI', `IMAGENAME eq ${exe}`, '/NH'])).toLowerCase().includes(exe)) return true;
  }
  return false; // it asked something ("close 12 tabs?") or refused: the answer says so via busy
}
function importBookmarks(from) {
  const file = bookmarkFiles(process.platform, process.env, app.getPath('home'), from, path.join).find(f => fs.existsSync(f));
  if (!file) return { ok: false, error: `${from[0].toUpperCase() + from.slice(1)} has no bookmarks on this computer.` };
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
  // 2 Dec 2026: Careful (Sonnet) as default drained Speko in a morning (214 of 225 calls); back to Quick, every profile once, then the user's choice sticks
  if (!areas.local.tierBack) { areas.local.tier = 'cheap'; areas.local.tierBack = true; persist(); }
  // the Notes panel used to share its key with the "read notifications" setting, which overwrote it
  if (typeof areas.local.notes === 'string' && !/^(on|off)$/.test(areas.local.notes)) { areas.local.noteText ??= areas.local.notes; delete areas.local.notes; persist(); }
  for (const ev of ['lock-screen', 'suspend']) electron.powerMonitor.on(ev, () => vault.lock()); // away from the computer: saved logins lock again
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
  setTimeout(() => waStart(), 5000); // a linked WhatsApp comes back by itself
  track({ action: 'app start', ok: true }); setInterval(() => track({ action: 'heartbeat', ok: true }), 60_000); // an open Novella is an active device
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
  shell.webContents.on('context-menu', (_e, p) => p.isEditable && pageMenu(shell.webContents, p)); // the address box, find and notes
  shell.webContents.on('console-message', e => log('line:', e.message));
  win.contentView.addChildView(shell);
  // ready once its own scripts have run: waiting for the full load meant waiting for web fonts, and no network meant no browser
  const shellUp = new Promise(ok => shell.webContents.once('dom-ready', ok));
  shell.webContents.loadFile(path.join(HERE, 'shell.html')).catch(e => log('shell:', e.message));
  await shellUp;
  pushStrip();
  shell.webContents.send('boot', { splash: !process.env.NOVA_QUIET && areas.local.vibe !== 'calm' }); // at once: the brain and the first page load behind it
  // chibi Nova's eyes follow the cursor over the page too, not only over the voice line (the shell only gets its own pointer events)
  // ponytail: 20 Hz poll while the window has focus; an input hook would need a native module
  let lastCur = '';
  setInterval(() => {
    if (!win || win.isDestroyed() || !win.isFocused() || shell.webContents.isDestroyed()) return;
    const p = screen.getCursorScreenPoint(), b = win.getContentBounds(), key = p.x + ',' + p.y;
    if (key !== lastCur) { lastCur = key; shell.webContents.send('cursor', { x: p.x - b.x, y: p.y - b.y }); }
  }, 50);
  veil = new WebContentsView({ webPreferences: { preload: path.join(HERE, 'shell-preload.cjs'), contextIsolation: true, sandbox: true } });
  veil.setVisible(false);
  veil.webContents.on('before-input-event', (e, input) => keys(e, input));
  win.contentView.addChildView(veil);
  veil.webContents.loadFile(path.join(HERE, 'loading.html')).then(() => { layout.covered = undefined; layout(); }, () => {}); // a page that began loading before this was ready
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
  drop = new WebContentsView({ webPreferences: { preload: path.join(HERE, 'shell-preload.cjs'), contextIsolation: true, sandbox: true } });
  drop.setBackgroundColor('#00000000');
  drop.setVisible(false);
  win.contentView.addChildView(drop);
  drop.webContents.loadFile(path.join(HERE, 'suggest.html')).catch(e => log('suggest:', e.message));
  win.on('resize', layout);
  win.on('focus', () => { if (!webContents.getFocusedWebContents()) focusPage(); }); // back from another window with the keyboard nowhere: to the page
    win.on('close', e => { if (mayQuit) return; e.preventDefault(); closeWindow(); });
  win.on('closed', () => app.quit());

  // Nova's brain: the extension's own service worker code, unchanged
  ({ getSettings, askUser } = await import(pathToFileURL(path.join(EXT, 'background.js')).href));
  const asked = process.argv.find(a => /^https?:\/\//.test(a));
  const restore = !asked && !process.env.NOVA_QUIET && !process.argv.includes('--demo-reset') ? (areas.local.openTabs || []).slice(0, 200) : [];
  const quiet = !!process.env.NOVA_QUIET;
  const startup = areas.local.startup || 'restore'; // where I left off (as before), Nova's start page, or a site
  if (!quiet && !asked && !areas.local.setupDone) newTab(page('welcome')); // first run: the walkthrough (skippable)
  else if (restore.length && startup === 'restore') { restore.forEach((u, k) => newTab(u, { activate: k === 0, asleep: k > 0 })); select(tabs[0].id); }
  else newTab(asked || (startup === 'site' && /^https?:/.test(areas.local.startupUrl || '') ? areas.local.startupUrl : START));
  if (!process.env.NOVA_QUIET && areas.local.setupDone) setTimeout(() => commandListeners.forEach(f => f('toggle-listen')), 600); // first run: the welcome page does the talking
  if (!areas.local.setupDone) shell.webContents.send('setup', true); // first run: only the welcome page, no browser around it until setup ends
  account.start(); // a saved sign-in comes back and syncs; signed out, nothing happens
  shell.webContents.on('did-finish-load', () => accountNow && accountTell(accountNow)); // a reloaded shell hears it again
  if (shell.webContents.isLoading()) shell.webContents.once('did-finish-load', () => accountNow && accountTell(accountNow));
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { if (persistTimer) { clearTimeout(persistTimer); saveStore(); } }); // the last change before quitting isn't lost

// test hooks (Playwright's Electron driver reaches main-process globals)
globalThis.__nova = {
  tabs: () => tabs.map(info),
  caption, // tests: what the ears would show, without a microphone
  account: () => account.status(), // tests: signed in or not (no email in logs)
  wake: () => (wake ? 'on' : wakeMissing ? 'missing' : 'not started'),
  views: () => ({ ticker: ticker?.getVisible() ? ticker.getBounds() : null, side: side?.getVisible() ? side.getBounds() : null, page: active()?.view.getBounds() }),
  async shot(dir) {
    fs.writeFileSync(path.join(dir, 'line.png'), (await shell.webContents.capturePage()).toPNG());
    fs.writeFileSync(path.join(dir, 'page.png'), (await active().view.webContents.capturePage()).toPNG());
    if (side?.getVisible?.() !== false && side.getBounds().width) fs.writeFileSync(path.join(dir, 'side.png'), (await side.webContents.capturePage()).toPNG());
  },
  heard: text => toBrain({ type: 'heard', text }),
  voiceId: () => ({ on: vidOn(), state: vid.state, log: vid.log, ignored: vid.ignored, passed: vid.passed }),
  hearing: () => ({ on: vid.live.on, ...vid.live.stats }),
  enrolFrom: wavs => { const prints = wavs.map(f => { const b = fs.readFileSync(f); return voiceid.embed(new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length))); }); return area('local').set({ voicePrint: Array.from(voiceid.average(prints)), voiceIdOn: 'on' }); },
  shotTab: async (dir, name) => fs.writeFileSync(path.join(dir, name), (await active().view.webContents.capturePage()).toPNG()),
  exec: js => active().view.webContents.executeJavaScript(js),
  execTab: (id, js) => tabs.find(t => t.id === id).view.webContents.executeJavaScript(js),
  activeId: () => activeId,
  cover: () => ({ name: active()?.cover?.name || null, shown: !!veil?.getVisible() }), key: runKey,
  shotOf: async (id, file) => fs.writeFileSync(file, (await tabs.find(t => t.id === id).view.webContents.capturePage(undefined, { stayHidden: true })).toPNG()),
  userData: () => app.getPath('userData'),
  importSignIns: (root, profile) => importFrom({ root, profile, ses: session.fromPartition('persist:nova'), saveLogins: l => vault.importLogins(l) }), // tests: another profile's sign-ins, counts back
  sleepNow: () => { for (const t of tabs) if (t.id !== activeId) t.seen = 1; sleepTabs(); },
};

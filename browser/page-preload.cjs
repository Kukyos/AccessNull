// Every web page in AccessNull gets Nova's eyes and hands: the extension's content.js, unchanged,
// running in this isolated world with a tiny `chrome` that talks to the main process.
const { ipcRenderer } = require('electron');
const path = require('node:path');

globalThis.__NOVA__ = true; // content.js leaves the pill and the microphone to the browser itself
const onMessage = [], onStorage = [];
globalThis.chrome = {
  runtime: {
    sendMessage: msg => ipcRenderer.invoke('to-brain', msg),
    onMessage: { addListener: f => onMessage.push(f) },
  },
  storage: {
    local: { get: keys => ipcRenderer.invoke('storage-get', 'local', keys) },
    onChanged: { addListener: f => onStorage.push(f) },
  },
};
ipcRenderer.on('to-page', (_e, { rid, msg }) => {
  let done = false;
  const reply = v => { if (!done) { done = true; ipcRenderer.send('page-reply', { rid, reply: v === undefined ? null : JSON.parse(JSON.stringify(v)) }); } };
  for (const f of onMessage) f(msg, {}, reply);
});
ipcRenderer.on('storage-changed', (_e, changes, area) => {
  for (const f of onStorage) f(changes, area);
  // a saved look for this site changed: apply it straight away
  const v = changes.views?.newValue?.[location.hostname];
  if (v) window.__accessnull?.applyView(v);
});

// two things Electron gets wrong, put right before the page's own scripts run (and after Electron's: it sets them too):
// prompt() doesn't exist (the page stops and waits for the answer, as in any browser), and window.close() closes the whole
// browser (here it closes this tab, if a page opened it)
process.once('document-start', () => { try {
  require('electron').contextBridge.executeInMainWorld({
    func: (ask, close, drm) => { window.close = () => close(); window.prompt = (m = '', d = '') => ask(String(m ?? ''), String(d ?? ''));
      const N = globalThis.Navigator?.prototype, rq = N?.requestMediaKeySystemAccess; // films with copy protection (Widevine), which Electron leaves out
      if (rq && /(^|\.)(netflix|spotify|primevideo|hotstar|jiohotstar|disneyplus|hulu|max|sonyliv|zee5|crunchyroll)\.com$/.test(location.hostname)) N.requestMediaKeySystemAccess = function (k, c) { const p = rq.call(this, k, c); if (/widevine/.test(k)) p.catch(() => drm()); return p; };
    },
    args: [(m, d) => ipcRenderer.sendSync('page-prompt', m, d), () => ipcRenderer.send('page-close'), () => ipcRenderer.send('drm')],
  });
} catch {} });
// a site's notifications ("New message from Ravi") also reach Nova, who reads them out.
// The page's own Notification is wrapped in its world; the text comes back here by postMessage.
require('electron').webFrame.executeJavaScript(`(() => {
  const tell = (title, o) => window.postMessage({ __novaNote: { title: String(title), body: String(o?.body || '') } }, location.origin);
  if (window.Notification) {
    const N = window.Notification;
    window.Notification = class extends N { constructor(title, o) { super(title, o); if (N.permission === 'granted') tell(title, o); } };
  }
  const show = window.ServiceWorkerRegistration?.prototype.showNotification;
  if (show) ServiceWorkerRegistration.prototype.showNotification = function (title, o) { tell(title, o); return show.call(this, title, o); };
})()`).catch(() => {});
window.addEventListener('message', e => { if (e.source === window && e.data?.__novaNote) ipcRenderer.send('site-note', e.data.__novaNote); });

// a login the user typed and submitted themselves: main may offer to save it. The values go straight to main (vault.js),
// never into Nova's storage or the planner. Only real key presses and clicks count (isTrusted), not scripts.
const loginSeen = e => {
  if (!e.isTrusted) return;
  const root = e.target.form || e.target.closest?.('form') || document;
  const pw = [...root.querySelectorAll('input[type=password]')].find(x => x.value);
  if (!pw) return;
  const user = [...root.querySelectorAll('input[autocomplete=username], input[type=email], input[type=text], input:not([type])')]
    .find(x => x.value && (x.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING));
  ipcRenderer.send('login-seen', { username: user?.value || '', password: pw.value });
};
addEventListener('submit', loginSeen, true);
addEventListener('keydown', e => e.key === 'Enter' && e.target?.type === 'password' && loginSeen(e), true);
addEventListener('click', e => e.target?.closest?.('button,input[type=submit]') && loginSeen(e), true);

// the loading screen goes when this page first draws words or a picture
if (/^https?:/.test(location.href)) try {
  new PerformanceObserver((list, o) => { if (list.getEntries().some(x => x.name === 'first-contentful-paint')) { o.disconnect(); ipcRenderer.send('painted'); } }).observe({ type: 'paint', buffered: true });
} catch {}
// the mouse's Back and Forward buttons
addEventListener('mouseup', e => { if (e.isTrusted && (e.button === 3 || e.button === 4)) setTimeout(() => e.defaultPrevented || ipcRenderer.send('page-mouse', e.button === 3 ? -1 : 1), 0); }, true);
// shortcuts a page may use for itself (Ctrl+S, Ctrl+P, Ctrl+U, Ctrl+G, F3): the browser gets the ones it left alone
addEventListener('keydown', e => {
  if (!e.isTrusted || e.isComposing || !/^([spugkeo]|f3)$/i.test(e.key) && !/^Key[SPUGKEO]$/.test(e.code) || !(e.ctrlKey || e.metaKey || /^f3$/i.test(e.key))) return;
  const k = { key: e.key, code: e.code, control: e.ctrlKey, alt: e.altKey, shift: e.shiftKey, meta: e.metaKey, repeat: e.repeat };
  setTimeout(() => e.defaultPrevented || ipcRenderer.send('page-key', k), 0); // after the page's own listeners
}, true);
// Hold Space to talk (talkMode hold, the default): pressed outside a text box, Space is the push-to-talk key, not the page's.
// main says whether it took the press (hold mode, mic on, not Nova's own key press); otherwise the page gets it as usual.
const typesHere = e => { const el = e.composedPath?.()[0] || e.target; return !!el && (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el.tagName === 'INPUT' && !/^(button|checkbox|radio|range|submit|reset|image|file|color)$/i.test(el.type || ''))); };
let pttHeld = false;
addEventListener('keydown', e => {
  if (e.code !== 'Space' || !e.isTrusted || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.isComposing) return;
  if (!pttHeld && (e.repeat || typesHere(e) || !ipcRenderer.sendSync('ptt', 'down'))) return;
  pttHeld = true; e.preventDefault(); e.stopImmediatePropagation();
}, true);
addEventListener('keyup', e => { if (e.code !== 'Space' || !pttHeld) return; pttHeld = false; e.preventDefault(); e.stopImmediatePropagation(); ipcRenderer.send('ptt-up'); }, true);
addEventListener('blur', () => { if (pttHeld) { pttHeld = false; ipcRenderer.send('ptt-up'); } });
// chibi Nova on the page (guide.js): built the first time content.js sends her somewhere, never on pages she doesn't visit.
// She comes only with her avatar on, in a tab someone is looking at (not a background errand's hidden tab).
// ("visible" can't tell: tabs run with backgroundThrottling off, so a background errand's hidden tab also says visible)
globalThis.__novaAvatar = false;
let guide = null, front = false, broken = false;
const DEAD = { ready: () => false, here: false };
const guideReady = () => !broken && front && globalThis.__novaAvatar === true && !!document.documentElement;
function makeGuide() {
  if (guide) return guide;
  if (broken) return DEAD;
  try {
  require(path.join(__dirname, 'chibi.js')); require(path.join(__dirname, 'guide.js'));   // set window.Chibi and window.NovaGuide in this world (both are plain scripts)
  guide = window.NovaGuide({
    Chibi: window.Chibi, css: require('node:fs').readFileSync(path.join(__dirname, 'chibi.css'), 'utf8'),
    bridge: { enter: () => ipcRenderer.invoke('guide', { op: 'enter' }), leave: () => ipcRenderer.send('guide-left') },
  });
  ipcRenderer.invoke('storage-get', 'local', ['look']).then(s => guide.setLook(s?.look));   // her look, whatever the user dressed her in
  return guide;
  } catch (e) { broken = true; console.warn('Nova on the page is off here:', e.message); return DEAD; }   // a site she can't live on: everything works as before, without her
}
globalThis.__novaGuide = new Proxy({}, { get: (_, k) => k === 'ready' ? guideReady : makeGuide()[k] });
ipcRenderer.invoke('storage-get', 'local', ['avatar']).then(s => { globalThis.__novaAvatar = s?.avatar === 'on'; });
ipcRenderer.on('storage-changed', (_e, c) => {
  if (c.avatar) { globalThis.__novaAvatar = c.avatar.newValue === 'on'; if (!globalThis.__novaAvatar) guide?.gone(); }
  if (c.look) guide?.setLook(c.look.newValue);
});
// main: her voice states (speaking, asking…), "go home now" (tab switched), and "hide for a screenshot"
ipcRenderer.on('guide', (_e, m) => { if (m.front != null) { front = m.front; if (!front) guide?.gone(); } if (!guide) return; if (m.state) guide.state(m.state); if (m.gone) guide.gone(); if (m.hide != null) guide.hide(m.hide); });

const load = () => require(path.join(__dirname, '..', 'extension', 'content.js'));
if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', load, { once: true });
else load();

// Novella's own pages (nova://start, settings, history…) get their door to main; websites never see it.
// main checks the sender's address again on every call.
const PAGES = require('node:url').pathToFileURL(path.join(__dirname, 'pages')).href + '/';
if (location.href.startsWith(PAGES)) {
  const changes = [];
  ipcRenderer.on('storage-changed', (_e, c, area) => changes.forEach(f => f(c, area)));
  require('electron').contextBridge.exposeInMainWorld('novella', {
    call: (op, data = {}) => ipcRenderer.invoke('internal', { op, ...data }),
    onChange: f => changes.push(f),
  });
}

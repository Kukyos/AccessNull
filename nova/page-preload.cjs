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

const load = () => require(path.join(__dirname, '..', 'extension', 'content.js'));
if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', load, { once: true });
else load();

// Novella's own pages (nova://start, settings, history…) get their door to main; websites never see it.
// main checks the sender's address again on every call.
const PAGES = require('node:url').pathToFileURL(path.join(__dirname, 'pages')).href + '/';
if (location.href.startsWith(PAGES)) {
  const changes = [];
  ipcRenderer.on('storage-changed', (_e, c, area) => area === 'local' && changes.forEach(f => f(c)));
  require('electron').contextBridge.exposeInMainWorld('novella', {
    call: (op, data = {}) => ipcRenderer.invoke('internal', { op, ...data }),
    onChange: f => changes.push(f),
  });
}

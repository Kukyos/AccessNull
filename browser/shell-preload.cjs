// The voice line's only door to the main process.
const { contextBridge, ipcRenderer } = require('electron');
const CHANNELS = ['setup', 'tabs', 'brain', 'caption', 'play', 'hush', 'mic', 'view', 'open-sheet', 'focus-address', 'storage-changed', 'ticker', 'cursor', 'find', 'boot', 'open-panel', 'veil', 'suggest', 'ask-nova', 'prompt', 'chibi', 'ptt', 'strip'];
contextBridge.exposeInMainWorld('nova', {
  send: (type, data = {}) => ipcRenderer.send('shell', { type, ...data }),
  pcm: buf => ipcRenderer.send('pcm', buf),
  frame: buf => ipcRenderer.send('frame', buf), // every frame, talking or not: calibrated hearing decides for itself
  utteranceEnd: () => ipcRenderer.send('utterance-end'),
  ptt: down => (down ? ipcRenderer.sendSync('ptt', 'down') : ipcRenderer.send('ptt-up')),
  played: id => ipcRenderer.send('played', id),
  wantView: () => ipcRenderer.send('want-view'),
  getTasks: () => ipcRenderer.invoke('to-brain', { type: 'getTasks' }),
  switchTo: tab => ipcRenderer.invoke('to-brain', { type: 'switchTo', tab }),
  clearTasks: () => ipcRenderer.invoke('to-brain', { type: 'clearTasks' }),
  get: (area, keys) => ipcRenderer.invoke('storage-get', area, keys),
  set: (area, obj) => ipcRenderer.invoke('storage-set', area, obj),
  on: (ch, f) => CHANNELS.includes(ch) && ipcRenderer.on(ch, (_e, ...a) => f(...a)),
});
// Hold Space to talk in the ticker and the task pills too (shell.js has its own): her yes/no question puts the keyboard in the ticker,
// so the answer has to be sayable there. Space never presses its Yes: Enter does.
if (!/shell\.html$/.test(location.pathname)) {
  const typesHere = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || !!e.target?.isContentEditable;
  let held = false;
  addEventListener('keydown', e => {
    if (e.code !== 'Space' || !e.isTrusted || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || e.isComposing) return;
    if (!held && (e.repeat || typesHere(e) || !ipcRenderer.sendSync('ptt', 'down'))) return;
    held = true; e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  const up = () => { if (held) { held = false; ipcRenderer.send('ptt-up'); } };
  addEventListener('keyup', e => { if (e.code === 'Space' && held) { e.preventDefault(); e.stopImmediatePropagation(); up(); } }, true);
  addEventListener('blur', up);
}

// Nova's dashboard page: settings, memory, saved looks, sign-ins and spending, through the main process.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('nova', {
  get: (area, keys) => ipcRenderer.invoke('storage-get', area, keys),
  set: (area, obj) => ipcRenderer.invoke('storage-set', area, obj),
  dash: (op, data = {}) => ipcRenderer.invoke('dash', { op, ...data }),
  onChange: f => ipcRenderer.on('storage-changed', (_e, c, area) => f(c, area)),
});

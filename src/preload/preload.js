// Preload script: the only bridge between the renderer and the main process.
// Exposes a small, explicit API. No raw ipcRenderer or Node APIs are exposed.
const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('codex', {
  getAppInfo: () => invoke('app:getInfo'),
  openExternal: (url) => invoke('app:openExternal', url),

  getSettings: () => invoke('settings:get'),
  setTheme: (theme) => invoke('settings:setTheme', theme),

  openFiles: () => invoke('dialog:openFiles'),
  openFolder: () => invoke('dialog:openFolder'),
  saveAs: (suggestedName) => invoke('dialog:saveAs', suggestedName),
  readFile: (p) => invoke('fs:readFile', p),
  writeFile: (p, content) => invoke('fs:writeFile', p, content),
  listDir: (p) => invoke('fs:listDir', p),

  detectLanguages: () => invoke('lang:detect'),
  pickExecutable: (id) => invoke('lang:pickExecutable', id),
  setLanguagePath: (id, p) => invoke('lang:setPath', id, p),

  run: (req) => invoke('run:start', req),
  stop: () => invoke('run:stop'),
  sendInput: (text) => invoke('run:input', text),
  onRunEvent: (callback) => {
    const handler = (_event, ev) => callback(ev);
    ipcRenderer.on('run:event', handler);
    return () => ipcRenderer.removeListener('run:event', handler);
  },
});

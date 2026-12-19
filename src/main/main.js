// AL-SHAMAL CODEX - Main process.
// Owns all system access. The renderer reaches it only through the preload API below.
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fsp = require('fs/promises');
const guard = require('./guard');
const store = require('./store');
const runtimes = require('./runtimes');

const APP_NAME = 'AL-SHAMAL CODEX';
const APP_VERSION = '1.0.0';
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_DIR_ENTRIES = 500;
const CODE_EXTS = ['py', 'cpp', 'cc', 'cxx', 'h', 'hpp', 'html', 'htm'];

let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 600,
    title: APP_NAME,
    backgroundColor: '#171717',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  mainWindow.webContents.on('will-navigate', (event) => event.preventDefault());
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.on('closed', () => { mainWindow = null; });

  mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
}

function emitRunEvent(type, data) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('run:event', { type, data });
  }
}

async function readEntry(p) {
  const real = guard.assertAllowed(p);
  const stat = await fsp.stat(real);
  if (!stat.isFile()) throw new Error('هذا ليس ملفاً');
  if (stat.size > MAX_FILE_BYTES) throw new Error('الملف أكبر من 5 ميجابايت');
  const content = await fsp.readFile(real, 'utf8');
  return { path: real, name: path.basename(real), content };
}

async function listDir(dir) {
  const real = guard.assertAllowed(dir);
  const items = await fsp.readdir(real, { withFileTypes: true });
  return items
    .filter((d) => !d.name.startsWith('.') && d.name !== 'node_modules')
    .slice(0, MAX_DIR_ENTRIES)
    .map((d) => ({ name: d.name, path: path.join(real, d.name), isDir: d.isDirectory() }))
    .sort((a, b) => (b.isDir - a.isDir) || a.name.localeCompare(b.name));
}

const fileFilters = [{ name: 'Code files', extensions: CODE_EXTS }];

function registerIpc() {
  ipcMain.handle('app:getInfo', () => ({
    name: APP_NAME,
    version: APP_VERSION,
    platform: process.platform,
  }));

  ipcMain.handle('app:openExternal', (_e, url) => {
    if (typeof url !== 'string' || !/^https:\/\//i.test(url)) {
      throw new Error('Only https links can be opened.');
    }
    return shell.openExternal(url);
  });

  ipcMain.handle('settings:get', () => store.getAll());
  ipcMain.handle('settings:setTheme', (_e, theme) => store.setTheme(theme));

  ipcMain.handle('dialog:openFiles', async () => {
    const r = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile', 'multiSelections'],
      filters: fileFilters,
    });
    if (r.canceled) return [];
    r.filePaths.forEach(guard.allow);
    return Promise.all(r.filePaths.map(readEntry));
  });

  ipcMain.handle('dialog:openFolder', async () => {
    const r = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory'] });
    if (r.canceled || r.filePaths.length === 0) return null;
    const root = r.filePaths[0];
    guard.allow(root);
    return { root, entries: await listDir(root) };
  });

  ipcMain.handle('dialog:saveAs', async (_e, suggestedName) => {
    const r = await dialog.showSaveDialog(mainWindow, {
      defaultPath: typeof suggestedName === 'string' ? suggestedName : 'untitled',
      filters: fileFilters,
    });
    if (r.canceled || !r.filePath) return null;
    guard.allow(r.filePath);
    return r.filePath;
  });

  ipcMain.handle('fs:readFile', (_e, p) => readEntry(p));

  ipcMain.handle('fs:writeFile', async (_e, p, content) => {
    const real = guard.assertAllowed(p);
    if (typeof content !== 'string') throw new Error('المحتوى غير صالح');
    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES) throw new Error('الملف أكبر من 5 ميجابايت');
    await fsp.writeFile(real, content, 'utf8');
    return true;
  });

  ipcMain.handle('fs:listDir', (_e, p) => listDir(p));

  ipcMain.handle('lang:detect', () => runtimes.detectAll());

  ipcMain.handle('lang:pickExecutable', async (_e, id) => {
    if (id !== 'python' && id !== 'cpp') throw new Error('لغة غير معروفة');
    const r = await dialog.showOpenDialog(mainWindow, {
      properties: ['openFile'],
      filters: [{ name: 'Executable', extensions: process.platform === 'win32' ? ['exe'] : ['*'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });

  ipcMain.handle('lang:setPath', (_e, id, p) => store.setLanguagePath(id, p));

  ipcMain.handle('run:start', (_e, req) => {
    if (!req || typeof req !== 'object') throw new Error('طلب غير صالح');
    return runtimes.run(req, emitRunEvent);
  });
  ipcMain.handle('run:stop', () => runtimes.stop());
  ipcMain.handle('run:input', (_e, text) => runtimes.sendInput(text));
}

app.whenReady().then(() => {
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  runtimes.stop();
  if (process.platform !== 'darwin') app.quit();
});

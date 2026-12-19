// Local settings store: %APPDATA%/AL-SHAMAL CODEX/settings.json. Nothing is sent anywhere.
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const LANG_IDS = ['python', 'cpp'];
const DEFAULTS = {
  theme: 'dark',
  languagePaths: { python: '', cpp: '' },
};

let cache = null;

function settingsFile() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function load() {
  if (cache) return cache;
  cache = JSON.parse(JSON.stringify(DEFAULTS));
  try {
    const raw = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    if (raw.theme === 'light' || raw.theme === 'dark') cache.theme = raw.theme;
    if (raw.languagePaths && typeof raw.languagePaths === 'object') {
      for (const id of LANG_IDS) {
        if (typeof raw.languagePaths[id] === 'string') cache.languagePaths[id] = raw.languagePaths[id];
      }
    }
  } catch {
    // No settings yet, or unreadable file: keep defaults.
  }
  return cache;
}

function persist() {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
  fs.writeFileSync(settingsFile(), JSON.stringify(load(), null, 2), 'utf8');
}

module.exports = {
  getAll() {
    return JSON.parse(JSON.stringify(load()));
  },
  setTheme(theme) {
    if (theme !== 'dark' && theme !== 'light') throw new Error('سمة غير صالحة');
    load().theme = theme;
    persist();
  },
  setLanguagePath(id, p) {
    if (!LANG_IDS.includes(id)) throw new Error('لغة غير معروفة');
    if (p) {
      if (typeof p !== 'string' || !path.isAbsolute(p)) throw new Error('المسار يجب أن يكون كاملاً');
      if (!fs.existsSync(p)) throw new Error('الملف غير موجود');
    }
    load().languagePaths[id] = p || '';
    persist();
  },
};

// Renderer: editor (Monaco), tabs, file/folder access, run/build, languages, theme.
// All system access goes through window.codex (preload bridge).
/* global require */
const api = window.codex;
const $ = (id) => document.getElementById(id);

const EXT_TO_LANG = { '.py': 'python', '.cpp': 'cpp', '.cc': 'cpp', '.cxx': 'cpp', '.h': 'cpp', '.hpp': 'cpp', '.html': 'html', '.htm': 'html' };
const LANG_TO_EXT = { python: '.py', cpp: '.cpp', html: '.html' };
const RUNNABLE = new Set(['python', 'cpp', 'html']);

let monaco = null;
let editor = null;
const tabs = [];
let activeTab = null;
let nextTabId = 1;
let untitledCount = 1;
let running = false;

function baseName(p) { return p.split(/[\\/]/).pop(); }
function extOf(p) { const i = p.lastIndexOf('.'); return i >= 0 ? p.slice(i).toLowerCase() : ''; }
function setStatus(text) { $('status').textContent = text; }

// ---------- Output ----------
function out(text, cls) {
  const span = document.createElement('span');
  span.className = cls || 'out';
  span.textContent = text;
  const pre = $('output');
  pre.appendChild(span);
  pre.scrollTop = pre.scrollHeight;
}

function setRunning(value) {
  running = value;
  $('btn-run').disabled = value;
  $('btn-build').disabled = value;
  $('btn-stop').disabled = !value;
}

api.onRunEvent((ev) => {
  switch (ev.type) {
    case 'stdout': out(ev.data, 'out'); break;
    case 'stderr': out(ev.data, 'err'); break;
    case 'stage': out(`--- ${ev.data} ---\n`, 'info'); break;
    case 'built':
      out(ev.data.code === 0 ? 'اكتمل البناء بنجاح\n' : `فشل البناء (كود ${ev.data.code})\n`, ev.data.code === 0 ? 'info' : 'err');
      break;
    case 'error': out(`خطأ: ${ev.data}\n`, 'err'); break;
    case 'exit':
      out(`\n[انتهى] الكود ${ev.data.code} - ${ev.data.ms} ms\n`, 'info');
      setRunning(false);
      break;
    default: break;
  }
});

// ---------- Tabs ----------
function renderTabs() {
  const bar = $('tabs');
  bar.textContent = '';
  for (const tab of tabs) {
    const el = document.createElement('div');
    el.className = 'tab' + (tab === activeTab ? ' active' : '');
    const label = document.createElement('span');
    label.textContent = (tab.dirty ? '● ' : '') + tab.name;
    const close = document.createElement('button');
    close.className = 'tab-close';
    close.type = 'button';
    close.textContent = '×';
    close.title = 'إغلاق';
    el.append(label, close);
    el.addEventListener('click', () => activate(tab));
    close.addEventListener('click', (e) => { e.stopPropagation(); closeTab(tab); });
    bar.appendChild(el);
  }
}

function syncToolbar() {
  if (!activeTab) return;
  $('lang-pick').value = activeTab.lang;
  $('lang-pick').disabled = !!activeTab.path; // saved files take their language from the extension
}

function activate(tab) {
  activeTab = tab;
  editor.setModel(tab.model);
  syncToolbar();
  renderTabs();
  setStatus(tab.path || 'ملف جديد (غير محفوظ)');
  editor.focus();
}

function createTab(name, filePath, lang, content) {
  const model = monaco.editor.createModel(content, lang);
  const tab = { id: nextTabId++, name, path: filePath, lang, model, dirty: false };
  model.onDidChangeContent(() => {
    if (!tab.dirty) { tab.dirty = true; renderTabs(); }
  });
  tabs.push(tab);
  activate(tab);
}

function openEntry(file) {
  const existing = tabs.find((t) => t.path === file.path);
  if (existing) { activate(existing); return; }
  createTab(file.name, file.path, EXT_TO_LANG[extOf(file.path)] || 'plaintext', file.content);
}

async function openFiles() {
  try {
    const files = await api.openFiles();
    files.forEach(openEntry);
  } catch (e) {
    setStatus('خطأ: ' + e.message);
  }
}

function newFile() {
  const lang = $('lang-pick').value || 'python';
  const name = `untitled-${untitledCount++}${LANG_TO_EXT[lang]}`;
  createTab(name, null, lang, '');
}

async function closeTab(tab) {
  if (tab.dirty && !window.confirm('توجد تغييرات غير محفوظة. هل تريد إغلاق الملف؟')) return;
  const idx = tabs.indexOf(tab);
  tab.model.dispose();
  tabs.splice(idx, 1);
  if (activeTab === tab) {
    const next = tabs[idx] || tabs[idx - 1];
    if (next) activate(next);
    else {
      activeTab = null;
      editor.setModel(null);
      renderTabs();
      setStatus('لا يوجد ملف مفتوح');
    }
  } else {
    renderTabs();
  }
}

async function saveTab(tab) {
  if (!tab) { setStatus('لا يوجد ملف مفتوح'); return false; }
  try {
    if (!tab.path) {
      const suggested = tab.name.replace(/\.[^.]*$/, '') + LANG_TO_EXT[tab.lang];
      const chosen = await api.saveAs(suggested);
      if (!chosen) return false;
      tab.path = chosen;
      tab.name = baseName(chosen);
      tab.lang = EXT_TO_LANG[extOf(chosen)] || tab.lang;
      monaco.editor.setModelLanguage(tab.model, tab.lang);
      syncToolbar();
    }
    await api.writeFile(tab.path, tab.model.getValue());
    tab.dirty = false;
    renderTabs();
    setStatus('تم الحفظ: ' + tab.path);
    return true;
  } catch (e) {
    setStatus('خطأ في الحفظ: ' + e.message);
    return false;
  }
}

// ---------- Run / Build ----------
async function runActive(action) {
  const tab = activeTab;
  if (!tab) { setStatus('لا يوجد ملف مفتوح'); return; }
  if (running) { setStatus('يوجد برنامج يعمل بالفعل'); return; }
  if (!(await saveTab(tab))) return;

  const langId = EXT_TO_LANG[extOf(tab.path)];
  if (!langId || !RUNNABLE.has(langId)) {
    setStatus('لغة هذا الملف غير مدعومة. المدعوم: Python و C++ و HTML');
    return;
  }
  if (langId === 'html' && action === 'build') {
    setStatus('HTML لا يحتاج إلى بناء');
    return;
  }

  $('output').textContent = '';
  setRunning(true);
  try {
    const res = await api.run({ langId, filePath: tab.path, action });
    if (res.mode === 'browser') {
      out('تم فتح الملف في المتصفح الافتراضي\n', 'info');
      setRunning(false);
    }
  } catch (e) {
    out(`خطأ: ${e.message}\n`, 'err');
    setRunning(false);
  }
}

// ---------- Explorer ----------
async function openFolder() {
  try {
    const result = await api.openFolder();
    if (!result) return;
    $('explorer').dataset.root = result.root;
    renderTree($('explorer'), result.entries, 0);
  } catch (e) {
    setStatus('خطأ: ' + e.message);
  }
}

function renderTree(container, entries, depth) {
  container.textContent = '';
  for (const entry of entries) {
    const row = document.createElement('div');
    row.className = 'tree-row';
    row.style.paddingRight = (depth * 12 + 8) + 'px';
    row.textContent = (entry.isDir ? '📁 ' : '📄 ') + entry.name;
    row.title = entry.path;
    if (entry.isDir) {
      const sub = document.createElement('div');
      sub.hidden = true;
      row.addEventListener('click', async () => {
        if (!sub.dataset.loaded) {
          const children = await api.listDir(entry.path);
          renderTree(sub, children, depth + 1);
          sub.dataset.loaded = '1';
        }
        sub.hidden = !sub.hidden;
      });
      container.append(row, sub);
    } else {
      row.addEventListener('click', async () => {
        try {
          const file = await api.readFile(entry.path);
          openEntry(file);
        } catch (e) {
          setStatus('خطأ: ' + e.message);
        }
      });
      container.appendChild(row);
    }
  }
}

// ---------- Languages page ----------
function cell(text, cls) {
  const td = document.createElement('td');
  if (cls) td.className = cls;
  td.textContent = text;
  return td;
}

async function refreshLanguages() {
  const body = $('lang-body');
  body.textContent = '';
  $('lang-msg').textContent = 'جاري الفحص...';
  let list;
  try {
    list = await api.detectLanguages();
  } catch (e) {
    $('lang-msg').textContent = 'خطأ في الفحص: ' + e.message;
    return;
  }
  for (const lang of list) {
    const tr = document.createElement('tr');
    tr.append(cell(lang.name));
    tr.append(cell(lang.found ? 'متاح' : 'غير موجود'));
    tr.append(cell(lang.version || '-'));
    tr.append(cell(lang.manualPath || lang.command || '-', 'path'));

    const actions = document.createElement('td');
    if (lang.id === 'html') {
      actions.textContent = 'لا يحتاج إعداداً';
    } else {
      const pick = document.createElement('button');
      pick.className = 'btn small';
      pick.type = 'button';
      pick.textContent = 'تحديد المسار';
      pick.addEventListener('click', async () => {
        const chosen = await api.pickExecutable(lang.id);
        if (!chosen) return;
        try {
          await api.setLanguagePath(lang.id, chosen);
          $('lang-msg').textContent = `تم حفظ المسار لـ ${lang.name}`;
        } catch (e) {
          $('lang-msg').textContent = 'خطأ: ' + e.message;
        }
        refreshLanguages();
      });
      actions.appendChild(pick);
      if (lang.manualPath) {
        const clear = document.createElement('button');
        clear.className = 'btn small';
        clear.type = 'button';
        clear.textContent = 'العودة للاكتشاف التلقائي';
        clear.addEventListener('click', async () => {
          await api.setLanguagePath(lang.id, '');
          refreshLanguages();
        });
        actions.appendChild(clear);
      }
    }
    tr.append(actions);
    body.appendChild(tr);
  }
  $('lang-msg').textContent = '';
}

// ---------- Navigation and theme ----------
function showPage(name) {
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.id === `page-${name}`));
  document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.page === name));
  if (name === 'languages') refreshLanguages();
  if (name === 'editor' && editor) editor.layout();
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  if (monaco) monaco.editor.setTheme(theme === 'light' ? 'vs' : 'vs-dark');
}

// ---------- Wiring ----------
function wireUi() {
  document.querySelectorAll('.nav-item').forEach((item) => {
    item.addEventListener('click', () => showPage(item.dataset.page));
  });

  $('btn-new').addEventListener('click', newFile);
  $('btn-open').addEventListener('click', openFiles);
  $('btn-folder').addEventListener('click', openFolder);
  $('btn-save').addEventListener('click', () => saveTab(activeTab));
  $('btn-run').addEventListener('click', () => runActive('run'));
  $('btn-build').addEventListener('click', () => runActive('build'));
  $('btn-stop').addEventListener('click', () => api.stop());
  $('btn-clear').addEventListener('click', () => { $('output').textContent = ''; });
  $('btn-refresh-langs').addEventListener('click', refreshLanguages);

  $('stdin-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!running) return;
    const value = $('stdin').value;
    api.sendInput(value + '\n');
    out(value + '\n', 'echo');
    $('stdin').value = '';
  });

  $('lang-pick').addEventListener('change', (e) => {
    if (activeTab && !activeTab.path) {
      activeTab.lang = e.target.value;
      monaco.editor.setModelLanguage(activeTab.model, activeTab.lang);
      renderTabs();
    }
  });

  $('theme-toggle').addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    applyTheme(next);
    api.setTheme(next).catch(() => {});
  });

  // Capture phase so shortcuts work even while the editor has focus.
  document.addEventListener('keydown', (e) => {
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (e.key === 'F5') {
      e.preventDefault();
      if (e.shiftKey) api.stop();
      else runActive('run');
    } else if (ctrl && key === 's') {
      e.preventDefault();
      saveTab(activeTab);
    } else if (ctrl && key === 'n') {
      e.preventDefault();
      newFile();
    } else if (ctrl && key === 'o') {
      e.preventDefault();
      openFiles();
    }
  }, true);

  window.addEventListener('beforeunload', (e) => {
    if (tabs.some((t) => t.dirty)) e.returnValue = '';
  });
}

window.require.config({ paths: { vs: '../../node_modules/monaco-editor/min/vs' } });
window.require(['vs/editor/editor.main'], async () => {
  monaco = window.monaco;
  const settings = await api.getSettings();
  editor = monaco.editor.create($('editor-host'), {
    model: null,
    theme: settings.theme === 'light' ? 'vs' : 'vs-dark',
    automaticLayout: true,
    minimap: { enabled: false },
    fontSize: 14,
    fontFamily: 'Consolas, "Courier New", monospace',
    scrollBeyondLastLine: false,
  });
  applyTheme(settings.theme);
  wireUi();
  newFile();
});

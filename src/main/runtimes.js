// Language runtimes: detection of compilers/interpreters and running programs.
// Supported languages are intentionally limited to HTML, Python and C++.
const { spawn, execFile } = require('child_process');
const { StringDecoder } = require('string_decoder');
const fs = require('fs');
const path = require('path');
const { app, shell } = require('electron');
const guard = require('./guard');
const store = require('./store');

const IS_WIN = process.platform === 'win32';
const EXE_EXT = IS_WIN ? '.exe' : '';

const LANGUAGES = {
  html: { id: 'html', name: 'HTML', exts: ['.html', '.htm'] },
  python: {
    id: 'python',
    name: 'Python',
    exts: ['.py'],
    // Windows usually has the "py" launcher; try it first.
    candidates: IS_WIN ? [['py', '-3'], ['python'], ['python3']] : [['python3'], ['python']],
  },
  cpp: {
    id: 'cpp',
    name: 'C++',
    exts: ['.cpp', '.cc', '.cxx'],
    candidates: [['g++'], ['clang++']],
  },
};

// Currently running child process (only one at a time).
let current = null;

function probe(command) {
  return new Promise((resolve) => {
    const [cmd, ...pre] = command;
    execFile(cmd, [...pre, '--version'], { timeout: 8000, windowsHide: true }, (err, stdout, stderr) => {
      if (err) return resolve(null);
      const line = `${stdout}${stderr}`.split(/\r?\n/).find((l) => l.trim()) || '';
      resolve({ command, version: line.trim() });
    });
  });
}

async function resolveTool(langId) {
  const lang = LANGUAGES[langId];
  const manual = store.getAll().languagePaths[langId];
  const source = manual ? 'manual' : 'auto';
  const list = manual ? [[manual]] : lang.candidates;
  for (const command of list) {
    const found = await probe(command);
    if (found) return { found: true, source, ...found };
  }
  return { found: false, source, command: null, version: '' };
}

async function detectAll() {
  const result = [];
  const manualPaths = store.getAll().languagePaths;
  for (const id of Object.keys(LANGUAGES)) {
    if (id === 'html') {
      result.push({ id, name: 'HTML', found: true, source: 'system', command: '', version: 'المتصفح الافتراضي', manualPath: '' });
      continue;
    }
    const tool = await resolveTool(id);
    result.push({
      id,
      name: LANGUAGES[id].name,
      found: tool.found,
      source: tool.source,
      command: tool.command ? tool.command.join(' ') : '',
      version: tool.version,
      manualPath: manualPaths[id] || '',
    });
  }
  return result;
}

function start(cmd, args, cwd, emit) {
  const child = spawn(cmd, args, { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  current = child;
  const outDecoder = new StringDecoder('utf8');
  const errDecoder = new StringDecoder('utf8');
  child.stdout.on('data', (d) => emit('stdout', outDecoder.write(d)));
  child.stderr.on('data', (d) => emit('stderr', errDecoder.write(d)));
  child.stdin.on('error', () => {}); // ignore EPIPE when the program exits early

  const done = new Promise((resolve) => {
    let settled = false;
    const settle = (result) => {
      if (settled) return;
      settled = true;
      if (current === child) current = null;
      resolve(result);
    };
    child.on('error', (err) => settle({ code: null, error: err.message }));
    child.on('close', (code) => settle({ code, error: null }));
  });
  return { child, done };
}

// kind: 'build' emits a "built" event; 'program' emits a final "exit" event.
async function execute(cmd, args, cwd, emit, kind) {
  const startedAt = Date.now();
  const { done } = start(cmd, args, cwd, emit);
  const result = await done;
  const ms = Date.now() - startedAt;
  if (result.error) emit('error', result.error);
  const code = result.code ?? -1;
  if (kind === 'build') emit('built', { code });
  else emit('exit', { code, ms });
  return { code, ms };
}

async function run({ langId, filePath, action }, emit) {
  if (current) throw new Error('يوجد برنامج يعمل حالياً. أوقفه أولاً.');
  const lang = LANGUAGES[langId];
  if (!lang) throw new Error('لغة غير مدعومة');

  const file = guard.assertAllowed(filePath);
  if (!lang.exts.includes(path.extname(file).toLowerCase())) {
    throw new Error('امتداد الملف لا يطابق اللغة المختارة');
  }
  if (!fs.existsSync(file)) throw new Error('الملف غير موجود');

  if (langId === 'html') {
    if (action === 'build') throw new Error('HTML لا يحتاج إلى بناء');
    const err = await shell.openPath(file);
    if (err) throw new Error(err);
    return { mode: 'browser' };
  }

  const tool = await resolveTool(langId);
  if (!tool.found) {
    throw new Error(`لم يتم العثور على ${lang.name}. حدد المسار يدوياً من صفحة اللغات.`);
  }
  const [cmd, ...pre] = tool.command;
  const cwd = path.dirname(file);

  if (langId === 'python') {
    if (action === 'build') {
      emit('stage', 'فحص الصياغة');
      const r = await execute(cmd, [...pre, '-m', 'py_compile', file], cwd, emit, 'build');
      emit('exit', { code: r.code, ms: r.ms });
      return { mode: 'process' };
    }
    execute(cmd, [...pre, file], cwd, emit, 'program');
    return { mode: 'process' };
  }

  // C++: compile into the app's own build folder, then run the result.
  const outDir = path.join(app.getPath('userData'), 'build');
  fs.mkdirSync(outDir, { recursive: true });
  const exe = path.join(outDir, path.basename(file, path.extname(file)) + EXE_EXT);

  emit('stage', 'بناء');
  const build = await execute(cmd, [...pre, '-std=c++17', '-Wall', '-o', exe, file], cwd, emit, 'build');
  if (build.code !== 0 || action === 'build') {
    emit('exit', { code: build.code, ms: build.ms });
    return { mode: 'process' };
  }
  emit('stage', 'تشغيل');
  execute(exe, [], cwd, emit, 'program');
  return { mode: 'process' };
}

function stop() {
  if (!current) return false;
  current.kill();
  return true;
}

function sendInput(text) {
  if (current && current.stdin && current.stdin.writable) {
    current.stdin.write(String(text));
  }
}

module.exports = { detectAll, run, stop, sendInput, LANGUAGES };

// Path guard: the renderer may only touch files and folders the user picked
// through a native dialog during this session.
const path = require('path');

const allowedRoots = new Set();

function norm(p) {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function allow(p) {
  if (typeof p === 'string' && path.isAbsolute(p)) allowedRoots.add(norm(p));
}

function assertAllowed(p) {
  if (typeof p !== 'string' || !path.isAbsolute(p)) {
    throw new Error('المسار يجب أن يكون كاملاً');
  }
  const target = norm(p);
  for (const root of allowedRoots) {
    if (target === root || target.startsWith(root + path.sep)) return path.resolve(p);
  }
  throw new Error('هذا الملف أو المجلد لم يتم اختياره من المستخدم في هذه الجلسة');
}

module.exports = { allow, assertAllowed };

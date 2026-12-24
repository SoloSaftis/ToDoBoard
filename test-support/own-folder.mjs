// No test may write in the owner's real Smia folder: it holds their settings, and a running Smia reads it. server/home.mjs
// loads this in every program a test starts. Whoever tries is stopped on the spot, before anything is written, so the test
// fails: an error could be caught and forgotten. The way out is a TODO_SMIA of the test's own.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';

const home = os.userInfo().homedir; // the real one, whatever HOME says
const REAL = [path.join(home, '.config', 'smia'), path.join(home, 'AppData', 'Roaming', 'smia'), ...(process.env.TODO_GUARDED ? [process.env.TODO_GUARDED] : [])]; // the last: to test this
const inside = (p) => { if (typeof p !== 'string' && !(p instanceof URL) && !Buffer.isBuffer(p)) return false; const full = path.resolve(p instanceof URL ? decodeURIComponent(p.pathname) : String(p)); return REAL.some((r) => full === r || full.startsWith(r + path.sep)); };
function check(what, p) {
  if (!inside(p)) return;
  fs.writeSync(2, `\nA test wrote in the real Smia folder: ${what} ${p}\nGive it, and every program it starts, a TODO_SMIA of its own.\n${new Error().stack.split('\n').slice(3, 9).join('\n')}\n`);
  process.exit(97);
}
const writes = (flags) => (typeof flags === 'number' ? (flags & 3) !== 0 : /[wa+]/.test(String(flags ?? 'r')));
const RULES = { // which of the arguments are written to
  writeFile: [0], appendFile: [0], truncate: [0], rm: [0], rmdir: [0], unlink: [0], mkdtemp: [0], chmod: [0], utimes: [0], rename: [0, 1], copyFile: [1], cp: [1], symlink: [1], link: [1],
};
const wrap = (on, name, look) => { const was = on[name]; if (typeof was === 'function') on[name] = function (...a) { look(a); return was.apply(this, a); }; };
for (const [on, end] of [[fs, ''], [fs, 'Sync'], [fs.promises, '']]) {
  for (const [name, places] of Object.entries(RULES)) wrap(on, name + end, (a) => { for (const i of places) check(name, a[i]); });
  wrap(on, `open${end}`, (a) => { if (writes(typeof a[1] === 'function' ? 'r' : a[1])) check('open', a[0]); });
  wrap(on, `mkdir${end}`, (a) => { if (inside(a[0]) && !fs.existsSync(a[0])) check('mkdir', a[0]); }); // one that is there already changes nothing
}
wrap(fs, 'createWriteStream', (a) => check('write', a[0]));
syncBuiltinESMExports();
// A helper of a test can still write in a folder while the test clears it away: then it is tried again for a while, not failed.
const rmSync = fs.rmSync; fs.rmSync = (file, options) => rmSync(file, options?.recursive ? { maxRetries: 20, retryDelay: 50, ...options } : options);
syncBuiltinESMExports();

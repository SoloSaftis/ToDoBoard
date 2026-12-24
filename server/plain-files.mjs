// One file in a folder that others can change too: its name cannot lead out of the folder, no link is followed, and
// it is read and written whole.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const look = (f) => fs.lstatSync(f, { throwIfNoEntry: false });
/// Where a name lies in the owner's folder; throws when a link on the way leads elsewhere.
export function placeOf(folder, name) {
  const parts = String(name).split('/'); if (parts.some((p) => !p || p === '.' || p === '..' || /[\0\\]/.test(p) || (process.platform === 'win32' && /[:*?"<>|]|[. ]$/.test(p)))) throw new Error('That name is not possible');
  let at = folder; for (const p of parts.slice(0, -1)) { at = path.join(at, p); const s = look(at); if (s && !s.isDirectory()) throw new Error('A link or file is in the way'); } return path.join(folder, ...parts);
}
export function readOne(work, name, most = 20e6) { const f = placeOf(work, name), s = look(f); if (!s?.isFile()) throw new Error('That file is gone'); if (s.size > most) throw new Error('That file is too big to open here'); const fd = fs.openSync(f, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0)); try { const now = fs.fstatSync(fd); if (!now.isFile() || now.size > most) throw new Error('That file is too big to open here'); const b = Buffer.alloc(now.size); let n = 0; for (let k; n < b.length && (k = fs.readSync(fd, b, n, b.length - n, null)) > 0;) n += k; return b.subarray(0, n); } finally { fs.closeSync(fd); } }
/// Puts a file there whole; what stood in its place, also a link, is replaced.
export function giveOne(work, name, bytes) { const f = placeOf(work, name), s = look(f); if (s && !s.isFile() && !s.isSymbolicLink()) throw new Error('There is a folder with that name'); fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 }); const next = path.join(path.dirname(f), `.smia-${randomBytes(6).toString('hex')}`); try { fs.writeFileSync(next, bytes, { flag: 'wx', mode: 0o600 }); fs.renameSync(next, f); } catch (e) { fs.rmSync(next, { force: true }); throw e; } }

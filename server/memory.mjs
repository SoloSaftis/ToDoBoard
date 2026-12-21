// What the agent programs remember by themselves: their notes about a project and the instruction files
// they read in every session. The owner can read, change and remove them in Smia's settings.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findList } from './store.mjs';
import { smiaFolder } from './settings.mjs';

const MAX = 200000, stamp = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), codexHome = () => process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
/// Claude Code keeps notes per folder it was started in; the folders above the project count too.
const noteFolder = (folder) => path.join(claudeHome(), 'projects', folder.replace(/[^A-Za-z0-9]/g, '-'), 'memory');
function places(key) {
  const file = findList(key).file, root = path.basename(path.dirname(file)) === '.todo' ? path.dirname(path.dirname(file)) : path.dirname(file), home = os.homedir();
  const above = [root]; for (let f = path.dirname(root); (f === home || f.startsWith(home + path.sep)) && above.length < 8; f = path.dirname(f)) above.push(f);
  return [
    { name: 'Read in every session', who: 'Claude Code', files: [path.join(claudeHome(), 'CLAUDE.md')] }, { name: 'Read in every session', who: 'Codex', files: [path.join(codexHome(), 'AGENTS.md')] },
    { name: 'Read in this project', who: 'Claude Code', files: [path.join(root, 'CLAUDE.md')] }, { name: 'Read in this project', who: 'Codex and others', files: [path.join(root, 'AGENTS.md')] },
    ...above.map((f) => ({ name: `Remembered in ${f}`, who: 'Claude Code', notes: noteFolder(f) })),
  ];
}
function readFile(file) {
  try { const s = fs.statSync(file); if (!s.isFile() || s.size > MAX) return null; const text = fs.readFileSync(file, 'utf8'); return { file, text, stamp: stamp(text), at: s.mtime.toISOString() }; } catch { return null; }
}
const notes = (dir) => { try { return fs.readdirSync(dir).filter((n) => /^[^/\\]+\.md$/i.test(n)).sort((a, b) => (b === 'MEMORY.md') - (a === 'MEMORY.md') || a.localeCompare(b)).map((n) => path.join(dir, n)); } catch { return []; } };

export function memoryFor(key) {
  return places(key).flatMap((p) => {
    if (p.files) return [{ name: p.name, who: p.who, entries: p.files.map((f) => ({ title: path.basename(f), ...(readFile(f) ?? { file: f, text: '', stamp: '', missing: !fs.existsSync(f), locked: fs.existsSync(f) }) })) }];
    const entries = notes(p.notes).flatMap((f) => { const e = readFile(f); return e ? [{ title: path.basename(f) === 'MEMORY.md' ? 'List of notes' : e.text.match(/^name:\s*(.+)$/m)?.[1].trim().slice(0, 100) ?? path.basename(f, '.md'), about: e.text.match(/^description:\s*(.+)$/m)?.[1].trim().slice(0, 200), note: path.basename(f) !== 'MEMORY.md', ...e }] : []; });
    return entries.length ? [{ name: p.name, who: p.who, entries }] : [];
  });
}
/// Save or remove one of the files above, and no other.
export function changeMemory(key, { file, text, seen, remove }) {
  const all = places(key), dir = all.find((p) => p.notes && notes(p.notes).includes(file))?.notes;
  if (!dir && !all.some((p) => p.files?.includes(file))) throw new Error('That is not one of the memory files');
  const old = readFile(file);
  if (!old && fs.existsSync(file)) throw new Error('This file cannot be changed here');
  if ((old?.stamp ?? '') !== (seen ?? '')) throw Object.assign(new Error('It was changed somewhere else meanwhile. Your text is still here: copy it, look again and put it in.'), { conflict: true });
  if (remove) {
    if (!dir || path.basename(file) === 'MEMORY.md') throw new Error('Only a note can be removed');
    const kept = path.join(smiaFolder(), 'removed-memory'); fs.mkdirSync(kept, { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(kept, `${Date.now()}-${path.basename(file)}`), old.text, { mode: 0o600 }); fs.rmSync(file);
    // Its line in the list of notes goes too, or the agent looks for a file that is gone.
    const list = path.join(dir, 'MEMORY.md'), had = readFile(list); if (had) put(list, had.text.split('\n').filter((l) => !l.includes(`](${path.basename(file)})`)).join('\n'));
    return memoryFor(key);
  }
  if (typeof text !== 'string' || Buffer.byteLength(text) > MAX) throw new Error('That is too long');
  put(file, text); return memoryFor(key);
}
function put(file, text) { // a link stays a link; what it points to is changed
  fs.mkdirSync(path.dirname(file), { recursive: true }); let real = file; try { real = fs.realpathSync(file); } catch { /* new */ }
  const mode = fs.statSync(real, { throwIfNoEntry: false })?.mode, temp = `${real}.${process.pid}.tmp`; fs.writeFileSync(temp, text, mode ? { mode: mode & 0o777 } : {}); fs.renameSync(temp, real);
}

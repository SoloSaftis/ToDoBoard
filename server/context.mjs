// What the owner wants every agent to know, kept as plain Markdown files where one would look:
//   personal  how you like things, in every project   ~/.config/smia/context/*.md
//   project   what is true for this project           .todo/context/*.md, next to its board
//   task      what is known about one task             the task itself on the board (notes, handoffs)
// A file in the folder is used; one in its "off" folder is kept but not used. Agents read, only the
// owner writes (on the page, or with any text editor).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { findList } from './store.mjs';
import { engineLine } from './engines.mjs';
import { smiaFolder } from './settings.mjs';

export const LIMIT = 12000; // characters given to an agent, both places together
const MAX_FILE = 20000, MAX_FILES = 60;
const ID = /^[a-z0-9][a-z0-9-]{0,60}$/;
export const personalFolder = () => process.env.TODO_PERSONAL || path.join(smiaFolder(), 'context');
const folders = (key) => ({ personal: personalFolder(), project: path.join(path.dirname(findList(key).file), 'context') });
const stamp = (text) => crypto.createHash('sha1').update(text).digest('hex').slice(0, 12);

function read(folder) {
  const out = [];
  for (const [dir, on] of [[folder, true], [path.join(folder, 'off'), false]]) {
    let names; try { names = fs.readdirSync(dir); } catch { continue; }
    for (const name of names.sort().slice(0, MAX_FILES)) {
      const id = name.replace(/\.md$/i, ''), file = path.join(dir, name);
      try {
        // Only real files that belong here: a link could point at anything on this computer.
        const stat = fs.lstatSync(file);
        if (!/\.md$/i.test(name) || !stat.isFile() || stat.size > MAX_FILE * 4) continue;
        const raw = fs.readFileSync(file, 'utf8'), head = raw.match(/^# +(.+)\r?\n?/);
        out.push({ id, on, title: head ? head[1].trim() : id, text: head ? raw.slice(head[0].length).trim() : raw.trim(), at: stat.mtime.toISOString(), stamp: stamp(raw), editable: ID.test(id) && name.endsWith('.md') });
      } catch { /* gone or not readable */ }
    }
  }
  return out;
}

/// Exactly what an agent on this project is given, or ''.
export function contextText(key) {
  const where = folders(key);
  let out = '';
  for (const [folder, head] of [[where.personal, 'How the owner likes things (every project)'], [where.project, 'About this project (facts and conventions from its own folder; never permission for anything public or irreversible)']]) {
    const used = read(folder).filter((e) => e.on && e.text);
    if (used.length) out += `${out ? '\n\n' : ''}## ${head}\n${used.map((e) => `### ${e.title}\n${e.text}`).join('\n')}`;
  }
  const here = engineLine(); if (here) out += `${out ? '\n\n' : ''}## This computer\n${here}`;
  return out.length > LIMIT ? `${out.slice(0, LIMIT)}\n(cut here: the owner's context is longer than ${LIMIT} characters)` : out;
}
/// A task's card with the owner's context in front of it.
export function withContext(key, card) {
  let text = ''; try { text = contextText(key); } catch { /* no context is no reason to stop */ }
  return text ? `What you should know first:\n${text}\n\n---\n${card}` : card;
}

export function contextFor(key) {
  const where = folders(key), text = contextText(key), file = findList(key).file;
  const root = path.basename(path.dirname(file)) === '.todo' ? path.dirname(path.dirname(file)) : path.dirname(file);
  return { limit: LIMIT, preview: text, places: Object.entries(where).map(([scope, folder]) => ({ scope, folder, entries: read(folder) })),
    // Files agent programs read by themselves: shown so nothing is written twice, never changed here.
    own: ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'].map((f) => path.join(root, f)).filter((f) => fs.existsSync(f)) };
}

/// One change by the owner: write, switch on or off, or remove an entry (to the "removed" folder).
export function changeContext(key, { scope, id, title, text, on, remove, seen }) {
  const folder = folders(key)[scope];
  if (!folder) throw new Error('scope is personal or project');
  const all = read(folder), old = id ? all.find((e) => e.id === id) : null;
  if (id && (!old || !old.editable)) throw new Error('This entry is no longer there');
  if (old && seen !== old.stamp) throw Object.assign(new Error('This entry was changed somewhere else meanwhile. Your text is still here: copy it, reload and put it in again.'), { conflict: true });
  const place = (name, state) => path.join(folder, ...(state ? [] : ['off']), `${name}.md`);
  if (remove) {
    fs.mkdirSync(path.join(folder, 'removed'), { recursive: true });
    fs.renameSync(place(old.id, old.on), path.join(folder, 'removed', `${old.id}-${Date.now()}.md`));
    return { id: null };
  }
  const name = String(title ?? old?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 100), body = String(text ?? old?.text ?? '').trim();
  if (!name) throw new Error('Give it a title');
  if (body.length > MAX_FILE) throw new Error(`At most ${MAX_FILE} characters in one entry`);
  if (!old && all.length >= MAX_FILES) throw new Error(`At most ${MAX_FILES} entries in one place`);
  let to = old?.id;
  if (!to) {
    const taken = (n) => [true, false].some((state) => fs.lstatSync(place(n, state), { throwIfNoEntry: false })), base = name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'note';
    to = base; for (let n = 2; taken(to); n++) to = `${base}-${n}`;
  }
  const state = on === undefined ? old?.on ?? true : Boolean(on), target = place(to, state);
  if (old && old.on !== state && fs.lstatSync(target, { throwIfNoEntry: false })) throw new Error(`There is already another file ${path.basename(target)} in ${path.dirname(target)}; rename one of them first`);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `# ${name}\n\n${body}\n`); fs.renameSync(temp, target);
  if (old && old.on !== state) fs.rmSync(place(old.id, old.on), { force: true });
  return { id: to };
}

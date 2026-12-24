// Which project a folder belongs to. A project is known by its whole folder: whoever stands in it or below it works
// on its board, and the deepest such project is the one. When two fit equally well, nobody guesses: they are named.
import fs from 'node:fs';
import path from 'node:path';

/// Where a list file says its project is: the folder that holds .todo. Null when it lies elsewhere.
export const besideTodo = (file) => { const m = /^(.*)[\\/]\.todo[\\/][^\\/]+$/.exec(file ?? ''); return m ? m[1] || '/' : null; };
/// The folder of a project, as far as it is known: written down since 3.0, before that told by where its list is.
export const folderOf = (project) => project.folder || besideTodo(project.file);
/// What a project is called: its label, else its folder's name.
export const labelOf = (project) => project.label || (folderOf(project) ?? '').split(/[\\/]/).filter(Boolean).at(-1) || project.key;

/// The folder and everything in it, on any system's way of writing paths.
export const patternFor = (folder) => `^${folder.split(/[\\/]/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\\\/]')}([\\\\/]|$)`;

// Names that are pages or commands already.
const RESERVED = new Set(['api', 'app', 'ai', 'boards', 'plugins', 'mcp', 'engines', 'settings', 'projects', 'register', 'chat', 'help', 'helpers', 'craft', 'handbook', 'install']);
const LETTERS = { å: 'a', æ: 'ae', ø: 'o', œ: 'oe', ß: 'ss', đ: 'd', ð: 'd', þ: 'th', ł: 'l', ı: 'i' };
/// A short name for addresses and commands, from what a project is called. The first that is free: "shop", then "shop-2".
export function keyFor(name, taken) {
  const plain = String(name).toLowerCase().replace(/[åæøœßđðþłı]/g, (c) => LETTERS[c]).normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 34).replace(/-$/, '');
  const base = plain.length > 1 && !RESERVED.has(plain) ? plain : plain ? `project-${plain}` : 'project'; let key = base;
  for (let n = 2; taken(key); n++) key = `${base}-${n}`;
  return key;
}

/// A pattern that is only a name: null when it is more than that.
const nameIn = (match) => { const name = match.replace(/\\([^\w\s])/g, '$1'); return !/[\\^$*+?()[\]{}|]/.test(match.replace(/\\[^\w\s]/g, '')) && /[\p{L}\p{N}]/u.test(name) ? name : null; };
/// The folder that settles it, with everything below. A pattern somebody wrote with care ("notes$": that folder and
/// nothing in it) goes before where the list lies.
export const settledBy = (project) => { const home = folderOf(project); return project.folder || !home || !project.match || nameIn(project.match) || project.match === patternFor(home) ? home : null; };

const realOf = (folder) => { try { return fs.realpathSync.native(folder); } catch { return null; } };
/// The folder a Git worktree was made from, when both sides say so: { at: the worktree, main: that folder }.
function worktreeOf(folder) {
  for (let at = folder; ; at = path.dirname(at)) {
    let git; try { git = fs.lstatSync(path.join(at, '.git')); } catch { if (path.dirname(at) === at) return null; continue; }
    if (!git.isFile()) return null;
    try {
      const own = path.resolve(at, /^gitdir: (.+)$/m.exec(fs.readFileSync(path.join(at, '.git'), 'utf8'))[1].trim()), common = path.resolve(own, fs.readFileSync(path.join(own, 'commondir'), 'utf8').trim());
      // What the folder says of itself anybody can write. The project says it too: the worktree's own folder lies in the
      // project's .git/worktrees, and what is written there leads back to exactly this folder.
      const listed = realOf(path.join(common, 'worktrees')), back = path.resolve(own, fs.readFileSync(path.join(own, 'gitdir'), 'utf8').trim());
      if (path.basename(common) !== '.git' || !listed || realOf(path.dirname(own)) !== listed || path.dirname(realOf(own) ?? '') !== listed || path.basename(back) !== '.git' || realOf(path.dirname(back)) !== realOf(at)) return null;
      return { at, main: path.dirname(common) };
    } catch { return null; } // not a worktree, or its project is gone
  }
}

/// The projects a folder fits best: none, one, or several that fit equally. `sys` stands in for this computer in tests.
export function whose(projects, folder, sys = {}) {
  const { platform = process.platform, real = realOf, worktree = worktreeOf } = sys, windows = platform === 'win32', anyCase = windows || platform === 'darwin';
  // One way of writing a path: / between folders, none at the end, and one case where the system sees no difference
  const plain = (p) => { let s = String(p).normalize('NFC'); if (windows) s = s.replace(/\\/g, '/').replace(/^\/\/\?\//, ''); s = s.replace(/(?<=.)\/+$/, ''); return anyCase ? s.toLowerCase() : s; };
  const under = (at, top) => at === top || at.startsWith(top === '/' ? top : `${top}/`);
  // How far down the path a project reaches: 0 when the folder is not its own.
  const reach = (project, where) => {
    const at = plain(where), home = settledBy(project);
    if (home) for (const top of new Set([plain(home), plain(real(home) ?? home)])) if (under(at, top)) return { deep: top.length, sure: true };
    if (!project.match || project.folder || project.match === patternFor(home ?? '')) return null; // a folder that is written down is the whole answer
    const name = nameIn(project.match);
    if (name) { // a name is a whole folder's name, never a part of one
      const called = plain(name); if (/^(\/|[a-z]:)/i.test(called)) return under(at, called) ? { deep: called.length } : null;
      const from = `${at}/`.lastIndexOf(`/${called}/`); return from < 0 ? null : { deep: from + 1 + called.length, bare: true };
    }
    let hit; try { hit = new RegExp(project.match, anyCase ? 'i' : '').exec(where); } catch { return null; }
    if (!hit) return null; const end = hit.index + hit[0].replace(/[\\/]+$/, '').length, next = where.slice(end).search(/[\\/]/); return { deep: next < 0 ? at.length : Math.max(1, end + next) };
  };
  const best = (where) => {
    const all = projects.map((project) => ({ project, ...reach(project, where) })).filter((x) => x.deep), deep = Math.max(...all.map((x) => x.deep)), deepest = all.filter((x) => x.deep === deep);
    const sure = deepest.filter((x) => x.sure); return { deep, bare: deepest.every((x) => x.bare), projects: (sure.length ? sure : deepest).map((x) => x.project) }; // a whole path says more than a name
  };
  const at = real(folder) ?? folder; let found = best(at); if (!found.projects.length && at !== folder) found = best(folder);
  // A worktree of a project belongs to that project, wherever it lies and whatever its folder is called.
  const tree = worktree(at);
  if (tree && (found.bare || !(found.deep >= plain(tree.at).length))) { const there = best(tree.main + at.slice(tree.at.length)); if (there.projects.length) return there.projects; }
  return found.projects;
}
/// The same as words for whoever asked: the projects that fit equally, and what settles it.
export const undecided = (projects) => `This folder fits ${projects.length} projects equally: ${projects.map((p) => `${labelOf(p)} ("${p.key}", ${folderOf(p) ?? `match ${p.match}`})`).join(' and ')}. Nothing is written until it is clear which. Give each its own folder with: node bin/todo.mjs register "<folder>", or set TODO_PROJECT to one of these names.`;

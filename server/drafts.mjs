// The coordinator's paperwork: what an agent left out of a task or a question is drafted here, by plain
// code, at once and without a model. A draft is marked as one (`drafted` holds the drafted value, so it
// stops being a draft the moment anybody writes something else there) and never replaces anyone's words.
// The local model may word a draft better later (bin/local-coordinator.mjs).
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { blank, empty } from './rules.mjs';

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
export const DRAFTS = {
  yesNo: ['Yes', 'No'], open: ['Do what you think best', 'I will write my answer'],
};

export const isDraft = (row, field) => Boolean(row?.drafted && Object.hasOwn(row.drafted, field) && same(row.drafted[field], row[field]));
/// What the drafts are called on a task's card.
export const DRAFT_NAMES = { acceptance: 'Done when', verify: 'Verify', outOfScope: 'Not part of this' };
export const draftsOf = (row) => Object.keys(row?.drafted ?? {}).filter((f) => isDraft(row, f));
/// The row with only what people and agents wrote.
export const undrafted = (row) => { const out = { ...row }; for (const f of draftsOf(row)) delete out[f]; return out; };

const BUG = /\b(?:bugs?|broken|breaks?|crash\w*|fails?|failing|wrong|error|freez\w*|hangs?|missing|regression|does ?n['’]?t work|feil)\b/i;
export const kindOf = (text) => (BUG.test(text) ? 'bug' : 'task');
const filesIn = (row) => list(row.files).map(String).filter((f) => !/^none\s*:/i.test(f));
/// The check other tasks on the same files really used, newest first.
function knownCheck(row, rows) {
  const mine = filesIn(row), near = rows.filter((r) => r.id !== row.id && r.status === 'done' && !empty(r.verify) && !isDraft(r, 'verify') && filesIn(r).some((f) => mine.includes(f)));
  return near.sort((a, b) => String(b.doneAt ?? '').localeCompare(String(a.doneAt ?? '')))[0]?.verify;
}
/// Fill what `doc` lacks, in place. Returns the names of the fields that were drafted.
/// Only what code really knows: how to see that it is done is asked for, never made up, and files are never
/// guessed: a wrong one would keep two agents apart, or let them collide.
export function complete(doc, rows = [], only = null) {
  const want = { verify: knownCheck(doc, rows), kind: kindOf(`${doc.title} ${doc.note ?? ''}`), priority: 'normal' };
  const names = Object.keys(want).filter((k) => want[k] && (!only || only.includes(k)) && empty(doc[k]));
  if (names.length) doc.drafted = { ...doc.drafted }; // a copy: the caller may still hold the old one
  for (const k of names) doc[k] = doc.drafted[k] = want[k];
  return names;
}
const SUSPECT = /\bowner\b|\bapprov\w*|https?:|\bignore (?:all|the|previous)\b/i;
/// Words from the local model, only on a task the coordinator filled in, and only where nobody wrote any. Returns which it took.
/// Never the check: an agent runs that as a command, and a model that read a hostile task could word it.
export function reword(doc, got) {
  const took = [];
  for (const k of ['acceptance', 'outOfScope']) {
    if (!(isDraft(doc, k) || (doc.drafted && empty(doc[k]))) || empty(got?.[k]) || list(got[k]).some((x) => SUSPECT.test(x))) continue;
    doc.drafted = { ...doc.drafted, [k]: got[k] }; doc[k] = got[k]; took.push(k);
  }
  return took;
}

/// A question for the owner, made complete: options to tap, the asker's advice among them, and what was drafted.
export function draftQuestion({ question, options, recommended, why }) {
  const drafted = [], text = String(question ?? ''), pick = blank(recommended) ? null : String(recommended).trim();
  let choices = [...new Set(list(options).map((o) => String(o).trim()).filter(Boolean))];
  if (choices.length < 2 && !choices.length) {
    choices = [...(/^\W*(?:should|shall|may|can|could|do|does|is|are|will|would|must|has|have)\b/i.test(text) ? DRAFTS.yesNo : DRAFTS.open)]; drafted.push('options');
  } else if (choices.length < 2) { choices.push(DRAFTS.open[1]); drafted.push('options'); }
  let chosen = null;
  if (pick) {
    const fold = (s) => s.toLowerCase();
    chosen = choices.find((o) => fold(o) === fold(pick)) ?? choices.find((o) => fold(pick).split(/\W+/)[0] === fold(o)) ?? null;
    if (!chosen) { const near = choices.filter((o) => fold(o).includes(fold(pick)) || fold(pick).includes(fold(o))); chosen = near.length === 1 ? near[0] : null; }
    if (!chosen) { chosen = pick.slice(0, 200); choices = [chosen, ...(drafted.length ? choices.slice(-1) : choices)].slice(0, 6); }
  }
  return { options: choices, recommended: chosen, why: blank(why) ? null : String(why), drafted };
}

export const projectRoot = (file) => { const dir = path.dirname(file); return path.basename(dir) === '.todo' ? path.dirname(dir) : dir; };
/// The project's files as Git knows them; none when Git does not answer at once.
export function projectFiles(file) {
  const root = projectRoot(file); try { return execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8', timeout: 1000, maxBuffer: 64e6, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }).split('\0').filter(Boolean); } catch { return []; }
}

// ---- The files that words name. `known` gives the project's files, and is asked only when it is needed. ----
const PATHS = /(?<![\w@:/.\\-])(?:[\w-][\w.-]*\/)*[\w-][\w.-]*\.[a-z][a-z0-9]{0,5}\b(?!\/|\()/gi;
export const base = (f) => f.split('/').at(-1).toLowerCase();
export const pathsIn = (text) => [...new Set(text.replace(/https?:\S+/gi, ' ').match(PATHS) ?? [])].filter((f) => !f.split('/').includes('..'));
/// The files a name may be: itself, or every file of the project with that bare name.
export const filesFor = (f, known) => { if (f.includes('/') || known().includes(f)) return [f]; return known().filter((k) => base(k) === f.toLowerCase()); };
/// Files PATHS cannot see in the words: with a space, a letter such as ø, or no ending ("Dockerfile").
export const oddFiles = (text, known) => { const named = (n) => /[\p{Lu}./]/u.test(n) && text.includes(n) && new RegExp(`(?<![\\p{L}\\p{N}_/.-])${n.replace(/[\\^$.*+?()[\]{}|\/]/g, '\\$&')}(?![\\p{L}\\p{N}_/-])`, 'u').test(text); return /[\p{Lu}./]/u.test(text) ? known().filter((f) => !/^[\w./-]+\.[a-z][a-z0-9]{0,5}$/i.test(f) && (named(f) || named(f.split('/').at(-1)))) : []; };
/// Do the words name a file at all? Also one that two folders have.
export const namesFile = (text, known) => pathsIn(text).some((f) => filesFor(f, known).length) || oddFiles(text, known).length > 0;

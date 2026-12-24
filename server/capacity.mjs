// How many agents this computer has room for: from the memory that is free now, what the agent programs that run here
// really use, and the processor. The owner's own number always wins; this only suggests, and says when new ones wait.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { up, withLock } from './lock.mjs';
import { smiaFolder } from './settings.mjs';
import { NAME } from './program.mjs';
import { MAX_AGENTS, save } from './store.mjs';

const GUESS = 2e9; // for one agent with the tests and tools it starts, until one can be measured here
const LEAST = 0.5e9; // one that only thinks just now will soon run something
const PROGRAMS = /^(claude|codex|gemini|opencode)$/;
const KEEP_MS = 10 * 60000, LOOK_MS = 30000;
const gb = (n) => `${(n / 1e9).toFixed(1)} GB`;

/// What the system can hand out, in bytes. macOS counts what it could take back at once as used, so it is asked itself.
export const macFree = (text) => { const page = Number(/page size of (\d+)/.exec(text)?.[1]) || 4096, n = (name) => Number(new RegExp(`^Pages ${name}:\\s+(\\d+)`, 'm').exec(text)?.[1]) || 0; return page * (n('free') + n('inactive') + n('speculative') + n('purgeable')); };
export function freeMemory() {
  const given = process.env.TODO_FREE_MEMORY; // for the tests: a number, or a file that holds one
  if (given) return Number(given) || Number(fs.readFileSync(given, 'utf8'));
  if (process.platform === 'darwin') try { return macFree(execFileSync('vm_stat', { encoding: 'utf8', timeout: 2000 })); } catch { /* the plain count then */ }
  return Math.min(os.freemem(), process.availableMemory?.() ?? Infinity); // the second knows the limit of a container
}

/// The memory of each agent program with everything it started, in bytes. rows: [{ pid, parent, name, bytes }].
export function programsIn(rows) {
  const byId = new Map(rows.map((r) => [r.pid, r])), sums = new Map();
  for (const row of rows) {
    let top = null; const seen = new Set();
    for (let at = row; at && !seen.has(at.pid); at = byId.get(at.parent)) { seen.add(at.pid); if (PROGRAMS.test(at.name)) top = at.pid; }
    if (top !== null) sums.set(top, (sums.get(top) ?? 0) + row.bytes);
  }
  return [...sums.values()].filter((bytes) => bytes > 100e6); // smaller ones only pass messages on
}
function processes() { // Linux only; what is swapped out counts too, since it comes back
  if (process.platform !== 'linux') return [];
  const rows = [];
  for (const pid of fs.readdirSync('/proc')) if (/^\d+$/.test(pid)) try {
    const text = fs.readFileSync(`/proc/${pid}/status`, 'utf8'), kb = (name) => Number(new RegExp(`^${name}:\\s+(\\d+)`, 'm').exec(text)?.[1]) || 0;
    rows.push({ pid: Number(pid), parent: kb('PPid'), name: /^Name:\t(.*)/m.exec(text)?.[1] ?? '', bytes: 1024 * (kb('RssAnon') + kb('RssShmem') + kb('VmSwap')) });
  } catch { /* it ended meanwhile */ }
  return rows;
}

let looks = [];
/// What one agent takes here: the most a program used in the last ten minutes. { bytes, measured, running }
export function agentUse(now = up(), look = processes) {
  const given = Number(process.env.TODO_AGENT_MEMORY); if (given) return { bytes: given, measured: true, running: 0 };
  if (!looks.length || now - looks.at(-1).at >= LOOK_MS) { const all = programsIn(look()); looks = [...looks.filter((l) => now - l.at < KEEP_MS), { at: now, running: all.length, most: Math.max(0, ...all) }]; }
  const most = Math.max(...looks.map((l) => l.most));
  return { bytes: most ? Math.max(LEAST, most) : GUESS, measured: most > 0, running: looks.at(-1).running };
}

/// A part of the memory stays free for the owner's own programs.
const spare = () => Math.min(2e9, os.totalmem() / 10);
/// How many more agents fit now. `young`: started a moment ago, so their memory does not show yet. With nobody at work one
/// may always start while any memory is left, also where one agent alone is more than there is room for by this count.
export function roomFor(free = freeMemory(), { young = 0, working = 0, each = agentUse().bytes } = {}) {
  const left = free - spare(), n = Math.floor(left / each) - young;
  return Math.max(0, n, working + young === 0 && left > 0 ? 1 : 0);
}

// Who was started a moment ago, by any project's pool or chat on this computer: one small file, under a lock. What is written
// there counts until the new agent has taken its memory, and then goes by itself, also when the pool that wrote it is killed.
export const SETTLE_MS = 45000;
const WAIT_MS = 3000, HELD_MS = 10000;
const startsFile = () => path.join(smiaFolder(), 'room', 'starts.json');
const fresh = (at, now) => now - at < SETTLE_MS && at - now < 1000;
function readStarts() { try { const all = JSON.parse(fs.readFileSync(startsFile(), 'utf8')).starts; return all.filter((s) => typeof s?.id === 'string' && fresh(s.at, up())); } catch { return []; } }
export const startsNow = () => readStarts().map((s) => s.id);
/// The claims on one board that are that young: [[row id, claim]] -> ["project/row"].
export const youngClaims = (key, claims) => claims.filter(([, c]) => c && fresh(Date.parse(c.at), Date.now())).map(([id]) => `${key}/${id}`);
/// Written as well as it can be: a closed-in service may only read there. A folder in its place is put aside. Whether it was;
/// null when the lock was taken over meanwhile, so that somebody else counts now.
let alone = false;
function write(starts, stillMine) {
  const file = startsFile(), go = () => save(file, { starts }, stillMine);
  try { go(); alone = false; } catch (error) {
    try { if (fs.statSync(file).isDirectory()) { fs.renameSync(file, `${file}.${Date.now()}.folder`); go(); alone = false; return true; } } catch { /* it cannot be written, then */ }
    if (!error.code) return null;
    alone = true; return false;
  }
  return true;
}
/// What the owner should know about starting agents here, or '': nobody can be told what starts, or somebody keeps the lock.
const ALONE = 'Background workers start one at a time here', HELD = 'New agents wait for another program';
export const startsNote = () => (alone ? `${ALONE}: they cannot write in ${path.dirname(startsFile())}, so other projects do not see what they start. Setting up this project's login service once more mends it.`
  : up() - heldSince > HELD_MS ? `${HELD}: it keeps ${startsFile()}.lock, so nobody can count who starts. They start by themselves when it lets go or ends.` : '');
export const saidHere = (text) => [ALONE, HELD].some((s) => text?.startsWith(s));
/// One at a time. Who does not get the lock counts nothing and starts nothing: `held` is the answer then, and the next look
/// tries again. On a busy computer that is just when more would start than there is memory for. A lock whose program is gone
/// is taken over (server/lock.mjs). Only where nobody may write at all it goes on without: `write` says so, and then one starts at a time.
const MAY_NOT = new Set(['EACCES', 'EPERM', 'EROFS', 'ENOTDIR', 'EEXIST', 'ENOSPC', 'EDQUOT']);
let heldSince = Infinity, short = -Infinity; // refused since then; and until then a look is brief, so that nobody stands still for long
function inTurn(fn, held) {
  let ran = false;
  try { const got = withLock(startsFile(), (mine) => { ran = true; return fn(mine); }, { wait: up() < short ? 50 : WAIT_MS, quick: true }); heldSince = Infinity; short = -Infinity; return got; } catch (error) {
    if (ran) throw error;
    if (MAY_NOT.has(error.code)) return fn(() => {});
    heldSince = Math.min(heldSince, up()); if (up() >= short) short = up() + HELD_MS;
    return held;
  }
}
/// Counting and handing out in one step: `pick` gets who started a moment ago and gives { ids, ... }, the ones to be started now.
/// Without a turn it is asked with null and must hand out nothing.
export const handOut = (pick) => inTurn((mine) => {
  const starts = readStarts(), picked = pick(starts.map((s) => s.id)), { ids } = picked;
  return ids.length && write([...starts.filter((s) => !ids.includes(s.id)), ...ids.map((id) => ({ id, at: up() }))], mine) === null ? null : picked;
}, null) ?? pick(null);
/// This one needs no place any more: it ended. Named by its own mark, since the same task may have begun again meanwhile.
export const leave = (mark) => inTurn((mine) => { const all = readStarts(); if (all.some((s) => s.mark === mark)) write(all.filter((s) => s.mark !== mark), mine); });
/// How many are young: everything written down, and the claims that are not among it.
export const countYoung = (ids, claims) => ids.length + [...new Set(claims)].filter((id) => !ids.includes(id)).length;
let last = -Infinity; // when this program last started one that nobody else could be told of
/// Room for one more, kept for it in the same step, so that two pools cannot both take the last place. Gives null when there is
/// none, else a function that takes the "project/row" that began, or '' when none did, and gives the mark for `leave`. `claims`: the young ones on the asking board.
export function takeRoom({ working = 0, claims = [] } = {}) {
  const mark = `place/${process.pid}-${Math.random().toString(36).slice(2)}`, { running } = agentUse(), own = working || running; // measured before the turn, which is then short
  const kept = inTurn((mine) => {
    const starts = readStarts(), young = countYoung(starts.map((s) => s.id), claims);
    if (roomFor(undefined, { young, working: own }) < 1) return false;
    // Nobody else can see it: then one, and the next when that one has its memory, so that many such pools do not each fill it.
    const wrote = write([...starts, { id: mark, mark, at: up() }], mine); if (wrote !== false) return wrote && 'told';
    return claims.length || up() - last < SETTLE_MS ? false : 'alone';
  }, false);
  // A task a chat was given and a pool then took is one start, not two.
  return kept ? (id) => { if (kept === 'alone' && id) last = up(); inTurn((mine) => write(readStarts().flatMap((s) => (s.mark === mark ? (id ? [{ ...s, id }] : []) : s.id === id && !s.mark ? [] : [s])), mine)); return mark; } : null;
}

let waits = false;
/// Why new agents wait now, in the owner's words, or ''. After a wait there must be a little more room than for just one,
/// so that it does not go back and forth.
export function shortOfMemory({ working = 1, free = freeMemory() } = {}) {
  const each = agentUse().bytes; waits = roomFor(waits ? free - each / 4 : free, { working, each }) < 1;
  return waits ? `New agents wait, because only ${gb(Math.max(0, free))} of memory is free. They start by themselves when there is room; those at work go on.` : '';
}

/// Memory is free, but those that began a moment ago have not taken theirs yet.
export const SETTLING = `The next agent waits up to ${SETTLE_MS / 1000} seconds: the last ones have only just started, and first it must show how much memory they take.`;

/// The number to suggest, and why, in one line. The same words on the board and in Settings.
export function suggestion({ free = freeMemory(), use = agentUse(), threads = os.availableParallelism() } = {}) {
  const memory = Math.max(1, use.running + roomFor(free, { working: use.running, each: use.bytes })), suggest = Math.min(MAX_AGENTS, threads, memory);
  const each = `an agent takes about ${gb(use.bytes)}${use.measured ? '' : ' (a guess)'}`;
  return { suggest, words: `${NAME} suggests ${suggest}: ${memory <= threads || memory <= suggest ? `${gb(free)} of memory is free, ${each}.` : threads > MAX_AGENTS ? 'the most there can be.' : `one for each of the processor's ${threads} threads.`}` };
}

/// The line beside the owner's choice: what is suggested, and what the number they have now means. `pool`: how many background
/// workers this board's service was set up with, null without one. old: chosen before the number counted for those too; that
/// takes two sentences and no more.
export function choice(meta, pool = null, room = suggestion()) {
  const n = Number.isInteger(meta?.dispatchLimit) ? meta.dispatchLimit : null, old = n !== null && !meta.dispatchLimitAt && pool !== null;
  if (old) return { ...room, old, words: `${room.words.split(/(?<=\.) (?=[A-Z])/)[0]} Your ${n} is from before it counted for background workers, so at most ${Math.min(pool, n)} of them run${n > 8 ? '; many agents use up an AI subscription, or money, faster' : ''}.` };
  const now = n === null ? `Until you choose, a chat starts up to 4${pool === null ? '' : ` and ${Math.min(pool, 4)} work in the background`}.`
    : pool === null ? '' : `All ${n} may be background workers on your Codex account.`;
  return { ...room, old, words: [room.words, now, n > 8 ? 'Many agents use up an AI subscription, or money, faster.' : ''].filter(Boolean).join(' ') };
}

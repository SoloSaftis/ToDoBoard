// The local to-do store: one JSON file per list, { docs: { "tasks/<id>": {...}, "meta/summary": {...} } }.
// Used by the local page server, the command-line tool and the MCP server, so all write the
// same way: whole-file read, change, atomic replace, all under a lock file so that two
// sessions (or a session and the page) writing in the same instant cannot lose each other's
// change. No dependencies.
import { checkPlan, checkRelease } from './planning.mjs';
import { MAX_CHARTS, checkChart } from './charts.mjs';
import { SYSTEM_KEYS, checkProjectSystems, expectFor, forSystem, hostSystem, normalizeSystems, projectSystems, syncSystems, validSystemName } from './systems.mjs';
import { checkToolsPatch } from './tools.mjs';
import { reopenAttempt } from './attempts.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
// The registry of projects: which lists exist and where each project keeps its own file.
export const REGISTRY = process.env.TODO_REGISTRY || path.join(HERE, '..', 'projects.json');

/// The registry. Before the first project is registered there is none yet: an empty one.
export function config() {
  if (!fs.existsSync(REGISTRY)) return { port: 47615, projects: [] };
  return JSON.parse(fs.readFileSync(REGISTRY, 'utf8'));
}

export function findList(key) {
  const list = config().projects.find((item) => item.key === key && item.file);
  if (!list) throw new Error(`No local list named "${key}"`);
  return list;
}

export const now = () => new Date().toISOString();
const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// Windows refuses to replace or read a file for a moment while another process has it open.
const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']);
function retry(fn, ms = 4000) {
  const deadline = Date.now() + ms;
  for (;;) {
    try { return fn(); } catch (error) {
      if (!BUSY.has(error.code) || Date.now() > deadline) throw error;
      pause(10);
    }
  }
}

export function load(file) {
  if (!fs.existsSync(file)) return { docs: {} };
  const data = JSON.parse(retry(() => fs.readFileSync(file, 'utf8')));
  if (!data || typeof data.docs !== 'object' || data.docs === null) throw new Error(`${file} is not a list file`);
  return data;
}

const MAX_LIST_BYTES = 20 * 1024 * 1024;

/// Write the whole list beside the file, then swap it in. `beforeSwap` runs last, right before
/// the swap (the lock's ownership check), so nothing slow sits between that check and the save.
export function save(file, data, beforeSwap = () => {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  try {
    const body = `${JSON.stringify(data, null, 1)}\n`;
    // A list stays small enough to load quickly everywhere; refuse a change that would bloat it.
    if (body.length > MAX_LIST_BYTES) throw new Error('The list file would grow beyond 20 MB; the change was not saved');
    fs.writeFileSync(temp, body, 'utf8');
    beforeSwap();
    retry(() => fs.renameSync(temp, file));
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
}

/// Changes whenever the content does (two writes in the same instant with the same size included).
export function version(file) {
  try { return crypto.createHash('sha1').update(retry(() => fs.readFileSync(file))).digest('hex'); } catch { return 'none'; }
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);

/// Refuse keys that would reach JavaScript's built-in objects through a merge.
function checkKeys(value, depth = 0) {
  if (depth > 20) throw new Error('The document is nested too deeply');
  if (Array.isArray(value)) { value.forEach((v) => checkKeys(v, depth + 1)); return; }
  if (!isObject(value)) return;
  for (const key of Object.keys(value)) {
    if (FORBIDDEN.has(key)) throw new Error(`The key "${key}" is not allowed`);
    checkKeys(value[key], depth + 1);
  }
}

// Nested objects merge; everything else (arrays included) replaces the field.
export function merge(target, patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (FORBIDDEN.has(key)) continue;
    if (isObject(value) && isObject(target[key])) merge(target[key], value);
    else target[key] = value;
  }
  return target;
}

// A lock file holds "<pid>:<token>" of the process that took it.
const STALE_LOCK_MS = 4000; // a lock this old whose process is gone was left by a crash
const HUNG_LOCK_MS = 60000; // a lock this old is broken even if its process still runs (hung)
const LOCK_WAIT_MS = 15000;

function alive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}
const holderOf = (lock) => { try { return fs.readFileSync(lock, 'utf8'); } catch { return null; } };

/// A lock left behind: its process is gone (and it is not brand new), or it is very old.
/// Returns the holder text of exactly the lock judged, or null when the lock is in use.
function abandoned(lock) {
  const holder = holderOf(lock);
  if (holder === null) return null;
  const age = Date.now() - fs.statSync(lock).mtimeMs;
  if (age > HUNG_LOCK_MS) return holder;
  if (age <= STALE_LOCK_MS) return null;
  return alive(Number(holder.split(':')[0])) ? null : holder;
}

/// Break a lock left behind. Breakers take turns through "<list>.lock.break", and the one whose
/// turn it is judges the lock again before removing it. While the dead lock exists no writer
/// can take a new one, so what it removes is exactly the lock it judged.
function breakStale(lock, judged) {
  const turn = `${lock}.break`;
  const mine = `${process.pid}:${Math.random().toString(36).slice(2)}`;
  try {
    const fd = fs.openSync(turn, 'wx');
    try { fs.writeSync(fd, mine); } finally { fs.closeSync(fd); }
  } catch {
    // Another breaker has the turn. It is cleared only when that breaker is gone (or hung for a minute),
    // never because a live breaker was slow.
    try { if (abandoned(turn) !== null) fs.unlinkSync(turn); } catch { /* gone */ }
    return;
  }
  try {
    if (holderOf(lock) !== judged || abandoned(lock) !== judged) return;
    // Move it aside before deleting, and put back anything that is not the lock judged dead.
    const aside = `${lock}.${process.pid}.${Math.random().toString(36).slice(2)}.stale`;
    fs.renameSync(lock, aside);
    if (holderOf(aside) !== judged) { try { fs.linkSync(aside, lock); } catch { /* a new holder exists */ } }
    fs.unlinkSync(aside);
  } catch { /* already gone */ } finally {
    if (holderOf(turn) === mine) { try { fs.unlinkSync(turn); } catch { /* gone */ } }
  }
}

/// Run `fn(stillMine)` with the list file locked against every other writer on this PC.
/// `stillMine()` throws when the lock was taken away (only possible after a minute's hang), so
/// a writer never saves a stale copy over newer writes. Waiting blocks the calling process,
/// the page server included, for at most eight seconds.
export function withLock(file, fn) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const lock = `${file}.lock`;
  const token = `${process.pid}:${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      const fd = fs.openSync(lock, 'wx');
      try { fs.writeSync(fd, token); } finally { fs.closeSync(fd); }
      break;
    } catch (error) {
      if (error.code !== 'EEXIST' && !BUSY.has(error.code)) throw error;
      try {
        const judged = abandoned(lock);
        // Only the very lock judged dead is broken; then wait a moment and try again, like any other wait.
        if (judged !== null) breakStale(lock, judged);
      } catch { /* the lock went away or cannot be read just now: wait and look again */ }
      if (Date.now() > deadline) throw new Error('The list is busy (locked by another writer); try again');
      pause(10);
    }
  }
  const stillMine = () => { if (holderOf(lock) !== token) throw new Error('The list lock was taken over while this write waited; nothing was saved, try again'); };
  try { return fn(stillMine); } finally {
    if (holderOf(lock) === token) { try { fs.unlinkSync(lock); } catch { /* already gone */ } }
  }
}

/// Read, change and save the whole list in one locked step. `change(data)` mutates `data`
/// and returns what the caller wants back; when it throws, the file is left untouched.
export function transact(file, change) {
  return withLock(file, (stillMine) => {
    const data = load(file);
    const result = change(data);
    save(file, data, stillMine);
    return result;
  });
}

const PATH = /^(tasks|meta)\/[A-Za-z0-9_.~:@+-]{1,200}$/;
const at = (doc, dotted) => dotted.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc);

/// A write refused because the document changed since the writer read it.
export class Conflict extends Error {}

export function nextNumber(data) {
  return Object.entries(data.docs)
    .filter(([key]) => key.startsWith('tasks/'))
    .reduce((max, [, doc]) => Math.max(max, Number(doc.no) || 0), Number(data.lastNo) || 0) + 1;
}

/// One change to already-loaded data. `op` is set | update | delete. Returns the stored document (or null).
/// An update body may carry two instructions that run under the lock:
///   $expect { "status": "todo", "claim.by": null }  refuse (Conflict) unless the stored row still has these values
///   $append { "comments": [ {...} ] }               add to the end of these arrays instead of replacing them
export function writeInto(data, op, docPath, body) {
  if (!PATH.test(String(docPath))) throw new Error('Bad document path');
  if (op === 'delete') {
    if (docPath === 'meta/summary') throw new Error('The header of a list stays');
    delete data.docs[docPath];
    return null;
  }
  if (!isObject(body)) throw new Error('The document body must be an object');
  if (JSON.stringify(body).length > 262144) throw new Error('The document is too large');
  checkKeys(body);
  const { $expect: rawExpect, $append: append, $system: system, ...given } = body;
  if (system !== undefined && (!docPath.startsWith('tasks/') || op !== 'update' || !validSystemName(system))) throw new Error('$system names one of a row\'s systems, in an update');
  if (docPath.startsWith('tasks/') && given.systems !== undefined && given.systems !== null && !Array.isArray(given.systems)) {
    throw new Error('systems is a list of system names, for example ["Linux", "Windows"]');
  }
  // A row with systems keeps its status, claim and the rest per system: write them with $system.
  if (docPath.startsWith('tasks/') && op === 'update' && !system && isObject(data.docs[docPath]?.systems)
    && Object.keys(given).some((k) => SYSTEM_KEYS.includes(k)) && !Array.isArray(given.systems) && given.systems !== null) {
    throw new Error('This row has systems: change its state for one system ($system)');
  }
  let rest = given;
  let expect = rawExpect;
  if (system) {
    rest = forSystem(given, data.docs[docPath], system);
    expect = expectFor(rawExpect, system);
  }
  // A list of system names replaces the row's systems (keeping the states of those it keeps).
  const newSystems = docPath.startsWith('tasks/') && (Array.isArray(rest.systems) || rest.systems === null)
    ? normalizeSystems(rest.systems, data.docs[docPath]?.systems, projectSystems(data)) : undefined;
  if (newSystems !== undefined) { rest = { ...rest }; delete rest.systems; }
  if (docPath === 'meta/summary') {
    if ('dispatchLimit' in rest && (!Number.isInteger(rest.dispatchLimit) || rest.dispatchLimit < 1 || rest.dispatchLimit > 8))
      throw new Error('Agent limit must be between one and eight.');
    if ('dispatchPaused' in rest && typeof rest.dispatchPaused !== 'boolean') throw new Error('Invalid pause setting.');
    if ('nonStop' in rest && typeof rest.nonStop !== 'boolean') throw new Error('Non-stop is on or off.');
    if (Object.hasOwn(rest, 'tools')) checkToolsPatch(rest.tools, data.docs['meta/summary']?.tools);
    if (isObject(append) && Object.hasOwn(append, 'tools')) throw new Error('Tools cannot be appended.');
    if (isObject(append) && Object.hasOwn(append, 'release')) throw new Error('A release cannot be appended.');
    if (Object.hasOwn(rest, 'release')) checkRelease(rest.release, data.docs);
    if (Object.hasOwn(rest, 'systems') && rest.systems !== null) checkProjectSystems(rest.systems);
    if (Object.hasOwn(rest, 'charts')) {
      // Flow charts by id; null removes one (or, for charts itself, all of them).
      if (rest.charts !== null && !isObject(rest.charts)) throw new Error('charts is an object of flow charts by id');
      const allowed = Array.isArray(data.docs['meta/summary']?.systems) ? data.docs['meta/summary'].systems : [];
      for (const [id, chart] of Object.entries(rest.charts ?? {})) {
        if (chart === null) continue;
        checkChart(chart, (row) => Object.hasOwn(data.docs, `tasks/${row}`), allowed);
        if (chart.id !== id) throw new Error(`Chart ${id} must have id ${id}`);
      }
      const kept = { ...(op === 'update' ? data.docs['meta/summary']?.charts ?? {} : {}), ...(rest.charts ?? {}) };
      if (Object.values(kept).filter(Boolean).length > MAX_CHARTS) throw new Error(`A board holds up to ${MAX_CHARTS} flow charts`);
    }
    if (Object.hasOwn(rest, 'systems')) {
      const kept = Array.isArray(rest.systems) ? rest.systems : [];
      const used = new Set(Object.values(data.docs).flatMap((d) => (isObject(d?.systems) ? Object.keys(d.systems) : [])));
      const gone = [...used].filter((n) => !kept.includes(n));
      if (gone.length) throw new Error(`Tasks still use ${gone.join(', ')}; take it off those tasks first`);
    }
  }
  if (docPath.startsWith('tasks/')) {
    checkPlan(rest);
    if (isObject(append) && ['deadline','pace','effort'].some(k => Object.hasOwn(append, k))) throw new Error('Planning fields cannot be appended.');
  }
  if (op === 'set') {
    // A new header never loses what the owner decided about tools.
    if (docPath === 'meta/summary' && !Object.hasOwn(rest, 'tools') && data.docs[docPath]?.tools) rest = { ...rest, tools: data.docs[docPath].tools };
    // A new row whose number is already taken (the page numbers from a copy) gets the next free one.
    if (docPath.startsWith('tasks/') && !data.docs[docPath] && rest.no != null
      && Object.entries(data.docs).some(([p, d]) => p.startsWith('tasks/') && Number(d.no) === Number(rest.no) && !d.label && !rest.label)) {
      rest.no = nextNumber(data);
    }
    data.docs[docPath] = rest;
    if (newSystems) rest.systems = newSystems;
    if (docPath.startsWith('tasks/') && Number(rest.no) > (Number(data.lastNo) || 0)) data.lastNo = Number(rest.no);
  } else if (op === 'update') {
    const doc = data.docs[docPath];
    if (!doc) throw new Error(`No document ${docPath} to update`);
    if (isObject(expect)) {
      for (const [key, want] of Object.entries(expect)) {
        const state = system ? doc.systems?.[system] ?? {} : doc;
        if (key === '$unclaimed') {
          if (want && state.claim?.by && Date.parse(state.claim.until) > Date.now()) throw new Conflict('Already claimed');
          continue;
        }
        if (key === '$open') {
          if (want && (state.status === 'done' || state.status === 'dropped')) throw new Conflict(`${docPath} is ${state.status} now${system ? ` on ${system}` : ''}`);
          continue;
        }
        if (JSON.stringify(at(doc, key) ?? null) !== JSON.stringify(want ?? null)) throw new Conflict(`${docPath} changed since it was read (${key} is now ${JSON.stringify(at(doc, key) ?? null)})`);
      }
    }
    if (docPath.startsWith('tasks/') && ['done','dropped'].includes(doc.status)) delete doc.startRequested;
    if (docPath.startsWith('tasks/') && given.ownerAction?.what === 'reopened') reopenAttempt(system ? doc.systems?.[system] ?? {} : doc);
    merge(doc, rest);
    // A shared row that gets systems while a session works on it: the work goes on, on that session's system.
    if (newSystems && !isObject(doc.systems) && doc.claim?.by && Date.parse(doc.claim.until) > Date.now()) {
      const names = Object.keys(newSystems), home = hostSystem(names) ?? names[0];
      if (home) for (const key of SYSTEM_KEYS) if (doc[key] !== undefined) newSystems[home][key] = structuredClone(doc[key]);
    }
    if (newSystems !== undefined) { if (newSystems) doc.systems = newSystems; else delete doc.systems; }
    if (isObject(append)) {
      for (const [key, items] of Object.entries(append)) {
        if (FORBIDDEN.has(key) || !Array.isArray(items)) continue;
        doc[key] = [...(Array.isArray(doc[key]) ? doc[key] : []), ...items];
      }
    }
  } else throw new Error(`Unknown operation ${op}`);
  // Charts set to null are removed, not kept as null (a chart is replaced whole, never merged).
  if (docPath === 'meta/summary' && isObject(data.docs[docPath]?.charts)) {
    const charts = data.docs[docPath].charts;
    for (const [id, chart] of Object.entries(rest.charts ?? {})) if (chart) charts[id] = chart;
    for (const [id, chart] of Object.entries(charts)) if (chart === null) delete charts[id];
    if (!Object.keys(charts).length) delete data.docs[docPath].charts;
  } else if (docPath === 'meta/summary' && data.docs[docPath]?.charts === null) delete data.docs[docPath].charts;
  if (docPath === 'meta/summary') for (const [id, tool] of Object.entries(data.docs[docPath]?.tools ?? {})) if (tool === null) delete data.docs[docPath].tools[id];
  if (docPath.startsWith('tasks/') && data.docs[docPath]) {
    syncSystems(data.docs[docPath]);
    for (const own of Object.values(data.docs[docPath].systems ?? {})) if (['done','dropped'].includes(own.status)) delete own.startRequested;
  }
  if (docPath.startsWith('tasks/') && ['done','dropped'].includes(data.docs[docPath]?.status))
    delete data.docs[docPath].startRequested;
  return data.docs[docPath] ?? null;
}

/// One locked write to the file.
export function write(file, op, docPath, body) {
  if (!PATH.test(String(docPath))) throw new Error('Bad document path');
  return transact(file, (data) => writeInto(data, op, docPath, body));
}

/// Several writes as one, under the lock: all of them land, or (when any is refused) none does.
/// `changes` is [{ op, path, body }]. Returns the stored documents in the same order.
export function writeAll(file, changes) {
  return transact(file, (data) => changes.map((change) => writeInto(data, change.op, change.path, change.body)));
}

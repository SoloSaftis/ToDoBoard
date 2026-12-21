#!/usr/bin/env node
// The ToDoBoard benchmark: which way of working gets small coding tasks done fastest and best.
//
//   node bench/bench.mjs setup <run-dir> --variant bare|full     a fresh workspace and board for one run
//   node bench/bench.mjs reference <run-dir>                     put the reference solutions in (checks the scorer)
//   node bench/bench.mjs score <run-dir> [--label "<strategy>"]  hidden tests + speed from the board; adds a line to bench/results.jsonl
//
// A run directory holds:
//   workspace/specs/<task>.md     what to build (both variants)
//   workspace/tests/<task>.test.mjs  a few visible cases, the row's verify command (variant "full" only)
//   workspace/src/                where the agents write their solutions
//   projects.json, list.json      the run's own registry and board (key "bench"); agents use bin/todo.mjs
//                                 with TODO_REGISTRY pointing at projects.json
// Variant "bare" gives each row a title and the spec only; "full" adds acceptance checks, a
// verify command and the files, as the README's "Writing a good row" advises.
// Quality is the share of hidden cases passed; speed comes from the board itself: the first
// claim to the last finish, and each row's claim-to-finish time.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TASKS } from './tasks.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const RESULTS = path.join(HERE, 'results.jsonl');
const slash = (p) => p.split(path.sep).join('/');

/// Run cases against a loaded module. Returns { passed, total, failures[] }.
export function runCases(mod, task, cases) {
  const failures = [];
  for (const c of cases) {
    const fn = mod?.[c.fn ?? task.fn];
    const name = `${c.fn ?? task.fn}(${c.cycle ? '<cycle>' : (c.args ?? []).map((a) => JSON.stringify(a)).join(', ')})`;
    try {
      if (typeof fn !== 'function') throw new Error(`no export ${c.fn ?? task.fn}`);
      let args = c.args;
      if (c.cycle) { const a = { x: null }; a.x = a; const b = { x: null }; b.x = b; args = [a, b]; }
      if (c.args?.some((v) => v instanceof Date)) args = c.args.map((v) => (v instanceof Date ? new Date(v.getTime()) : v));
      let got; let threw = false;
      try { got = fn(...args); } catch { threw = true; }
      if (c.throws) { if (!threw) failures.push(`${name} should throw, gave ${JSON.stringify(got)}`); continue; }
      if (threw) { failures.push(`${name} threw`); continue; }
      if (JSON.stringify(got) !== JSON.stringify(c.out)) failures.push(`${name} gave ${JSON.stringify(got)}, expected ${JSON.stringify(c.out)}`);
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
    }
  }
  return { passed: cases.length - failures.length, total: cases.length, failures };
}

function visibleTest(task) {
  return `// Visible cases for ${task.id}: a few of the checks; the scorer has more.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as mod from '../src/${task.id}.mjs';

const cases = ${JSON.stringify(task.visible.map((c) => ({ ...c, fn: c.fn ?? task.fn })), null, 1)};
for (const c of cases) {
  test(\`\${c.fn}(\${c.args.map((a) => JSON.stringify(a)).join(', ')})\`, () => {
    if (c.throws) assert.throws(() => mod[c.fn](...c.args));
    else assert.deepEqual(mod[c.fn](...c.args), c.out);
  });
}
`;
}

function setup(dir, variant) {
  if (!['bare', 'full'].includes(variant)) throw new Error('--variant bare or full');
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw new Error(`${dir} is not empty; use a new run directory`);
  const ws = path.join(dir, 'workspace');
  for (const d of ['specs', 'src', 'tests']) fs.mkdirSync(path.join(ws, d), { recursive: true });
  fs.writeFileSync(path.join(ws, 'package.json'), '{ "type": "module", "private": true }\n');
  const docs = { 'meta/summary': { updatedAt: new Date().toISOString(), now: `Benchmark run, variant ${variant}`, run: { active: false } } };
  TASKS.forEach((task, i) => {
    fs.writeFileSync(path.join(ws, 'specs', `${task.id}.md`), `# ${task.title}\n\n${task.spec}\n`);
    const row = { no: i + 1, section: 'Now', sectionOrder: 1, order: i + 1, status: 'todo', title: task.title,
      note: `Spec: specs/${task.id}.md. Write src/${task.id}.mjs.`, createdAt: new Date().toISOString() };
    if (variant === 'full') {
      fs.writeFileSync(path.join(ws, 'tests', `${task.id}.test.mjs`), visibleTest(task));
      row.acceptance = task.spec.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(2));
      row.verify = `node --test tests/${task.id}.test.mjs`;
      row.files = [`src/${task.id}.mjs`];
    }
    docs[`tasks/${task.id}`] = row;
  });
  fs.writeFileSync(path.join(dir, 'list.json'), `${JSON.stringify({ docs, lastNo: TASKS.length }, null, 1)}\n`);
  fs.writeFileSync(path.join(dir, 'projects.json'), `${JSON.stringify({ port: 47699, rules: 'off', projects: [{ key: 'bench', label: 'Benchmark', match: 'zz-bench-zz', file: slash(path.join(dir, 'list.json')) }] }, null, 1)}\n`);
  fs.writeFileSync(path.join(dir, 'variant'), variant);
  console.log(`Run ready: ${TASKS.length} rows, variant ${variant}
Workspace: ${slash(ws)}
Board:     TODO_REGISTRY="${slash(path.join(dir, 'projects.json'))}" node "${slash(path.join(HERE, '..', 'bin', 'todo.mjs'))}" bench list`);
}

function reference(dir) {
  for (const task of TASKS) fs.copyFileSync(path.join(HERE, 'reference', `${task.id}.mjs`), path.join(dir, 'workspace', 'src', `${task.id}.mjs`));
  console.log(`reference solutions copied into ${slash(path.join(dir, 'workspace', 'src'))}`);
}

const minutes = (ms) => Math.round(ms / 600) / 100;

export async function score(dir) {
  const quality = [];
  for (const task of TASKS) {
    const file = path.join(dir, 'workspace', 'src', `${task.id}.mjs`);
    let mod = null; let loadError = null;
    if (fs.existsSync(file)) {
      try { mod = await import(`${pathToFileURL(file).href}?t=${Date.now()}`); } catch (error) { loadError = error.message; }
    }
    const result = runCases(mod, task, task.hidden);
    quality.push({ task: task.id, ...result, ...(loadError ? { loadError } : {}), ...(mod ? {} : { missing: !loadError }) });
  }
  const board = JSON.parse(fs.readFileSync(path.join(dir, 'list.json'), 'utf8')).docs;
  const rows = TASKS.map((t) => ({ id: t.id, ...board[`tasks/${t.id}`] }));
  const firstClaim = (row) => (row.log ?? []).find((l) => /^claimed/.test(l.text) || l.text === 'claimed')?.at ?? row.startedAt;
  const starts = rows.map(firstClaim).filter(Boolean).map(Date.parse);
  const ends = rows.map((r) => r.doneAt).filter(Boolean).map(Date.parse);
  const cycles = rows.filter((r) => r.doneAt && firstClaim(r)).map((r) => Date.parse(r.doneAt) - Date.parse(firstClaim(r)));
  const passed = quality.reduce((n, q) => n + q.passed, 0);
  const total = quality.reduce((n, q) => n + q.total, 0);
  return {
    variant: fs.existsSync(path.join(dir, 'variant')) ? fs.readFileSync(path.join(dir, 'variant'), 'utf8').trim() : null,
    quality: Math.round((1000 * passed) / total) / 10,
    passed, total,
    perfectTasks: quality.filter((q) => q.passed === q.total).length,
    rowsDone: rows.filter((r) => r.status === 'done').length,
    rowsWithEvidence: rows.filter((r) => r.evidence).length,
    sessions: [...new Set(rows.map((r) => r.doneBy).filter(Boolean))].length,
    wallMinutes: starts.length && ends.length ? minutes(Math.max(...ends) - Math.min(...starts)) : null,
    meanRowMinutes: cycles.length ? minutes(cycles.reduce((a, b) => a + b, 0) / cycles.length) : null,
    tasks: quality.map((q) => ({ task: q.task, passed: q.passed, total: q.total, failures: q.failures.slice(0, 3), ...(q.loadError ? { loadError: q.loadError } : {}) })),
  };
}

async function main() {
  const [command, dir] = process.argv.slice(2);
  const value = (name) => { const i = process.argv.indexOf(`--${name}`); return i >= 0 ? process.argv[i + 1] : undefined; };
  if (!dir) throw new Error('Usage: bench.mjs setup|reference|score <run-dir> ...');
  if (command === 'setup') return setup(path.resolve(dir), value('variant') ?? 'full');
  if (command === 'reference') return reference(path.resolve(dir));
  if (command === 'score') {
    const result = { at: new Date().toISOString(), label: value('label') ?? null, ...(await score(path.resolve(dir))) };
    if (value('label')) fs.appendFileSync(RESULTS, `${JSON.stringify({ ...result, tasks: undefined })}\n`);
    console.log(JSON.stringify(result, null, 1));
    return undefined;
  }
  throw new Error(`Unknown command ${command}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exit(1); });
}

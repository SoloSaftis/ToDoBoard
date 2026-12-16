// The benchmark must be fair: every reference solution passes every hidden and visible case,
// a run directory sets up as described, and the scorer reads quality and speed correctly.
// Run: node --test tests/
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { runCases, score } from '../bench/bench.mjs';
import { TASKS } from '../bench/tasks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BENCH = path.join(ROOT, 'bench', 'bench.mjs');
const CLI = path.join(ROOT, 'bin', 'todo.mjs');

test('bench: every reference solution passes every case, and the cases are distinct and fair', async () => {
  assert.equal(TASKS.length, 8);
  for (const task of TASKS) {
    const mod = await import(pathToFileURL(path.join(ROOT, 'bench', 'reference', `${task.id}.mjs`)).href);
    for (const cases of [task.hidden, task.visible]) {
      const result = runCases(mod, task, cases);
      assert.deepEqual(result.failures, [], task.id);
    }
    assert.ok(task.hidden.length >= 8, `${task.id} needs at least 8 hidden cases`);
    if (/throw/.test(task.spec)) assert.ok(task.hidden.some((c) => c.throws), `${task.id} should check an error case`);
    assert.match(task.spec, new RegExp(`src/${task.id}\\.mjs`));
  }
});

test('bench: a wrong solution scores lower, and a missing one scores zero', () => {
  const task = TASKS.find((t) => t.id === 'slugify');
  const naive = { slugify: (s) => s.toLowerCase().replace(/ /g, '-') };
  const result = runCases(naive, task, task.hidden);
  assert.ok(result.passed > 0 && result.passed < result.total);
  assert.equal(runCases(null, task, task.hidden).passed, 0);
});

test('bench: setup, work through the board, score', async () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'todoboard-bench-')), 'run');
  execFileSync(process.execPath, [BENCH, 'setup', dir, '--variant', 'full'], { encoding: 'utf8' });
  assert.ok(fs.existsSync(path.join(dir, 'workspace', 'tests', 'roman.test.mjs')));
  const env = { ...process.env, TODO_REGISTRY: path.join(dir, 'projects.json') };
  const todo = (...args) => execFileSync(process.execPath, [CLI, 'bench', ...args], { env, encoding: 'utf8' }).trim();
  assert.match(todo('next', '--by', 'w1', '--claim'), /Done when:[\s\S]*Verify: node --test tests\/slugify\.test\.mjs/);
  execFileSync(process.execPath, [BENCH, 'reference', dir], { encoding: 'utf8' });
  // The visible test passes against the reference, from inside the workspace.
  execFileSync(process.execPath, ['--test', 'tests/slugify.test.mjs'], { cwd: path.join(dir, 'workspace'), encoding: 'utf8' });
  todo('finish', 'slugify', '--by', 'w1', '--evidence', 'node --test tests/slugify.test.mjs: 2 pass, 0 fail');
  const result = await score(dir);
  assert.equal(result.quality, 100);
  assert.equal(result.rowsDone, 1);
  assert.equal(result.rowsWithEvidence, 1);
  assert.equal(result.variant, 'full');
  assert.ok(result.wallMinutes >= 0);
  // A bare run has no visible tests and no acceptance on its rows.
  const bare = path.join(path.dirname(dir), 'bare');
  execFileSync(process.execPath, [BENCH, 'setup', bare, '--variant', 'bare'], { encoding: 'utf8' });
  assert.deepEqual(fs.readdirSync(path.join(bare, 'workspace', 'tests')), []);
  assert.equal(JSON.parse(fs.readFileSync(path.join(bare, 'list.json'), 'utf8')).docs['tasks/csv'].acceptance, undefined);
  assert.equal((await score(bare)).quality, 0);
});

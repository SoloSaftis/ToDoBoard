// A board made with ToDoBoard 2.0.0 (board-2.0.0.json, written by that version's own command line and page) opens
// here with everything in it. Looking changes nothing; working adds to the task that is worked on.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from '../test-support/port.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-old-')), list = path.join(dir, 'todo.json'), port = await freePort();
fs.copyFileSync(new URL('board-2.0.0.json', import.meta.url), list); fs.writeFileSync(path.join(dir, 'projects.json'), JSON.stringify({ port, projects: [{ key: 'bakery', label: 'Crumb bakery', match: 'crumb', file: list }] }));
const env = { ...process.env, HOME: dir, TODO_REGISTRY: path.join(dir, 'projects.json'), TODO_SMIA: path.join(dir, 'settings'), TODO_PORT: '', TODO_SYSTEM: '' };
const todo = (...a) => execFileSync(process.execPath, [path.join(ROOT, 'bin/todo.mjs'), 'bakery', ...a], { env, encoding: 'utf8' }), docs = () => JSON.parse(fs.readFileSync(list, 'utf8')).docs, was = docs();
after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('opening, listing and reading an old board changes not one sign in its file', async () => {
  const before = fs.readFileSync(list), p = spawn(process.execPath, [path.join(ROOT, 'server/server.mjs')], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise((r) => { p.stdout.once('data', r); }); assert.equal((await fetch(`http://127.0.0.1:${port}/bakery`)).status, 200);
    assert.deepEqual((await (await fetch(`http://127.0.0.1:${port}/api/bakery/state`)).json()).docs, was);
  } finally { p.kill(); }
  const all = todo('list', '--all'); for (const d of Object.values(was)) if (d.no) assert.ok(all.includes(d.title), d.title);
  const inbox = todo('inbox'); for (const words of ['Bread for the dog', 'button larger', '"Electric"', 'now dropped']) assert.ok(inbox.includes(words), words);
  assert.match(todo('chart', 'opening'), /100%.*Prices/); assert.deepEqual(fs.readFileSync(list), before);
});

test('work goes on where it was: only the task that is worked on changes, and nothing in it is lost', () => {
  assert.match(todo('say', '--by', 'cy', 'start #001'), /button larger/); todo('say', '--by', 'cy', 'step 2 done');
  assert.match(todo('say', '--by', 'cy', 'done: node --test, 41 pass, 0 fail'), /finished|done/i);
  const now = docs(), row = now['tasks/order-page'], old = was['tasks/order-page']; assert.deepEqual(Object.keys(now).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(was[k])), ['tasks/order-page']);
  assert.equal(row.status, 'done'); for (const k of Object.keys(old)) assert.ok(k in row || k === 'claim', k);
  assert.deepEqual(row.log.slice(0, old.log.length), old.log); assert.equal(row.comments[0].text, old.comments[0].text); assert.equal(row.note, old.note);
  assert.equal(row.review.state, 'waiting'); assert.equal(now['tasks/prices'].review, undefined, 'finished before there were reviews: it stays done, and says none');
});

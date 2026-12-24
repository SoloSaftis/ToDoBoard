// The page at /: the projects of this computer, and how to begin when there is none.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { board } from '../test-support/board.mjs';
import { freePort } from '../test-support/port.mjs';
import { say, startPage } from '../server/start-page.mjs';

const root = fileURLToPath(new URL('../', import.meta.url)), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'start-page-')); test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const seen = (page) => page.replace(/<(script|style)[^]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const list = (key, label, tasks) => { const file = path.join(dir, key + '.json'); fs.writeFileSync(file, JSON.stringify({ version: 1, docs: Object.fromEntries(tasks.map((t, i) => [`tasks/t${i}`, { title: 'T' + i, no: i + 1, section: 'Now', status: 'todo', ...t }])) })); return { key, label, file }; };

test('a card for each project says what is open, what waits for the owner and when it was last used, the newest first', () => {
  const at = (min) => new Date(Date.now() - min * 60000).toISOString(), work = { status: 'in_progress', claim: { by: 'kit', at: at(5), until: at(-60) }, log: [{ by: 'kit', at: at(1), text: 'Half' }] };
  const bread = list('bread', 'Bread & <b>butter</b>', [{}, work, { ...work, decision: { question: 'Gas or wood?', from: 'kit' } }, { status: 'done' }, { status: 'dropped' }]), old = list('old', 'Old', [{ status: 'done' }]), empty = list('empty', 'Empty', []);
  fs.utimesSync(old.file, new Date(), new Date(Date.now() - 3 * 864e5)); fs.utimesSync(empty.file, new Date(), new Date(Date.now() - 36e5));
  const page = startPage('ToDoBoard', [old, empty, bread, { key: 'gone', label: 'Gone', file: path.join(dir, 'gone.json') }], { links: '<a href="/guide">Guide</a>', first: 'BEGIN' }), text = seen(page);
  assert.match(text, /4 projects on this computer · 1 task waits for you/); assert.match(text, /1 for you 3 open · 1 at work 1 of 4 done · Last change just now/); assert.match(text, /Every task is done 1 of 1 done · Last change 3 days ago/); assert.match(text, /No tasks yet Last change 1 h ago/); assert.match(text, /Gone Its list is not there yet, or was moved\./);
  assert.ok(!page.includes('<b>butter')); assert.ok(page.includes('Bread &amp; &lt;b&gt;butter')); assert.deepEqual([...page.matchAll(/class="project" href="\/(\w+)"/g)].map((m) => m[1]), ['bread', 'empty', 'old', 'gone']); assert.doesNotMatch(text, /BEGIN/);
});

test('without a project: what this is, how to begin and where to read more, in the board\'s colours', () => {
  const page = startPage('ToDoBoard', [], { first: 'BEGIN', links: '<a href="/guide">Guide</a>', more: 'MORE' }); assert.match(seen(page), /One to-do list for you and your AI agents.*BEGIN.*Guide/); assert.doesNotMatch(seen(page), /MORE|projects on/);
  assert.match(page, /--bg: #f7f7f2/); assert.match(page, /prefers-color-scheme: dark/); assert.match(page, /<script id="board-theme">/); for (const n of ['system', 'light', 'dark']) assert.match(page, new RegExp(`id="theme-${n}"`)); assert.match(page, /<link rel="icon"/); assert.doesNotMatch(page, /src="https?:/);
  const plain = say('Updated', '<p>x</p>', true); assert.doesNotMatch(plain, /<script/); assert.match(plain, /--bg: #17211e/);
});

test('a damaged list says so on its own board, and is left as it is; without a label a project has its folder\'s name', async (t) => {
  const home = path.join(dir, 'damaged'), file = path.join(home, 'My Bakery/.todo/todo.json'), port = await freePort(); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, '{"docs": {'); fs.writeFileSync(path.join(home, 'projects.json'), JSON.stringify({ port, projects: [{ key: 'bakery', file }] }));
  const p = spawn(process.execPath, [path.join(root, 'server/server.mjs')], { env: { ...process.env, HOME: home, TODO_SMIA: path.join(home, 'smia'), TODO_REGISTRY: path.join(home, 'projects.json'), TODO_PORT: String(port) }, stdio: ['ignore', 'pipe', 'ignore'] }); t.after(() => p.kill()); await once(p.stdout, 'data');
  const r = await fetch(`http://127.0.0.1:${port}/api/bakery/state`); assert.equal(r.status, 422); const words = await r.text(); assert.match(words, /is damaged, so nothing is shown and nothing is written to it: .*todo\.json/); assert.equal(fs.readFileSync(file, 'utf8'), '{"docs": {');
  assert.match(await (await fetch(`http://127.0.0.1:${port}/bakery`)).text(), /<title>My Bakery/);
  const { get, window, tick, send } = await board(); send([]); window.todoSync = { online: false }; window.todoBroken = words; tick(); assert.equal(get('sync-bad').hidden, false); assert.equal(get('sync-bad').textContent, words);
  // No empty room above a list that was never read. With tasks on the page it stays, and it comes back when the file is whole.
  assert.ok(!get('studio').hidden, 'what was read before is still shown'); const first = await board(); first.window.todoSync = { online: false }; first.window.todoBroken = words; first.second(); assert.equal(first.get('studio').hidden, true); assert.equal(first.get('room-toggle').hidden, true);
  first.window.todoBroken = ''; first.send([]); first.second(); assert.equal(first.get('studio').hidden, false); assert.equal(first.get('room-toggle').hidden, false);
});

test('a project is registered by its folder alone; another one of that name is not replaced', () => {
  const env = { ...process.env, TODO_REGISTRY: path.join(dir, 'projects.json'), TODO_SMIA: path.join(dir, 'own') }, todo = (...a) => spawnSync(process.execPath, ['bin/todo.mjs', 'register', ...a], { cwd: root, env, encoding: 'utf8' }), projects = () => JSON.parse(fs.readFileSync(env.TODO_REGISTRY, 'utf8')).projects;
  const mine = path.join(dir, 'My App (2)'), other = path.join(dir, 'x', 'My App 2'); fs.mkdirSync(mine); fs.mkdirSync(other, { recursive: true });
  const r = todo(mine); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /my-app-2 registered: http/); const [p] = projects(); assert.deepEqual([p.key, p.label, p.file], ['my-app-2', 'My App (2)', path.join(mine, '.todo/todo.json').split(path.sep).join('/')]); assert.ok(new RegExp(p.match, 'i').test(mine)); assert.ok(fs.existsSync(p.file));
  assert.equal(todo(mine).status, 0); assert.equal(projects().length, 1); assert.match(todo(other).stdout, /my-app-2-2 registered/); assert.deepEqual(projects().map((x) => x.label), ['My App (2)', 'My App 2']); assert.match(todo(path.join(dir, 'nothing')).stderr, /There is no folder/);
  assert.match(execFileSync(process.execPath, ['bin/todo.mjs', 'projects'], { cwd: root, env, encoding: 'utf8' }), /My App/);
});

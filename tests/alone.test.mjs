// ToDoBoard as a program of its own: what its server answers, and that old and new never run mixed after an update.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from '../test-support/port.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-alone-'));
const running = new Set(); after(() => { for (const p of running) p.kill(); fs.rmSync(dir, { recursive: true, force: true }); });
/// A copy of the program with one board, started; answers its address.
async function start(name, root) {
  const home = path.join(dir, `${name}-home`), port = await freePort(); fs.mkdirSync(home, { recursive: true });
  fs.writeFileSync(path.join(home, 'list.json'), JSON.stringify({ docs: { 'meta/summary': { title: 'Bakery' }, 'tasks/a': { title: 'Bake bread', status: 'todo', no: 1 } } }));
  fs.writeFileSync(path.join(home, 'projects.json'), JSON.stringify({ port, projects: [{ key: 'bakery', label: 'Bakery', match: 'zz', file: path.join(home, 'list.json') }] }));
  const p = spawn(process.execPath, [path.join(root, 'server/server.mjs')], { env: { ...process.env, HOME: home, TODO_REGISTRY: path.join(home, 'projects.json'), TODO_SMIA: path.join(home, 'settings'), TODO_PORT: '' }, stdio: ['ignore', 'pipe', 'inherit'] }); running.add(p);
  await new Promise((r, no) => { p.stdout.once('data', r); p.once('exit', () => no(new Error('it stopped'))); }); return `http://127.0.0.1:${port}`;
}
const copy = (name) => { const to = path.join(dir, name); for (const f of ['server', 'board', 'knowledge', 'addon', 'mcp', 'bin']) fs.cpSync(path.join(ROOT, f), path.join(to, f), { recursive: true }); return to; };

test('the board is there with all of its own files, and nothing it asks for is missing', async () => {
  const at = await start('whole', ROOT), r = await fetch(`${at}/bakery`), page = await r.text(); assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'no-store', 'a browser keeps nothing, so page and scripts are always of one version');
  const asked = [...page.matchAll(/["'(](\/app\/[\w.-]+)/g)].map((m) => m[1]); assert.ok(asked.length >= 9, asked.join());
  for (const f of asked) { const x = await fetch(at + f); assert.equal(x.status, 200, f); assert.equal(x.headers.get('cache-control'), 'no-store', f); }
  assert.doesNotMatch(page, /(?:src|href)="https?:/, 'nothing from the internet');
  assert.match(page, /<script>window\.todoAlone = true;<\/script>/, 'the board knows that there is no Smia to lead to');
});

test('the start page says how to add a project; an unknown name and old addresses get a proper answer', async () => {
  const at = await start('door', ROOT), home = await (await fetch(at)).text(); assert.match(home, /href="\/bakery"/); assert.match(home, /todo\.mjs register/); assert.match(home, /1 open/); assert.match(home, /Last change/); assert.match(home, /href="https:\/\/github\.com\/SoloSaftis\/ToDoBoard\/blob\/main\/docs\/guide\.md"/);
  assert.doesNotMatch(home.replace(/<script[^]*?<\/script>/g, '').replace(/<style>[^]*?<\/style>/g, ''), /smia|\/app/i, 'no other program is named'); for (const [, f] of home.matchAll(/src="(\/[^"]+)"/g)) assert.equal((await fetch(at + f)).status, 200, f);
  const none = await fetch(`${at}/nothing`); assert.equal(none.status, 404); assert.match(await none.text(), /There is no board here/);
  const icon = await fetch(`${at}/favicon.ico`); assert.equal(icon.status, 200); assert.equal(icon.headers.get('content-type'), 'image/png');
  const old = await fetch(`${at}/app`, { redirect: 'manual' }); assert.equal(old.status, 302); assert.equal(old.headers.get('location'), '/');
  assert.deepEqual(await (await fetch(`${at}/api/look`)).json(), { desktop: '' });
});

test('after an update the running program says so instead of showing a new page on old code, and works again once restarted', async () => {
  const root = copy('updated'), at = await start('updated', root); assert.equal((await fetch(`${at}/bakery`)).status, 200);
  fs.appendFileSync(path.join(root, 'server/lists.mjs'), '\n// a newer version\n');
  const r = await fetch(`${at}/bakery`), text = await r.text(); assert.equal(r.status, 503); assert.match(text, /ToDoBoard was updated/); assert.match(text, /node server\/server\.mjs/); assert.doesNotMatch(text, /<script/);
  assert.equal((await fetch(await start('again', root) + '/bakery')).status, 200);
});

test('a page whose scripts are not there says what to do: the server of 2.0.0 reads the new page from disk', () => {
  const page = fs.readFileSync(path.join(ROOT, 'server/page.html'), 'utf8'), [, code] = page.match(/<script id="fits">([^]*?)<\/script>/); assert.ok(page.indexOf('id="fits"') < page.indexOf('\n<script>\n'));
  const run = (window) => { const board = { style: {} }, says = { hidden: true }; new Function('window', 'document', code)(window, { querySelector: () => board, getElementById: () => says }); return [board.style.display, says.hidden]; };
  assert.deepEqual(run({ smiaTurn() {} }), [undefined, true]); assert.deepEqual(run({}), ['none', false]);
});

// How the board's server stops, and what the window around it may add to that (server/board-server.mjs, `around`).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';

test('while it stops nothing new begins, but for what is let through, and it waits as long as it is asked to', { skip: process.platform === 'win32' && 'no signals there' }, async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stopping-test-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const probe = createServer().listen(0, '127.0.0.1'); await once(probe, 'listening'); const { port } = probe.address(); await new Promise((r) => { probe.close(r); });
  fs.writeFileSync(path.join(dir, 'todo.json'), JSON.stringify({ version: 1, docs: { 'meta/summary': {} } })); fs.writeFileSync(path.join(dir, 'projects.json'), JSON.stringify({ port, projects: [{ key: 'bread', label: 'Bread', match: 'bread', file: path.join(dir, 'todo.json') }] }));
  const code = `import { NEXT, send, serveBoards } from ${JSON.stringify(new URL('../server/board-server.mjs', import.meta.url).href)};
    let done; const over = new Promise((r) => { done = r; });
    serveBoards({ project: (req, res, url, parts) => (parts[2] === 'app' ? (send(res, 200, 'saved'), done()) : NEXT), whileLeaving: (parts) => parts[2] === 'app',
      atSignal: (signal, leaving) => console.log(signal, leaving), leave: async (agreed) => { console.log('agreed', agreed); await over; await new Promise((r) => setTimeout(r, 200)); console.log('all saved'); } });`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TODO_HOME: dir, TODO_REGISTRY: path.join(dir, 'projects.json'), TODO_PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] }); t.after(() => child.kill('SIGKILL'));
  let said = ''; child.stdout.setEncoding('utf8').on('data', (d) => { said += d; }); const until = async (words) => { for (let n = 0; n < 1000 && !said.includes(words); n++) await new Promise((r) => { setTimeout(r, 20); }); assert.ok(said.includes(words), said); };
  const at = `http://127.0.0.1:${port}/api/bread`, ask = (what, method = 'POST') => fetch(`${at}/${what}`, { method, headers: { 'x-todo': '1', origin: `http://127.0.0.1:${port}` }, ...(method === 'POST' ? { body: '{}' } : {}) });
  await until('to-do lists on'); const exit = once(child, 'exit'); child.kill('SIGINT'); await until('agreed false'); assert.match(said, /SIGINT false/, 'a signal is not taken for the owner\'s yes'); child.kill('SIGINT'); await until('SIGINT true');
  const no = await ask('write'); assert.equal(no.status, 503); assert.match((await no.json()).error, /is stopping\. Try again when it is back\./); assert.equal((await ask('state', 'GET')).status, 200, 'reading goes on');
  assert.equal(await (await ask('app')).text(), 'saved'); assert.equal((await exit)[0], 0); assert.match(said, /all saved/);
});

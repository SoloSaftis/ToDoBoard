// TODO_HOME: one setting keeps a separate copy of Smia away from the everyday one.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homeSettings, usualPort } from '../server/home.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-'));
// The port follows from the folder's name, so take a name whose port nobody else uses just now.
const free = (port) => new Promise((r) => { const s = net.createServer().once('error', () => r(false)).listen(port, '127.0.0.1', () => s.close(() => r(true))); });
let home = path.join(dir, 'try'); for (let i = 2; !(await free(usualPort({ TODO_HOME: home }))); i++) home = path.join(dir, 'try' + i);
after(() => fs.rmSync(dir, { recursive: true, force: true }));
const env = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('TODO_'))), TODO_HOME: home, SHELL: '/bin/sh', HISTFILE: '/dev/null' };

test('everything of a separate copy lies in its folder, and a setting given by itself wins', () => {
  assert.deepEqual(homeSettings({}), {}); assert.equal(usualPort({}), 47615); assert.throws(() => homeSettings({ TODO_HOME: 'try' }), /whole path/);
  const s = homeSettings({ TODO_HOME: home, TODO_CHATS: '/elsewhere' }); assert.ok(!('TODO_CHATS' in s)); for (const v of Object.values(s)) assert.ok(v.startsWith(home + path.sep), v);
  const port = usualPort({ TODO_HOME: home }); assert.equal(port, usualPort({ TODO_HOME: `${home}/` })); assert.ok(port >= 47800 && port < 48800);
  const code = `const S = ${JSON.stringify(pathToFileURL(path.join(root, 'server') + path.sep).href)}; const m = async (n) => import(S + n); const out = [(await m('store.mjs')).REGISTRY, (await m('settings.mjs')).smiaFolder(), (await m('context.mjs')).personalFolder()]; console.log(JSON.stringify(out)); process.exit();`;
  for (const p of JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', code], { env, encoding: 'utf8' }))) assert.ok(p.startsWith(home + path.sep), p);
});

test('a separate copy starts from nothing, takes a project and answers on its own port', { timeout: 20000 }, async () => {
  const todo = (...a) => execFileSync(process.execPath, [path.join(root, 'bin/todo.mjs'), ...a], { env, encoding: 'utf8' }), list = path.join(dir, 'app/.todo/todo.json'), port = usualPort({ TODO_HOME: home }), before = fs.existsSync(path.join(root, 'projects.json'));
  todo('register', 'app', '--label', 'App', '--match', 'zz', '--file', list); assert.equal(JSON.parse(fs.readFileSync(path.join(home, 'projects.json'), 'utf8')).port, port); assert.equal(fs.existsSync(path.join(root, 'projects.json')), before);
  const s = spawn(process.execPath, [path.join(root, 'server/server.mjs')], { env, stdio: ['ignore', 'pipe', 'inherit'] });
  try { const said = await new Promise((r, no) => { s.stdout.setEncoding('utf8').on('data', r); s.on('exit', () => no(new Error('it stopped'))); }); assert.ok(said.includes(String(port)), said); const boards = await (await fetch(`http://127.0.0.1:${port}/api/smia/settings`).catch(() => fetch(`http://127.0.0.1:${port}/`))).text(); assert.ok(boards.length > 0); } finally { s.kill(); }
});

test('a separate copy never puts a login service in the place of the everyday one', { skip: process.platform !== 'linux' && 'login services need Linux' }, () => {
  // The name is one that is refused anyway, so this can never set anything up.
  const code = `const { install } = await import(${JSON.stringify(pathToFileURL(path.join(root, 'bin/codex-service.mjs')).href)}); try { install('--codex', 'NOT A KEY'); } catch (e) { console.log(e.message); }`;
  assert.match(execFileSync(process.execPath, ['--input-type=module', '-e', code], { env, encoding: 'utf8' }), /separate copy/);
});

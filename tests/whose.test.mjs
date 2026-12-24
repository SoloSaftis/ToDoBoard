// Which project a folder belongs to (server/whose.mjs): an agent must never land on another project's board.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { keyFor, labelOf, whose } from '../server/whose.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), linux = { platform: 'linux', real: () => null, worktree: () => null }, windows = { ...linux, platform: 'win32' };
const keys = (projects, folder, sys = linux) => whose(projects, folder, sys).map((p) => p.key).join(' ');
const at = (key, folder, more) => ({ key, folder, file: `${folder}/.todo/todo.json`, ...more }), old = (key, match, file = `/lists/${key}.json`) => ({ key, match, file });

test('a project is its whole folder: a longer name is another one, and the deepest folder wins', () => {
  const all = [at('shop', '/w/shop'), at('shop-api', '/w/shop-api'), at('till', '/w/shop/till')];
  for (const [folder, key] of [['/w/shop', 'shop'], ['/w/shop/src/a', 'shop'], ['/w/shop-api/src', 'shop-api'], ['/w/shop/till/x', 'till'], ['/w/shop/tills', 'shop'], ['/w/my-shop', ''], ['/w', ''], ['/other/shop', ''], ['/w/Shop', '']]) assert.equal(keys(all, folder), key, folder);
  assert.equal(keys([at('all', '/'), at('shop', '/w/shop')], '/w/x'), 'all');
});
test('two folders with one name are two projects; the same folder twice is named, not guessed', () => {
  const all = [at('shop', '/a/shop'), at('shop-2', '/b/shop')]; assert.equal(keys(all, '/a/shop/src'), 'shop'); assert.equal(keys(all, '/b/shop'), 'shop-2'); assert.equal(keys(all, '/c/shop'), '');
  assert.equal(keys([at('one', '/w/x'), at('two', '/w/x')], '/w/x/src'), 'one two');
});
test('what an older projects.json says goes on working: a plain name as a whole folder, a pattern as it was', () => {
  const names = [old('shop', 'shop'), old('app', 'my\\.app')];
  for (const [folder, key] of [['/x/shop', 'shop'], ['/x/shop/src', 'shop'], ['/x/my-shop', ''], ['/x/shop-api', ''], ['/x/my.app/a', 'app'], ['/x/myxapp', '']]) assert.equal(keys(names, folder), key, folder);
  assert.equal(keys([old('shop', 'shop'), old('api', 'api')], '/x/shop/api'), 'api', 'the deepest name'); assert.equal(keys([old('a', 'shop'), old('b', 'shop')], '/x/shop'), 'a b');
  assert.equal(keys([old('n', 'kit/notes$'), old('s', '^/x/s([\\\\/]|$)')], '/x/kit/notes'), 'n'); assert.equal(keys([old('n', 'kit/notes$')], '/x/kit/notes/deeper'), ''); assert.equal(keys([old('s', '^/x/s([\\\\/]|$)')], '/x/s/src'), 's'); assert.equal(keys([old('all', '.')], '/x/y'), 'all'); assert.equal(keys([old('bad', '(')], '/x'), '');
  assert.equal(keys([old('p', '/x/y')], '/x/y/z'), 'p'); assert.equal(keys([old('p', '/x/y')], '/x/yz'), '');
  // Where its list lies says which folder is meant, also when the name is only a part of it or written otherwise.
  const known = old('study', 'the-study', '/n/the-study-2026/.todo/todo.json'); assert.equal(keys([known], '/n/the-study-2026/a'), 'study');
  assert.equal(keys([old('notes', 'kit/notes$', '/x/kit/notes/.todo/todo.json')], '/x/kit/notes/deeper'), '', 'a pattern that means only the folder itself still does'); const made = '^[\\\\/]b[\\\\/]shop([\\\\/]|$)'; assert.equal(keys([old('shop', 'shop', '/a/shop/.todo/todo.json'), old('shop-2', made, '/b/shop/.todo/todo.json')], '/b/shop/src'), 'shop-2', 'as Smia wrote it before 3.0');
  assert.equal(keys([old('shop', 'shop', '/a/shop/.todo/todo.json'), at('shop-2', '/b/shop')], '/b/shop'), 'shop-2', 'a whole path says more than a name');
});
test('on Windows \\ and / are one, and case makes no difference; on Linux it does', () => {
  const all = [at('shop', 'C:/Work/Shop'), at('api', 'C:/Work/Shop-API')];
  for (const [folder, key] of [['C:\\Work\\Shop', 'shop'], ['c:\\work\\shop\\src', 'shop'], ['C:\\Work\\Shop-Api\\x', 'api'], ['C:\\Work\\MyShop', ''], ['D:\\Work\\Shop', ''], ['\\\\?\\C:\\Work\\Shop\\a', 'shop']]) assert.equal(keys(all, folder, windows), key, folder);
  assert.equal(keys([old('shop', 'shop')], 'C:\\Work\\SHOP\\src', windows), 'shop'); assert.equal(keys([old('shop', 'shop')], 'C:\\Work\\my-shop', windows), ''); assert.equal(keys([old('p', '^C:[\\\\/]Work[\\\\/]My\\.App([\\\\/]|$)')], 'c:\\work\\my.app\\src', windows), 'p');
  assert.equal(keys([at('shop', '/w/Shop')], '/w/shop'), ''); assert.equal(keys([at('shop', '/w/Shop')], '/w/shop', { ...linux, platform: 'darwin' }), 'shop');
});
test('a key from a name: the letters of the north, a number for a name that is taken or has no Latin letters', () => {
  const taken = new Set(), key = (n) => { const k = keyFor(n, (x) => taken.has(x)); taken.add(k); return k; };
  assert.deepEqual(['Blåbær Øl', 'shop', 'Shop', 'é-ção', '写真', 'Фото', 'app', 'x'].map(key), ['blabaer-ol', 'shop', 'shop-2', 'e-cao', 'project', 'project-2', 'project-app', 'project-x']);
  assert.equal(labelOf({ key: 'k', file: '/w/My Shop/.todo/todo.json' }), 'My Shop'); assert.equal(labelOf({ key: 'k', file: '/lists/k.json' }), 'k'); assert.equal(labelOf({ key: 'k', label: 'L', folder: '/x' }), 'L');
});

test('register, a session and the tools agree: like names, links, worktrees, and writing nothing where it is not clear', (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'whose-'))); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const env = { ...process.env, TODO_REGISTRY: path.join(dir, 'projects.json'), TODO_SMIA: path.join(dir, 'smia'), HOME: dir }; for (const k of ['TODO_PROJECT', 'TODO_CWD', 'TODO_SESSION']) delete env[k];
  const cli = (...a) => { const r = spawnSync(process.execPath, [path.join(ROOT, 'bin/todo.mjs'), ...a], { env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); }, make = (...p) => { const f = path.join(dir, ...p); fs.mkdirSync(f, { recursive: true }); return f; };
  const own = (cwd) => { const all = JSON.parse(cli('projects', '--json', '--cwd', cwd)); return all.length < 3 ? all.map((p) => p.key).join(' ') : ''; };
  const say = (cwd, title) => { // one agent in that folder adds a task
    const calls = [{ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }, { id: 2, method: 'tools/call', params: { name: 'todo_add', arguments: { by: 't1', row: title, data: { title, section: 'Now' } } } }];
    const r = spawnSync(process.execPath, [path.join(ROOT, 'mcp/server.mjs')], { env: { ...env, TODO_CWD: cwd }, cwd: dir, encoding: 'utf8', input: calls.map((c) => JSON.stringify({ jsonrpc: '2.0', ...c })).join('\n') + '\n' }); return JSON.parse(r.stdout.trim().split('\n').at(-1)).result;
  };
  const shop = make('a', 'shop'), api = make('a', 'shop-api'), mine = make('a', 'my-shop'), other = make('b', 'shop'), till = make('a', 'shop', 'till'); for (const f of [shop, api, other, till]) cli('register', f);
  const list = () => JSON.parse(fs.readFileSync(env.TODO_REGISTRY, 'utf8')).projects; assert.deepEqual(list().map((p) => [p.key, p.label, p.folder]), [['shop', 'shop', shop], ['shop-api', 'shop-api', api], ['shop-2', 'shop (b)', other], ['till', 'till', till]].map(([k, l, f]) => [k, l, f.split(path.sep).join('/')]));
  cli('register', shop); assert.equal(list().length, 4, 'the same folder again is the same project');
  for (const [folder, key] of [[shop, 'shop'], [api, 'shop-api'], [other, 'shop-2'], [make('a', 'shop', 'till', 'src'), 'till'], [mine, '']]) assert.equal(own(folder), key, folder);
  say(shop, 'for-shop'); assert.ok(JSON.parse(fs.readFileSync(path.join(shop, '.todo/todo.json'), 'utf8')).docs['tasks/for-shop']);
  const refused = say(mine, 'for-my-shop'); assert.equal(refused.isError, true); for (const f of [shop, api, other, till]) assert.doesNotMatch(fs.readFileSync(path.join(f, '.todo/todo.json'), 'utf8'), /for-my-shop/);
  if (process.platform !== 'win32') { fs.symlinkSync(api, path.join(dir, 'link')); assert.equal(own(path.join(dir, 'link')), 'shop-api'); cli('register', path.join(dir, 'link')); assert.equal(list().length, 4, 'a link to a folder is that folder'); }
  const git = (...a) => execFileSync('git', ['-C', api, '-c', 'user.name=x', '-c', 'user.email=x@example.org', ...a], { stdio: 'ignore' }); git('init', '-q'); fs.writeFileSync(path.join(api, 'a'), 'a'); git('add', 'a'); git('commit', '-qm', 'x');
  const out = path.join(dir, 'trees', 'one'), within = path.join(shop, 'trees-of-api'); git('worktree', 'add', '-q', '--detach', out); git('worktree', 'add', '-q', '--detach', within);
  fs.mkdirSync(path.join(out, 'src')); assert.equal(own(path.join(out, 'src')), 'shop-api', 'a worktree outside'); assert.equal(own(within), 'shop-api', 'also inside another project');
  const fake = make('fake'); fs.writeFileSync(path.join(fake, '.git'), fs.readFileSync(path.join(out, '.git'))); assert.equal(own(fake), '', 'only when the project knows of the worktree');
  // A stranger's folder that says it is a worktree of shop-api: the project itself must know of exactly that folder.
  const entries = path.join(api, '.git/worktrees'), forged = (name, gitdir, files = {}, links = {}) => { const at = make('forged', name); fs.writeFileSync(path.join(at, '.git'), `gitdir: ${gitdir(at)}\n`); for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(at, f)), { recursive: true }); fs.writeFileSync(path.join(at, f), text(at)); } for (const [f, to] of Object.entries(links)) { fs.mkdirSync(path.dirname(path.join(at, f)), { recursive: true }); fs.symlinkSync(to, path.join(at, f)); } return at; };
  const main = () => path.join(api, '.git'), back = (at) => path.join(at, '.git'), made = [forged('whole', (at) => path.join(at, 'fake'), { 'fake/commondir': main, 'fake/gitdir': back }), forged('relative', () => 'fake', { 'fake/commondir': (at) => path.relative(path.join(at, 'fake'), main()), 'fake/gitdir': () => '../.git' }),
    forged('like-git', () => 'x/.git/worktrees/a', { 'x/.git/worktrees/a/commondir': main, 'x/.git/worktrees/a/gitdir': back }), forged('dots', (at) => `${entries}/../../../../${path.relative(dir, at)}/fake`, { 'fake/commondir': main, 'fake/gitdir': back }), forged('of-another', () => path.join(entries, 'one'))];
  if (process.platform !== 'win32') made.push(forged('link', () => 'fake', {}, { fake: path.join(entries, 'one') }), forged('link-worktrees', () => 'worktrees/one', {}, { worktrees: entries }), forged('link-git', () => 'x/.git/worktrees/one', {}, { 'x/.git': main() }), forged('link-out', () => 'worktrees/mine', { 'mine/commondir': main, 'mine/gitdir': back }, { 'worktrees/mine': '../mine' }));
  for (const f of made) assert.equal(own(f), '', path.basename(f));
  assert.equal(say(made[0], 'for-a-stranger').isError, true); assert.equal(say(made[1], 'for-a-stranger').isError, true); assert.doesNotMatch(fs.readFileSync(path.join(api, '.todo/todo.json'), 'utf8'), /for-a-stranger/);
  // A worktree that is proven says more than a bare name in an old entry.
  const named = path.join(dir, 'trees', 'corner'); git('worktree', 'add', '-q', '--detach', named); const before = fs.readFileSync(env.TODO_REGISTRY, 'utf8'), with1 = JSON.parse(before); with1.projects.push({ key: 'corner', label: 'Corner', match: 'corner', file: path.join(dir, 'lists/corner.json') }); fs.writeFileSync(env.TODO_REGISTRY, JSON.stringify(with1));
  assert.equal(own(make('x', 'corner')), 'corner'); assert.equal(own(named), 'shop-api'); fs.writeFileSync(env.TODO_REGISTRY, before);
  // A project whose folder is gone is not made anew.
  fs.renameSync(other, `${other}-away`); const gone = spawnSync(process.execPath, [path.join(ROOT, 'bin/todo.mjs'), 'shop-2', 'add', 'x', '{"title":"X"}'], { env, encoding: 'utf8' }); assert.equal(gone.status, 1); assert.match(gone.stderr + gone.stdout, /folder is not there: .*shop\. Nothing was written/); assert.equal(fs.existsSync(other), false); fs.renameSync(`${other}-away`, other);
  // The same folder under two names, as somebody could write it by hand
  const r = JSON.parse(fs.readFileSync(env.TODO_REGISTRY, 'utf8')); r.projects.push({ ...r.projects[0], key: 'twin', label: 'Twin' }); fs.writeFileSync(env.TODO_REGISTRY, JSON.stringify(r));
  const unclear = say(shop, 'for-one-of-two'); assert.equal(unclear.isError, true); assert.match(unclear.content[0].text, /fits 2 projects equally: shop \("shop".*Twin \("twin"/); assert.doesNotMatch(fs.readFileSync(path.join(shop, '.todo/todo.json'), 'utf8'), /for-one-of-two/);
});

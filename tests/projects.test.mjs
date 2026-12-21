import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tb-new-'))), place = path.join(dir, 'place'); fs.mkdirSync(place);
Object.assign(process.env, { TODO_REGISTRY: path.join(dir, 'projects.json'), TODO_SMIA: path.join(dir, 'smia') });
const { browse, changeProjects, patternFor, projects } = await import('../server/projects.mjs'), { changeSettings } = await import('../server/settings.mjs'), { projectsFor, rowsOf } = await import('../server/lists.mjs'), { config, load } = await import('../server/store.mjs');
changeSettings({ projectsFolder: place }); test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const start = (c) => changeProjects({ action: 'new', ...c });

test('a new project gets its folder, Git, board and first task, before any project exists', async () => {
  const { key } = await start({ name: 'Photo Sorter (æ)', goal: 'Sort my photos.\nBy date.', systems: ['Linux', 'Windows'] }), folder = path.join(place, 'Photo-Sorter-(æ)');
  assert.equal(key, 'photo-sorter'); assert.match(fs.readFileSync(path.join(folder, 'README.md'), 'utf8'), /# Photo Sorter/);
  assert.equal(execFileSync('git', ['status', '--short', '--untracked-files=all'], { cwd: folder, encoding: 'utf8' }).trim(), '?? README.md');
  const { rows } = rowsOf(key, 'Linux'); assert.deepEqual([rows.length, rows[0].source, rows[0].acceptance.length], [1, 'owner', 3]);
  assert.deepEqual(projectsFor(path.join(folder, 'src')).map((p) => p.key), [key]); assert.equal(new RegExp(patternFor(folder), 'i').test(`${folder}x`), false);
  assert.match(String(new RegExp(patternFor('C:\\Dev\\My.App'), 'i').test('c:\\dev\\My.App\\src')), /true/);
  await assert.rejects(start({ name: 'Photo Sorter (æ)' }), /already/);
});
test('an existing folder keeps its files and an earlier list; overlapping folders are refused', async () => {
  const mine = path.join(dir, 'mine'); fs.mkdirSync(path.join(mine, '.todo'), { recursive: true }); fs.writeFileSync(path.join(mine, 'a.txt'), 'a'); fs.writeFileSync(path.join(mine, '.todo/todo.json'), JSON.stringify({ docs: { 'meta/summary': { now: 'Old' } } }));
  const { key } = await start({ name: 'Settings', folder: mine, goal: 'x' }); assert.equal(key, 'project-settings'); assert.deepEqual(fs.readdirSync(mine), ['.todo', 'a.txt']); assert.equal(load(path.join(mine, '.todo/todo.json')).docs['meta/summary'].now, 'Old');
  fs.mkdirSync(path.join(mine, 'sub')); for (const folder of [mine, path.join(mine, 'sub'), dir, os.homedir(), '/', 'mine', path.join(dir, 'none')]) await assert.rejects(start({ name: 'Other', folder }), undefined, folder);
  for (const bad of [{ name: '' }, { name: '../..' }, { name: 'nul' }, { name: 'x', systems: ['<b>'] }]) await assert.rejects(start(bad), undefined, JSON.stringify(bad));
  assert.ok(!fs.existsSync(path.join(place, 'x')));
  await changeProjects({ action: 'forget', key }); assert.ok(fs.existsSync(path.join(mine, '.todo/todo.json'))); assert.ok(!config().projects.some((p) => p.key === key));
});
test('many at once all end up on the list', async () => {
  await Promise.all(Array.from({ length: 12 }, (_, i) => start({ name: `Many ${i}` }))); assert.equal(config().projects.filter((p) => p.key.startsWith('many-')).length, 12); assert.ok(projects().folders.every((f) => !/Many/.test(f)));
  const same = await start({ name: 'Many! 1' }); assert.equal(same.key, 'many-1-2');
});
test('a folder that is away for a moment stays the choice; a looping link hides nothing', async () => {
  fs.renameSync(place, `${place}2`); assert.equal(changeSettings({ tries: 4 }).projectsFolder, place); await assert.rejects(start({ name: 'Away' }), /not there now/); assert.ok(!fs.existsSync(place)); fs.renameSync(`${place}2`, place);
  assert.throws(() => changeSettings({ projectsFolder: path.join(dir, 'none') })); if (process.platform !== 'win32') fs.symlinkSync('loop', path.join(place, 'loop')); assert.ok(browse('').folders.length > 10);
});
test('folders can be chosen with clicks', () => {
  const at = browse(''); assert.equal(at.folder, place); assert.equal(at.up, dir); assert.ok(at.folders.length > 10); assert.equal(browse('/none/here').folder, os.homedir()); assert.equal(browse(path.parse(dir).root).up, null);
});
test('the server waits when another program holds its port for a moment, and leaves when it is there already', async () => {
  const net = await import('node:net'), { spawn } = await import('node:child_process'), { fileURLToPath } = await import('node:url'), other = net.createServer((c) => c.destroy()); await new Promise((r) => { other.listen(21953, '127.0.0.1', r); });
  const run = () => { const c = spawn(process.execPath, [fileURLToPath(new URL('../server/server.mjs', import.meta.url))], { env: { ...process.env, TODO_PORT: '21953' }, stdio: ['ignore', 'pipe', 'ignore'] }); c.said = new Promise((r) => { c.stdout.once('data', (d) => r(String(d))); }); c.left = new Promise((r) => { c.once('exit', r); }); return c; };
  const first = run(); await new Promise((r) => { setTimeout(r, 400); }); assert.equal(first.exitCode, null); await new Promise((r) => { other.close(r); });
  try { assert.match(await first.said, /to-do lists on/); const second = run(); assert.match(await second.said, /already running/); assert.equal(await second.left, 0); } finally { first.kill(); }
});

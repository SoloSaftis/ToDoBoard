// A list belongs to one writer at a time, and a damaged one is never written over.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tb-whole-'))), list = path.join(home, 'one/.todo/todo.json'), registry = path.join(home, 'projects.json');
fs.mkdirSync(path.dirname(list), { recursive: true }); fs.writeFileSync(list, '{"docs":{}}');
const projects = JSON.stringify({ port: 21996, rules: 'off', projects: [{ key: 'one', label: 'One', file: list }] }); fs.writeFileSync(registry, projects);
Object.assign(process.env, { TODO_REGISTRY: registry, TODO_SMIA: path.join(home, 'smia') });
const S = await import('../server/store.mjs'), L = await import('../server/lists.mjs');
after(() => fs.rmSync(home, { recursive: true, force: true }));

test('lock: a live writer keeps its lock however old it is; a number used again by another program does not', { skip: process.platform !== 'linux' }, () => {
  const file = path.join(home, 'held.json'), lock = `${file}.lock`, old = new Date(Date.now() - 61000);
  S.withLock(file, (mine) => {
    fs.utimesSync(lock, old, old);
    const other = spawnSync(process.execPath, ['--input-type=module', '-e', `import { withLock } from ${JSON.stringify(path.join(ROOT, 'server/lock.mjs'))}; withLock(${JSON.stringify(file)}, () => {}, { wait: 300 });`], { encoding: 'utf8' });
    assert.match(other.stderr, /busy/); mine();
  });
  assert.ok(!fs.existsSync(lock));
  // The holder ended, and this test's own process now has its number.
  fs.writeFileSync(lock, `${process.pid}:s1-gone`); fs.utimesSync(lock, old, old); assert.equal(S.withLock(file, () => 'mine', { wait: 300 }), 'mine');
});

test('a list or project file of the wrong shape is refused, never written over', () => {
  const bad = path.join(home, 'bad.json');
  for (const text of ['{"docs":[]}', '[]', 'null', '{"docs":{"tasks/a":null}}', '{"docs":{"tasks/a":[]}}', '{"docs":{']) { fs.writeFileSync(bad, text); assert.throws(() => S.transact(bad, (d) => { d.docs['tasks/x'] = { title: 'x' }; }), text); assert.equal(fs.readFileSync(bad, 'utf8'), text); }
  try {
    for (const text of ['{"projects":{}}', '{"projects":[null]}', '[]', 'null', '{"projects":[']) {
      fs.writeFileSync(registry, text); assert.throws(() => S.config(), /list of projects is damaged/, text);
      const r = spawnSync(process.execPath, [path.join(ROOT, 'server/server.mjs')], { encoding: 'utf8', timeout: 20000, env: { ...process.env, HOME: home, TODO_PORT: '1' } });
      assert.equal(r.status, 1); assert.match(r.stderr, /^The list of projects is damaged/); assert.equal(fs.readFileSync(registry, 'utf8'), text);
    }
    fs.writeFileSync(registry, '{}'); assert.deepEqual(S.config().projects, []);
  } finally { fs.writeFileSync(registry, projects); }
  L.addRow('one', 'a', { title: 'a', section: 'Now' }); assert.equal(L.rowsOf('one').rows.length, 1);
});

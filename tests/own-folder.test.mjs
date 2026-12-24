// No test may write in the owner's real Smia folder (test-support/own-folder.mjs): one that does fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url)), at = (f) => JSON.stringify(new URL(f, new URL('../', import.meta.url)).href);
test('a test that writes in the real Smia folder fails, by itself or through a program it starts, and nothing is written', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'own-folder-')), real = path.join(dir, 'smia'); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); fs.mkdirSync(real);
  const env = { ...process.env, XDG_CONFIG_HOME: dir, TODO_GUARDED: real, NODE_TEST_CONTEXT: 'child-v8', TODO_REGISTRY: path.join(dir, 'projects.json') }; delete env.TODO_SMIA; delete env.TODO_HOME;
  const run = (code, more = {}) => spawnSync(process.execPath, ['--input-type=module', '-e', code], { cwd: root, env: { ...env, ...more }, encoding: 'utf8' });
  const setting = `const s = await import(${at('server/settings.mjs')}); try { s.changeSettings({ tries: 4 }); } catch {}`, starts = `const c = await import(${at('server/capacity.mjs')}); c.leave('x'); c.handOut(() => ({ ids: ['x/1'] }));`;
  for (const code of [setting, starts, ...['fs.promises.writeFile(f, "x")', 'named(f, "x")', 'fs.renameSync("package.json", f)', 'fs.createWriteStream(f)', 'fs.openSync(f, "a")', 'fs.mkdirSync(f)'].map((w) => `import fs, { writeFileSync as named } from 'node:fs'; await import(${at('server/home.mjs')}); const f = ${JSON.stringify(path.join(real, 'a'))}; try { await ${w}; } catch {}`)]) {
    const r = run(code); assert.equal(r.status, 97, `${code}\n${r.stderr}`); assert.match(r.stderr, /A test wrote in the real Smia folder: .*\nGive it, and every program it starts, a TODO_SMIA of its own\./);
  }
  assert.deepEqual(fs.readdirSync(real), []);
  const own = path.join(dir, 'own'); for (const code of [setting, starts]) assert.equal(run(code, { TODO_SMIA: own }).status, 0); assert.ok(fs.existsSync(path.join(own, 'settings.json')), 'its own folder is fine');
  assert.equal(run(`const s = await import(${at('server/settings.mjs')}); s.settings();`).status, 0, 'reading is let through');
  assert.equal(run(setting, { NODE_TEST_CONTEXT: '' }).status, 0); assert.ok(fs.existsSync(path.join(real, 'settings.json')), 'outside a test nothing is watched');
  fs.rmSync(path.join(real, 'settings.json')); assert.equal(run(setting, { NODE_TEST_CONTEXT: 'yes' }).status, 0, 'a word Node does not use there is not a test');
  // The real place itself is known: taking away a file that was never there changes nothing, whatever happens.
  const never = path.join(os.userInfo().homedir, '.config', 'smia', `never-${process.pid}`); assert.equal(run(`import fs from 'node:fs'; await import(${at('server/home.mjs')}); try { fs.unlinkSync(${JSON.stringify(never)}); } catch {}`).status, 97);
});

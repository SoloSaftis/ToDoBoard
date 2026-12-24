// Install and uninstall for Claude Code, always in a home of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { icon } from '../test-support/icon.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const everything = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => path.relative(dir, path.join(e.parentPath, e.name))).sort();

test('uninstall takes away what install put there, and nothing of anybody else', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'install-test-')); t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const run = (...args) => execFileSync(process.execPath, ['install.mjs', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, TODO_INSTALL_HOME: home } });
  const mine = { '.claude/agents/my-agent.md': 'mine', '.claude/agents/todo-of-mine.md': 'mine', '.claude/skills/todo-run/notes.md': 'mine', '.claude/skills/other/SKILL.md': 'mine', '.claude/settings.json': '{}' };
  for (const [f, text] of Object.entries(mine)) { fs.mkdirSync(path.dirname(path.join(home, f)), { recursive: true }); fs.writeFileSync(path.join(home, f), text); }
  run(); const there = everything(home); assert.equal(there.length, Object.keys(mine).length + 16, there.join('\n')); run(); assert.deepEqual(everything(home), there, 'twice is the same as once');
  assert.doesNotMatch(fs.readFileSync(path.join(home, '.claude/skills/todo-button/hooks/register.tsx'), 'utf8'), /__TODOBOARD_HOME__/);
  assert.match(run('--uninstall'), /^16 of ToDoBoard's 16 files removed/); assert.deepEqual(everything(home), Object.keys(mine).sort());
  for (const [f, text] of Object.entries(mine)) assert.equal(fs.readFileSync(path.join(home, f), 'utf8'), text);
  assert.ok(!fs.existsSync(path.join(home, '.claude/skills/todo-button')), 'no empty folders stay'); assert.ok(fs.existsSync(path.join(home, '.claude/skills/todo-run')));
  assert.match(run('--uninstall'), /^0 of /, 'a second time does no harm');
  assert.throws(() => execFileSync(process.execPath, ['install.mjs', '--uninstall', 'x'], { cwd: root, stdio: 'ignore', env: { ...process.env, HOME: home, TODO_INSTALL_HOME: home } }), 'nothing is done for words it does not know');
});

test('a link out of .claude, or a folder in a file\'s place, is left alone and said in plain words', { skip: process.platform === 'win32' && 'links need more rights there' }, (t) => {
  const made = () => { const home = fs.mkdtempSync(path.join(os.tmpdir(), 'install-test-')); t.after(() => fs.rmSync(home, { recursive: true, force: true })); fs.mkdirSync(path.join(home, '.claude/agents'), { recursive: true }); return home; };
  const run = (home, ...args) => { const r = spawnSync(process.execPath, ['install.mjs', ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, HOME: home, USERPROFILE: home, TODO_INSTALL_HOME: home } }); assert.doesNotMatch(r.stderr, /\n\s+at |Error:/, 'no stack'); return r; };
  // A file, a folder and a whole folder of agents that lie elsewhere.
  for (const [link, to] of [['.claude/agents/todo-scout.md', 'theirs.md'], ['.claude/skills', 'theirs'], ['.claude/skills/todo-run', 'nowhere']]) {
    const home = made(); fs.mkdirSync(path.join(home, 'theirs')); fs.writeFileSync(path.join(home, 'theirs.md'), 'mine'); fs.mkdirSync(path.dirname(path.join(home, link)), { recursive: true }); fs.symlinkSync(path.join(home, to), path.join(home, link)); const before = everything(home);
    const r = run(home); assert.equal(r.status, 1); assert.match(r.stderr, /is a link that leads out of .*Nothing is installed\./); assert.deepEqual(everything(home), before); assert.equal(fs.readFileSync(path.join(home, 'theirs.md'), 'utf8'), 'mine');
  }
  const home = made(), at = path.join(home, '.claude/agents/todo-scout.md'); assert.equal(run(home).status, 0); fs.rmSync(at); fs.mkdirSync(at); fs.writeFileSync(path.join(at, 'mine'), 'mine');
  assert.match(run(home).stderr, /todo-scout\.md is a folder, but a file of ToDoBoard belongs there/); const gone = run(home, '--uninstall'); assert.equal(gone.status, 0); assert.match(gone.stdout, /^15 of[\s\S]*Left alone[\s\S]*todo-scout\.md \(a folder/); assert.ok(fs.existsSync(path.join(at, 'mine')));
  const file = made(); fs.writeFileSync(path.join(file, '.claude/skills'), 'mine'); assert.match(run(file).stderr, /skills is a file, but a folder belongs there/); assert.equal(run(file, '--uninstall').status, 0);
  // What is behind such a link is not taken away either.
  const other = made(); assert.equal(run(other).status, 0); fs.renameSync(path.join(other, '.claude/skills'), path.join(other, 'theirs')); fs.symlinkSync(path.join(other, 'theirs'), path.join(other, '.claude/skills')); assert.match(run(other, '--uninstall').stdout, /behind a link/); assert.ok(fs.existsSync(path.join(other, 'theirs/todo-run/SKILL.md')));
});

test('the icon is what test-support/icon.mjs draws', () => {
  const there = ['addon/.claude-plugin/icon.png', 'docs/icon.png'].map((f) => path.join(root, f)).filter((f) => fs.existsSync(f)); assert.ok(there.length);
  // The picture itself is compared, not how it was packed: that may differ between versions of zlib.
  const picture = (png) => { const parts = []; for (let at = 8; at < png.length;) { const n = png.readUInt32BE(at); if (png.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(png.subarray(at + 8, at + 8 + n)); at += n + 12; } return inflateSync(Buffer.concat(parts)); };
  for (const f of there) assert.ok(picture(fs.readFileSync(f)).equals(picture(icon(512))), f);
});

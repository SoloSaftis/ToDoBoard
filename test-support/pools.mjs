// Pools with stand-in agents on made-up boards, in a folder of their own: for tests/starts, starts-clock and claim-time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url)), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'starts-test-')), memory = path.join(dir, 'free');
process.env.TODO_REGISTRY = path.join(dir, 'projects.json'); process.env.TODO_SMIA = path.join(dir, 'smia'); process.env.TODO_FREE_MEMORY = memory; process.env.TODO_AGENT_MEMORY = '1e9';
export const keys = ['one', 'two', 'chat', 'ends', 'hung', 'back', 'shut', 'nap', 'nap2', 'chats', 'late', 'left', 'tidied', 'slow', 'set', ...Array.from({ length: 6 }, (_, i) => `ask${i}`)], file = (k) => path.join(dir, `${k}.json`);
fs.writeFileSync(process.env.TODO_REGISTRY, JSON.stringify({ projects: keys.map((key) => ({ key, file: file(key) })) })); fs.writeFileSync(memory, '64e9');
export const L = await import('../server/lists.mjs'), S = await import('../server/store.mjs'), C = { ...await import('../server/capacity.mjs'), up: () => Number(process.hrtime.bigint() / 1000000n) };
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
export const until = async (what, fn) => { for (let n = 0; n < 600; n++) { if (fn()) return; await sleep(50); } assert.fail(`Waited too long for: ${what}`); };
export const fill = (key, n, meta) => S.save(file(key), { lastNo: n, docs: { 'meta/summary': meta, ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`tasks/r${i + 1}`, { no: i + 1, title: `Task ${i + 1}`, status: 'todo', section: 'Next', sectionOrder: 1, order: i, files: [`f${i + 1}`], owner: 'claude' }])) } });
export const working = (key) => Object.values(S.load(file(key)).docs).filter((d) => d.claim).length;
export const sleeper = 'process.stdin.resume();setTimeout(()=>{},60000)'; // a stand-in agent that is at work until it is stopped
export const pool = (t, key, args, env = {}) => { const p = spawn(process.execPath, ['bin/coordinator.mjs', ...args, process.execPath, '-e', sleeper], { cwd: root, env: { ...process.env, ...env }, stdio: 'ignore' }); t.after(() => p.kill()); return p; };
export const starts = () => fs.rmSync(path.join(dir, 'smia/room'), { recursive: true, force: true }), GB = 1e9, fiveFit = String(Math.min(2 * GB, os.totalmem() / 10) + 5.5 * GB);
export const list = path.join(dir, 'smia/room/starts.json'), given = (key, max = 20) => [...L.coordinate(key, { max, cleanup: false }).matchAll(/^--- (\d+) /gm)].length;
export const put = (ids, at = C.up()) => { fs.mkdirSync(path.dirname(list), { recursive: true }); fs.writeFileSync(list, JSON.stringify({ starts: ids.map((id) => ({ id, at })) })); };
/// The same few lines in several programs at the same moment; what each printed, as numbers.
export const atOnce = async (n, code) => { const at = Date.now() + 700, all = Array.from({ length: n }, (_, i) => { const p = spawn(process.execPath, ['--input-type=module', '-e', `const L = await import('./server/lists.mjs'), C = await import('./server/capacity.mjs'), i = ${i}; while (Date.now() < ${at}); ${code}`], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] }); let out = ''; p.stdout.on('data', (d) => { out += d; }); return once(p, 'close').then(() => Number(out)); }); return Promise.all(all); };

/// A list as it lies on the disk: read by this program, its claims would be moved to this program's time of day.
export const raw = (key) => JSON.parse(fs.readFileSync(file(key), 'utf8'));

/// Pools whose time of day can be set (a sleeping computer looks the same: the steady clock stands still, the day goes on), and
/// which of the agents they started are alive.
export function clocked(t, agent = sleeper) {
  const off = path.join(dir, 'off'), clock = path.join(dir, 'clock.mjs'), ran = path.join(dir, 'ran'); fs.writeFileSync(off, '0'); fs.writeFileSync(ran, '');
  fs.writeFileSync(clock, `import fs from 'node:fs'; const D = Date, now = () => D.now() + Number(fs.readFileSync(${JSON.stringify(off)}, 'utf8')); globalThis.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } };`);
  const noted = `require('fs').appendFileSync(${JSON.stringify(ran)}, process.pid + '\\n');${agent}`, env = { ...process.env, NODE_OPTIONS: `--import=${clock}` };
  const go = (k) => { const p = spawn(process.execPath, ['bin/coordinator.mjs', '--codex-auto', k, '2', process.execPath, '-e', noted], { cwd: root, env, stdio: 'ignore' }); t.after(() => p.kill()); return p; };
  const pids = () => fs.readFileSync(ran, 'utf8').trim().split('\n').filter((pid) => { try { return pid && !/^State:\s+Z/m.test(process.platform === 'linux' ? fs.readFileSync(`/proc/${pid}/status`, 'utf8') : '') && process.kill(Number(pid), 0); } catch { return false; } }), alive = () => pids().length;
  // Board work by a program of that same time of day; what it gives back. L and S as above.
  const ask = (code) => { const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const fs = (await import('node:fs')).default, L = await import('./server/lists.mjs'), S = await import('./server/store.mjs'); const set = (ms) => fs.writeFileSync(${JSON.stringify(off)}, String(ms)); console.log(JSON.stringify(await (async () => { ${code} })() ?? null));`], { cwd: root, env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return JSON.parse(r.stdout); };
  return { off, clock, go, alive, pids, ask };
}


// The time of day jumps: the computer slept, or somebody set the clock. No work is lost and nobody waits for it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { root, dir, memory, file, S, until, fill, working, pool, starts, fiveFit, list, clocked, raw } from '../test-support/pools.mjs';

test('a clock that is set an hour ahead or back starts no more than fit, and nobody waits that hour', async (t) => {
  const { off, go, alive } = clocked(t);
  starts(); fs.writeFileSync(memory, fiveFit); for (const k of ['one', 'two']) { fill(k, 9, {}); S.write(file(k), 'update', 'meta/summary', { dispatchLimit: 9 }); go(k); }
  await until('five at work', () => alive() >= 5);
  for (const hour of [3600000, -3600000]) { fs.writeFileSync(off, String(hour)); let most = 0; for (let n = 0; n < 45; n++) { most = Math.max(most, alive()); await sleep(100); } assert.ok(most <= 5, `${most} at work after the clock was set by ${hour}`); }
  // The list does not change here, so only the look every five seconds finds that there is memory again.
  fs.writeFileSync(off, '0'); starts(); fs.writeFileSync(memory, '1e7'); fill('back', 1, {}); go('back'); await sleep(1500); assert.equal(working('back'), 0); fs.writeFileSync(off, '-3600000'); await sleep(300); fs.writeFileSync(memory, '64e9'); await until('it looked again', () => Object.values(S.load(file('back')).docs).some((d) => d.claim));
});

test('the computer slept for longer than a claim lasts: the workers go on with what they were doing, and who lost the task to another stops', async (t) => {
  const { off, go, pids, ask } = clocked(t), claims = () => Object.entries(raw('nap').docs).filter(([, d]) => d.claim).map(([id, d]) => [id, d.claim.session, d.claim.until]);
  starts(); fs.writeFileSync(off, '0'); fs.writeFileSync(memory, '64e9'); fill('nap', 3, {}); S.write(file('nap'), 'update', 'meta/summary', { dispatchLimit: 3 }); go('nap'); await until('three at work', () => pids().length === 3); const was = pids(), who = claims().map((c) => c.slice(0, 2));
  for (const slept of [31 * 60000, 8 * 3600000]) {
    fs.writeFileSync(off, String(slept)); await until('the claims are theirs again', () => claims().length === 3 && claims().every(([, , end]) => Date.parse(end) > Date.now() + slept)); await sleep(1500);
    assert.deepEqual(pids(), was, `the same agents after ${slept / 60000} minutes`); assert.deepEqual(claims().map((c) => c.slice(0, 2)), who);
  }
  assert.ok(!JSON.stringify(raw('nap')).includes('attempts'), 'no try was lost');
  // It sleeps again, and before the pool looks, somebody else took the first task.
  ask(`set(${24 * 3600000}); S.transact(S.findList('nap').file, (data) => { const iso = (ms) => new Date(Date.now() + ms).toISOString(); data.docs['tasks/r1'].claim = { by: 'ivy', session: 'other', at: iso(0), until: iso(1800000) }; });`);
  await until('its worker stops', () => pids().length === 2); await sleep(1500); assert.equal(pids().length, 2); const now = claims(); assert.equal(now.find(([id]) => id === 'tasks/r1')[1], 'other'); assert.deepEqual(now.filter(([id]) => id !== 'tasks/r1').map((c) => c[1]), who.filter(([id]) => id !== 'tasks/r1').map((c) => c[1]));
});

test('a worker that ends right as the computer wakes has its work kept', async (t) => {
  const done = path.join(dir, 'done'), { off, go, pids } = clocked(t, `process.stdin.resume();setInterval(()=>{if(require('fs').existsSync(${JSON.stringify(done)})){console.log(JSON.stringify({status:"done",evidence:"Ran it, 1 of 1 pass."}));process.exit(0)}},5)`);
  starts(); fs.writeFileSync(off, '0'); fill('nap2', 1, {}); go('nap2'); await until('at work', () => pids().length === 1); await sleep(1200);
  fs.writeFileSync(off, '1900000'); fs.writeFileSync(done, ''); await until('finished', () => raw('nap2').docs['tasks/r1'].status === 'done'); assert.equal(fs.readFileSync(path.join(dir, 'ran'), 'utf8').trim().split('\n').length, 1, 'once');
});

test('a clock that is set back while somebody waits for a lock does not make them wait longer, nor keep a dead lock', async () => {
  const off = path.join(dir, 'off'), clock = path.join(dir, 'clock.mjs'), f = path.join(dir, 'held.json'), env = { ...process.env, NODE_OPTIONS: `--import=${clock}` }; fs.writeFileSync(off, '0');
  const wait = (ms) => { const p = spawn(process.execPath, ['--input-type=module', '-e', `const { withLock } = await import('./server/lock.mjs'); console.log('go'); try { withLock(${JSON.stringify(f)}, () => {}, { wait: ${ms} }); console.log('got'); } catch (e) { console.log(e.code); }`], { cwd: root, env, stdio: ['ignore', 'pipe', 'inherit'] }); p.said = ''; p.stdout.on('data', (d) => { p.said += d; }); return p; };
  fs.writeFileSync(`${f}.lock`, `${process.pid}:held`); const p = wait(1500), ended = once(p, 'close'); await until('it waits', () => p.said); await sleep(200); fs.writeFileSync(off, '-3600000'); const late = setTimeout(() => p.kill('SIGKILL'), 8000); await ended; clearTimeout(late); assert.match(p.said, /ELOCKED/);
  const gone = spawn(process.execPath, ['-e', '']); await once(gone, 'exit'); fs.writeFileSync(`${f}.lock`, `${gone.pid}:gone`); const q = wait(1500); await once(q, 'close'); assert.match(q.said, /got/, 'a dead lock dated an hour ahead');
});

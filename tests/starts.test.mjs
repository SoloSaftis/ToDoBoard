// Who started a moment ago, over all projects on this computer: every protection has a test that fails without it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { root, dir, memory, file, L, S, C, until, fill, working, pool, starts, fiveFit, list, given, put, atOnce } from '../test-support/pools.mjs';

test('a chat and a pool on two projects count each other, whoever comes first', async (t) => {
  starts(); fs.writeFileSync(memory, fiveFit); for (const k of ['chat', 'two']) { fill(k, 9, {}); S.write(file(k), 'update', 'meta/summary', { dispatchLimit: 9 }); }
  assert.equal(given('chat', 3), 3); const p = pool(t, 'two', ['--codex-auto', 'two', '2']); await until('two at work', () => working('two') === 2); await sleep(1500); assert.equal(working('two'), 2, 'the three the chat was given count'); assert.equal(given('ask0'), 0);
  p.kill('SIGKILL'); starts(); put(['two/r1', 'two/r2', 'two/r3']); assert.equal(given('chat'), 2, 'and what a pool started counts for the chat');
});

test('several that ask or start at the same moment do not all get the last place', async () => {
  fs.writeFileSync(memory, fiveFit); for (let i = 0; i < 6; i++) fill(`ask${i}`, 9, {});
  for (let n = 0; n < 3; n++) {
    starts(); assert.equal((await atOnce(6, "console.log([...L.coordinate('ask' + i, { max: 2, cleanup: false }).matchAll(/^--- /gm)].length)")).reduce((a, b) => a + b), 5);
    starts(); assert.equal((await atOnce(8, 'console.log(C.takeRoom({ working: 1 }) ? 1 : 0)')).reduce((a, b) => a + b), 5);
  }
});

test('room for one more: young claims count once, and what is dated in the future or long past does not', () => {
  starts(); fs.writeFileSync(memory, fiveFit); const ids = (n, k = 'x') => Array.from({ length: n }, (_, i) => `${k}/r${i}`), room = (claims) => { const place = C.takeRoom({ working: 9, claims }); place?.(''); return Boolean(place); };
  assert.equal(room(ids(4)), true); assert.equal(room(ids(5)), false, 'claims'); put(ids(4)); assert.equal(room(ids(4)), true, 'the same ones, once'); assert.equal(room(ids(1, 'y')), false, 'both together');
  for (const at of [C.up() + 60000, C.up() - C.SETTLE_MS - 1, Date.now()]) { put(ids(5), at); assert.deepEqual(C.startsNow(), []); }
  const claim = (ms) => ({ at: new Date(Date.now() + ms).toISOString() }); assert.deepEqual(C.youngClaims('x', [['now', claim(-1000)], ['later', claim(60000)], ['past', claim(-60000)], ['none', null]]), ['x/now']);
  starts(); const old = C.takeRoom({ working: 1 })('x/r1'), again = C.takeRoom({ working: 1 })('x/r1'); assert.equal(C.startsNow().length, 2, 'the old one is still closing while the same task begins again');
  C.leave(old); assert.deepEqual(C.startsNow(), ['x/r1'], 'the old one takes only its own place away'); C.leave(again); assert.deepEqual(C.startsNow(), [], 'one that ended gives its place back at once');
  put(['x/r1']); C.takeRoom({ working: 1 })('x/r1'); assert.equal(C.startsNow().length, 1, 'given to a chat and taken by the pool is one');
});

test('agents that end give their place back: nine short tasks do not wait for the memory of the first five', async (t) => {
  starts(); fs.writeFileSync(memory, fiveFit); fill('ends', 9, {}); S.write(file('ends'), 'update', 'meta/summary', { dispatchLimit: 9 }); const p = spawn(process.execPath, ['bin/coordinator.mjs', '--codex-auto', 'ends', '2', process.execPath, '-e', 'process.stdin.resume();process.stdin.on("end",()=>console.log(JSON.stringify({status:"done",evidence:"Ran it, 1 of 1 pass."})))'], { cwd: root, stdio: 'ignore' }); t.after(() => p.kill());
  const from = C.up(); while (Object.values(S.load(file('ends')).docs).filter((d) => d.status === 'done').length < 9) { assert.ok(C.up() - from < 30000, 'they waited'); await sleep(100); }
});

test('while somebody keeps the lock on recent starts nobody new starts, the page says why, and they start when it is free', async (t) => {
  starts(); fs.writeFileSync(memory, '64e9'); put([]); const lock = `${list}.lock`, held = () => fs.writeFileSync(lock, `${process.pid}:held`), note = () => S.load(file('hung')).docs['meta/summary'].workNote?.text; held(); fill('hung', 5, {}); S.write(file('hung'), 'update', 'meta/summary', { dispatchLimit: 5 });
  assert.equal(C.takeRoom({ working: 1 }), null, 'never without the lock'); const from = C.up(); for (let n = 0; n < 5; n++) assert.equal(C.takeRoom({ working: 1 }), null); assert.equal(given('hung'), 0, 'nor through a chat'); assert.match(L.coordinate('hung', { cleanup: false }), /Ask again in a moment/); assert.ok(C.up() - from < 2500, `the next looks are short: ${C.up() - from} ms`); assert.deepEqual(C.startsNow(), []);
  pool(t, 'hung', ['--codex-auto', 'hung', '2']); await until('the page says it', () => { held(); /* never old enough to be taken over */ return note(); }); assert.match(note(), /^New agents wait for another program: it keeps .*starts\.json\.lock, .*They start by themselves when it lets go or ends\.$/); assert.equal(working('hung'), 0);
  fs.rmSync(lock); await until('five at work', () => working('hung') === 5); await until('the page no longer says it', () => !note());
});

test('a place where one may only read is known at once', { skip: process.platform === 'win32' || process.getuid() === 0 }, async (t) => {
  starts(); put([]); fs.writeFileSync(memory, fiveFit); put(['x/1', 'x/2', 'x/3', 'x/4']); const room = path.dirname(list); fs.chmodSync(room, 0o555);
  try { const at = C.up(); assert.ok(C.takeRoom({ working: 1 }), 'the fifth fits'); assert.equal(C.takeRoom({ working: 1, claims: ['y/1'] }), null, 'what is written there counts, and so do the claims'); C.leave('x/1'); assert.ok(C.up() - at < 300, `known at once: ${C.up() - at} ms`);
    fs.chmodSync(room, 0o755); put([]); fs.chmodSync(room, 0o555); fill('shut', 9, {}); S.write(file('shut'), 'update', 'meta/summary', { dispatchLimit: 9 }); pool(t, 'shut', ['--codex-auto', 'shut', '2']);
    const note = () => S.load(file('shut')).docs['meta/summary'].workNote?.text; await until('it says so on the page', note); assert.match(note(), /^Background workers start one at a time here: they cannot write in .*room, so other projects do not see what they start\. Setting up this project's login service once more mends it\.$/);
    fs.writeFileSync(memory, '64e9'); await sleep(6500); assert.equal(working('shut'), 1, 'the next one only when this one has its memory'); } finally { fs.chmodSync(room, 0o755); }
});

test('a folder where the file of recent starts belongs is put aside, and five start where five fit', async (t) => {
  starts(); fs.writeFileSync(memory, fiveFit); fs.mkdirSync(path.join(list, 'kept'), { recursive: true }); for (const k of ['one', 'two']) { fill(k, 9, {}); S.write(file(k), 'update', 'meta/summary', { dispatchLimit: 9 }); pool(t, k, ['--codex-auto', k, '2']); }
  const both = () => working('one') + working('two'); await until('five at work', () => both() >= 5); await sleep(2500); assert.equal(both(), 5); const aside = fs.readdirSync(path.dirname(list)).find((n) => n.endsWith('.folder')); assert.ok(fs.existsSync(path.join(path.dirname(list), aside, 'kept')));
});

test('a folder that may be written but not listed still takes a save', { skip: process.platform === 'win32' || process.getuid() === 0 }, () => {
  const closed = path.join(dir, 'closed'), f = path.join(closed, 'a.json'); fs.mkdirSync(closed); fs.chmodSync(closed, 0o300); try { S.save(f, { a: 1 }); assert.deepEqual(JSON.parse(fs.readFileSync(f, 'utf8')), { a: 1 }); } finally { fs.chmodSync(closed, 0o700); }
});

test('a busy computer: many at the same instant, and the lock is slow to come free or its program is gone: never more than fit', async (t) => {
  fs.writeFileSync(memory, fiveFit); const ask = () => atOnce(8, 'console.log(C.takeRoom({ working: 1 }) ? 1 : 0)').then((n) => n.reduce((a, b) => a + b));
  const taken = (ms) => { const p = spawn(process.execPath, ['--input-type=module', '-e', `const { withLock, pause } = await import('./server/lock.mjs'); withLock(${JSON.stringify(list)}, () => pause(${ms}));`], { cwd: root, stdio: 'inherit' }); t.after(() => p.kill()); return p; }, locked = () => until('it is held', () => fs.existsSync(`${list}.lock`));
  starts(); put([]); const slow = once(taken(2000), 'close'); await locked(); assert.equal(await ask(), 5, 'they wait their turn'); await slow;
  starts(); put([]); const late = once(taken(9000), 'close'); await locked(); assert.equal(await ask(), 0, 'who gets no turn starts nothing'); await late; assert.equal(await ask(), 5, 'and at the next look they do');
  starts(); put([]); const dead = taken(60000); await locked(); dead.kill('SIGKILL'); await once(dead, 'close'); fs.utimesSync(`${list}.lock`, new Date(Date.now() - 5000), new Date(Date.now() - 5000)); assert.equal(await ask(), 5, 'left behind by a crash: taken over');
});

// Many agents at once: how many are suggested, who waits when memory runs low, and that nothing is lost.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { board } from '../test-support/board.mjs';

const root = fileURLToPath(new URL('../', import.meta.url)), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'swarm-test-')), memory = path.join(dir, 'free');
process.env.TODO_REGISTRY = path.join(dir, 'projects.json'); process.env.TODO_SMIA = path.join(dir, 'smia'); process.env.TODO_FREE_MEMORY = memory; process.env.TODO_AGENT_MEMORY = '1e9';
const keys = ['chosen', 'unchosen', 'short', 'quiet', 'wait', 'race', 'old', 'one', 'two', 'rounds', 'tidy', 'look'], file = (k) => path.join(dir, `${k}.json`);
fs.writeFileSync(process.env.TODO_REGISTRY, JSON.stringify({ projects: keys.map((key) => ({ key, file: file(key) })) })); fs.writeFileSync(memory, '64e9');
const L = await import('../server/lists.mjs'), S = await import('../server/store.mjs'), C = await import('../server/capacity.mjs');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const until = async (what, fn) => { for (let n = 0; n < 200; n++) { if (fn()) return; await sleep(50); } assert.fail(`Waited too long for: ${what}`); };
const fill = (key, n, meta) => S.save(file(key), { lastNo: n, docs: { 'meta/summary': meta, ...Object.fromEntries(Array.from({ length: n }, (_, i) => [`tasks/r${i + 1}`, { no: i + 1, title: `Task ${i + 1}`, status: 'todo', section: 'Next', sectionOrder: 1, order: i, files: [`f${i + 1}`], owner: 'claude' }])) } });
const working = (key) => Object.values(S.load(file(key)).docs).filter((d) => d.claim).length;
const sleeper = 'process.stdin.resume();setTimeout(()=>{},60000)'; // a stand-in agent that is at work until it is stopped
const pool = (t, key, args, env = {}) => { const p = spawn(process.execPath, ['bin/coordinator.mjs', ...args, process.execPath, '-e', sleeper], { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'ignore'] }); p.said = ''; p.stdout.setEncoding('utf8').on('data', (d) => { p.said += d; }); t.after(() => p.kill()); return p; };

test('the suggestion comes from free memory, what an agent really uses and the processor, and says so in one line', () => {
  const rows = [{ pid: 1, parent: 0, name: 'systemd', bytes: 9e9 }, { pid: 2, parent: 1, name: 'claude', bytes: 3e8 }, { pid: 3, parent: 2, name: 'node', bytes: 5e8 }, { pid: 4, parent: 3, name: 'codex', bytes: 1e8 }, { pid: 5, parent: 1, name: 'codex', bytes: 4e8 }, { pid: 6, parent: 1, name: 'claude', bytes: 5e6 }, { pid: 7, parent: 1, name: 'node', bytes: 2e9 }];
  assert.deepEqual(C.programsIn(rows).sort(), [4e8, 9e8], 'an agent counts with everything it started; a small helper and other programs do not');
  const measured = C.suggestion({ free: 62e9, use: { bytes: 2e9, measured: true, running: 3 }, threads: 200 }); assert.ok(measured.suggest >= 33 && measured.suggest <= 34); assert.match(measured.words, /^(Smia|ToDoBoard) suggests 3\d: 62\.0 GB of memory is free, an agent takes about 2\.0 GB\.$/);
  assert.match(C.suggestion({ free: 20e9, use: { bytes: 2e9, measured: false, running: 0 }, threads: 64 }).words, /\(a guess\)/);
  const cpu = C.suggestion({ free: 500e9, use: { bytes: 1e9, measured: true, running: 0 }, threads: 16 }); assert.equal(cpu.suggest, 16); assert.match(cpu.words, /suggests 16: one for each of the processor's 16 threads\.$/);
  assert.equal(C.suggestion({ free: 1e12, use: { bytes: 1e9, measured: true, running: 0 }, threads: 512 }).suggest, S.MAX_AGENTS); assert.equal(C.suggestion({ free: 0, use: { bytes: 1e9, measured: true, running: 0 }, threads: 4 }).suggest, 1);
  assert.equal(C.macFree('Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:      10.\nPages active: 99.\nPages inactive:   20.\nPages speculative: 5.\nPages purgeable:  1.\n'), 36 * 16384);
});

test('the pool follows the number the owner chose, beyond eight; without one it stays small', async (t) => {
  fill('chosen', 14, {}); S.write(file('chosen'), 'update', 'meta/summary', { dispatchLimit: 12 }); pool(t, 'chosen', ['--codex-auto', 'chosen', '2']); fill('unchosen', 6, {}); pool(t, 'unchosen', ['--codex-auto', 'unchosen', '2']);
  await until('twelve at work', () => working('chosen') === 12); await until('two at work', () => working('unchosen') === 2);
  await sleep(1300); assert.equal(working('chosen'), 12, 'and never more'); assert.equal(working('unchosen'), 2);
  for (const [count, code] of [['0', 2], ['101', 2]]) { const p = pool(t, 'chosen', ['chosen', count]); assert.equal((await once(p, 'exit'))[0], code, count); }
});

test('a number from before it counted for background workers starts no more of them than it did, and the owner is told', async (t) => {
  fill('old', 9, { dispatchLimit: 8 }); pool(t, 'old', ['--codex-auto', 'old', '2']); await until('two at work', () => working('old') === 2); await sleep(1300); assert.equal(working('old'), 2);
  const room = { suggest: 9, words: 'S.' }, say = (meta, n) => C.choice(meta, n, room);
  assert.equal(say({ dispatchLimit: 8 }, 2).words, 'S. Your 8 is from before it counted for background workers, so at most 2 of them run.'); assert.equal(say({ dispatchLimit: 8 }, 2).old, true);
  assert.equal(say({ dispatchLimit: 50 }, 2).words, 'S. Your 50 is from before it counted for background workers, so at most 2 of them run; many agents use up an AI subscription, or money, faster.');
  const long = { suggest: 16, words: 'Smia suggests 16: the processor has 16.5 threads, one for each agent. There is memory for 30.' }; for (const n of [8, 50]) assert.equal(C.choice({ dispatchLimit: n }, 2, long).words.split(/\.(?: |$)/).filter(Boolean).length, 2, 'two sentences, whatever the number');
  assert.equal(say({}, 2).words, 'S. Until you choose, a chat starts up to 4 and 2 work in the background.');
  S.write(file('old'), 'update', 'meta/summary', { dispatchLimit: 8 }); const now = S.load(file('old')).docs['meta/summary']; assert.equal(say(now, 2).old, false); assert.match(say(now, 2).words, /All 8 may be background workers on your Codex account\.$/);
  await until('eight, once the owner said so', () => working('old') === 8); assert.match(say({ ...now, dispatchLimit: 50 }, null).words, /Many agents use up an AI subscription, or money, faster\.$/);
  S.write(file('old'), 'set', 'meta/summary', { dispatchLimit: 8, dispatchLimitAt: 'x' }); assert.equal(S.load(file('old')).docs['meta/summary'].dispatchLimitAt, now.dispatchLimitAt, 'only a choice sets it');
});

const starts = () => fs.rmSync(path.join(dir, 'smia/room'), { recursive: true, force: true }), GB = 1e9, fiveFit = String(Math.min(2 * GB, os.totalmem() / 10) + 5.5 * GB);
test('the pools of two projects count each other\'s new agents: together no more than there is memory for', async (t) => {
  starts(); fs.writeFileSync(memory, fiveFit); for (const k of ['one', 'two']) { fill(k, 9, {}); S.write(file(k), 'update', 'meta/summary', { dispatchLimit: 9 }); }
  const first = pool(t, 'one', ['--codex-auto', 'one', '2']); pool(t, 'two', ['--codex-auto', 'two', '2']); const both = () => working('one') + working('two');
  await until('five at work', () => both() >= 5); await sleep(2500); assert.equal(both(), 5); assert.equal(first.said.split(C.SETTLING).length, 2, 'why it waits, said once');
  first.kill('SIGKILL'); assert.equal(C.startsNow().length, 5, 'what a killed pool started still counts'); assert.ok(C.takeRoom({ working: 1 }) === null);
  const list = path.join(dir, 'smia/room/starts.json'), all = JSON.parse(fs.readFileSync(list, 'utf8')); fs.writeFileSync(list, JSON.stringify({ starts: all.starts.map((s) => ({ ...s, at: s.at - C.SETTLE_MS })) })); assert.equal(C.startsNow().length, 0, 'but only until it has its memory');
  fs.writeFileSync(list, 'half a fi'); const place = C.takeRoom({ working: 1 }); assert.ok(place, 'a damaged file stops nobody'); place(''); assert.equal(C.startsNow().length, 0);
});

test('round after round, the coordinator hands out no more tasks than there is memory for', () => {
  starts(); fs.writeFileSync(memory, fiveFit); fill('rounds', 20, {}); const round = () => { const said = L.coordinate('rounds', { max: 20, cleanup: false }); return [...said.matchAll(/^--- (\d+) /gm)].map((m) => Number(m[1])); };
  const first = round(); assert.equal(first.length, 5); assert.deepEqual(round(), first, 'asked again before they began: the same ones');
  for (const n of first) L.claimRow('rounds', `r${n}`, { name: `t${n}`, session: `s${n}` }); assert.deepEqual(round(), []); assert.match(L.coordinate('rounds', { max: 20, cleanup: false }), /START NOW: nothing\. The agents that just started take their memory first\. Ask again in a minute/);
  starts(); assert.deepEqual(round(), [], 'the young claims on the board count by themselves too');
  const data = S.load(file('rounds')); for (const n of first) data.docs[`tasks/r${n}`].claim.at = new Date(Date.now() - 60000).toISOString(); S.save(file('rounds'), data); assert.equal(round().length, 5, 'a minute later the free memory says it all');
});

test('a copy left by a writer that was killed while saving goes away; one of a writer that lives stays', async () => {
  const gone = spawn(process.execPath, ['-e', '']); await once(gone, 'exit'); const base = file('tidy'), dead = `${base}.${gone.pid}.${Date.now()}.tmp`, alive = `${base}.${process.ppid}.${Date.now()}.tmp`, other = `${base}.notes.tmp`;
  for (const f of [dead, alive, other]) fs.writeFileSync(f, '{'); fill('tidy', 1, {}); assert.deepEqual([dead, alive, other].map((f) => fs.existsSync(f)), [false, true, true]);
});

test('short of memory, new agents wait and those at work go on; with room again they start by themselves', async (t) => {
  fs.writeFileSync(memory, '64e9'); fill('short', 5, { dispatchLimit: 1, dispatchLimitAt: new Date().toISOString() }); const p = pool(t, 'short', ['--codex-auto', 'short', '4']); await until('one at work', () => working('short') === 1);
  const first = Object.values(S.load(file('short')).docs).find((d) => d.claim).claim.session;
  fs.writeFileSync(memory, '3e8'); S.write(file('short'), 'update', 'meta/summary', { dispatchLimit: 4 }); await sleep(2500);
  assert.equal(working('short'), 1, 'nobody new'); assert.equal(p.said.match(/New agents wait, because only [\d.]+ GB of memory is free\./g)?.length, 1, 'the terminal says why, once'); assert.equal(Object.values(S.load(file('short')).docs).find((d) => d.claim).claim.session, first, 'the one at work was not stopped'); assert.equal(p.exitCode, null);
  assert.match(C.shortOfMemory(), /^New agents wait, because only 0\.3 GB of memory is free\. They start by themselves when there is room; those at work go on\.$/);
  fs.writeFileSync(memory, '64e9'); await until('the others start by themselves', () => working('short') === 4); assert.equal(C.shortOfMemory(), '');
});

test('nothing free: the list is not read again until it changes, and a new task is still found', async (t) => {
  const counter = path.join(dir, 'count.mjs'), reads = path.join(dir, 'reads');
  fs.writeFileSync(counter, `import fs from 'node:fs'; const read = fs.readFileSync; fs.readFileSync = function (f, ...a) { if (String(f).endsWith(process.env.COUNT)) fs.appendFileSync(${JSON.stringify(reads)}, process.env.COUNT + '\\n'); return read.call(this, f, ...a); };`);
  const seen = (k) => (fs.existsSync(reads) ? fs.readFileSync(reads, 'utf8') : '').split(`${k}.json`).length - 1, env = (k) => ({ NODE_OPTIONS: `--import=${counter}`, COUNT: `${k}.json` });
  fs.writeFileSync(memory, '64e9'); fill('quiet', 0, {}); pool(t, 'quiet', ['--codex-auto', 'quiet', '2'], env('quiet')); fill('wait', 0, {});
  const mcp = spawn(process.execPath, ['mcp/server.mjs'], { cwd: root, env: { ...process.env, ...env('wait'), TODO_PROJECT: 'wait' }, stdio: ['pipe', 'pipe', 'ignore'] }), lines = createInterface({ input: mcp.stdout }); t.after(() => mcp.kill());
  mcp.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'todo_wait', arguments: { seconds: 45, agent: 'ivy' } } })}\n`);
  await until('both looked once', () => seen('quiet') && seen('wait')); const before = [seen('quiet'), seen('wait')]; await sleep(4000); const more = [seen('quiet') - before[0], seen('wait') - before[1]];
  assert.ok(more[0] <= 1 && more[1] === 0, `read again ${more} times while nothing changed`);
  const answer = once(lines, 'line'); fill('quiet', 1, {}); fill('wait', 1, {}); await until('the pool took it', () => working('quiet') === 1); assert.match((await answer)[0], /Assigned to ivy/);
});

test('two look at the same moment and pick the same task: the second gets the next one, not nothing', () => {
  fill('race', 3, { dispatchLimit: 100 }); const open = fs.openSync; let other = false;
  // Right before the second one takes the lock, the first one has written its claim.
  fs.openSync = function (f, ...a) { if (!other && f === `${file('race')}.lock`) { other = true; L.assignReady('race', { name: 'first', session: 's1' }); } return open.call(this, f, ...a); };
  try { assert.equal(L.assignReady('race', { name: 'second', session: 's2' })?.row.id, 'r2'); } finally { fs.openSync = open; }
  assert.equal(S.load(file('race')).docs['tasks/r1'].claim.by, 'first');
});

test('the page shows the suggestion beside the choice, and why new agents wait', async () => {
  const words = 'The board suggests 20: 60.0 GB of memory is free, and one agent takes about 2.0 GB (measured on this computer).', { get, window, send, summary, tick } = await board(null, undefined, { todoRoom: async () => ({ suggest: 20, words }) });
  summary({ dispatchLimit: 4 }); send([{ id: 'a', no: 1, title: 'Map', claim: { by: 'Kit', at: new Date(99000).toISOString(), until: new Date(9e6).toISOString() } }]);
  const menu = get('office'); menu.open = true; menu.events.toggle.call(menu); await sleep(0); assert.equal(get('limit-info').textContent, words); assert.equal(get('dispatch-limit').value, '4', 'the owner\'s own number stays');
  summary({}); assert.equal(get('dispatch-limit').value, '', 'nothing chosen is shown as that'); summary({ dispatchLimit: 50 }); assert.equal(get('dispatch-limit').value, '50'); assert.equal(get('limit-all').hidden, true);
  window.todoMemory = 'New agents wait, because only 0.3 GB of memory is free.'; tick(); assert.equal(get('run-info').textContent, window.todoMemory); window.todoMemory = ''; tick(); assert.doesNotMatch(get('run-info').textContent, /memory/);
});

test('the office has a desk for a hundred: rows that fit the width, first who needs the owner, and everybody by name when all are shown', async () => {
  const window = {}; vm.runInNewContext(fs.readFileSync(path.join(root, 'board/workshop.js'), 'utf8'), { window, document: { getElementById: () => null }, Intl, Date, Math, JSON }); const { hallOf, seatsOf } = window.smiaWorkshop;
  for (const width of [370, 760, 1180, 1600]) for (const n of [7, 8, 30, 100]) {
    const some = hallOf(n, width, false), all = hallOf(n, width, true), cell = width / all.cols; assert.ok(all.places >= n && (all.rows === 1 || all.places - n < all.cols), `${n} at ${width}`); assert.ok(cell >= 66, `a name fits: ${cell}`); assert.ok(some.rows <= 4); assert.equal(some.more, some.places < n);
  }
  // One agent more never makes the room jump in size, whatever the width; a wider page has more desks, not larger robots.
  const { officeOf } = window.smiaWorkshop, scaleOf = (count, width) => officeOf(count, width).scale;
  for (const [width, desks] of [[1148, 6], [1348, 7], [1468, 8], [1808, 10]]) { assert.equal(officeOf(1, width).desks, desks); assert.equal(officeOf(desks, width).kind, 'sofa'); assert.equal(officeOf(desks + 1, width).kind, 'hall'); }
  for (let width = 1000; width <= 2649; width += 7) for (const n of [1, 6, 11, 100]) { const high = 138 * scaleOf(n, width); assert.ok(high > 195 && high < 235, `the room is ${high} high for ${n} at ${width}`); }
  for (let width = 280; width <= 2649; width += 1) for (let n = 1; n < 100; n++) { const a = scaleOf(n, width), b = scaleOf(n + 1, width); assert.ok(Math.max(a, b) / Math.min(a, b) <= 1.15, `from ${n} to ${n + 1} at ${width} wide: ${a.toFixed(2)} to ${b.toFixed(2)}`); }
  const cast = Array.from({ length: 100 }, (_, i) => ({ name: `a${String(i).padStart(3, '0')}`, mode: i === 90 ? 'wait' : i === 80 ? 'quiet' : 'work' })), some = hallOf(100, 370, false), all = hallOf(100, 370, true);
  assert.deepEqual(Array.from(seatsOf(cast, some.places, 0).here.slice(0, 2), (a) => a.name), ['a090', 'a080']); assert.deepEqual(Array.from(seatsOf(cast, all.places, 0).here, (a) => a.name), cast.map((a) => a.name));
  const { send, get, office, window: page, typed } = await board(), iso = (n) => new Date(n).toISOString();
  send(cast.map((a, i) => ({ id: `x${i}`, no: i + 1, title: `Part ${i}`, claim: { by: a.name, at: iso(1000 + i), until: iso(9e6) } }))); const names = office().cast.map((a) => a.shown); assert.equal(new Set(names).size, 100, 'a hundred names, none twice');
  get('search').value = names[57]; get('search').events.input(); typed(); assert.ok(get('list').all.some((n) => n.dataset.id === office().cast[57].id), 'the search finds an agent by the name on the desk'); assert.ok(page);
});

test('the server tells the page that new agents wait, and suggests a number', async (t) => {
  const { createServer } = await import('node:net'), probe = createServer().listen(0, '127.0.0.1'); await once(probe, 'listening'); const { port } = probe.address(); probe.close(); fill('race', 1, {}); fs.writeFileSync(memory, '64e9');
  const server = spawn(process.execPath, ['server/server.mjs'], { cwd: root, env: { ...process.env, TODO_PORT: String(port), TODO_HOME: dir, TODO_CHATS: path.join(dir, 'chats') }, stdio: 'ignore' }), at = `http://127.0.0.1:${port}`; t.after(() => server.kill());
  let state; for (let n = 0; n < 100 && !state; n++) { try { state = await fetch(`${at}/api/race/state`); } catch { await sleep(50); } }
  assert.equal(state.headers.get('x-todo-memory'), null); const { version } = await state.json();
  fs.writeFileSync(memory, '1e7'); const again = await fetch(`${at}/api/race/state?since=${version}`); assert.equal(again.status, 204); assert.match(again.headers.get('x-todo-memory'), /^New agents wait, because only 0\.0 GB/);
  const room = await (await fetch(`${at}/api/room`)).json(); assert.equal(room.suggest, 1); assert.match(room.words, /^(Smia|ToDoBoard) suggests 1: /); assert.match((await (await fetch(`${at}/api/room?key=race`)).json()).words, /Until you choose, a chat starts up to 4\.$/);
});

test('looking for the next task stops at the first that can be taken: it happens under the lock', () => {
  fill('look', 60, {}); let asked = 0; const rows = L.rowsOf('look', { name: 'x' }).rows;
  assert.equal(L.candidates(rows, 1, undefined, () => ++asked === 3, true).length, 1); assert.equal(asked, 3);
});

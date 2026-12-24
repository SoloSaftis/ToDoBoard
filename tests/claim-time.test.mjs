// Claims count the time awake (server/claim-time.mjs), and nobody loses a task to a sleep, a tidy-up or an agent that is closing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { dir, memory, file, L, S, until, fill, pool, starts, list, given, clocked, raw } from '../test-support/pools.mjs';

const HALF = 30 * 60000, linux = { skip: process.platform !== 'linux' && 'only Linux tells sleep from time' };
const chatOf = (key, n) => { for (let i = 1; i <= n; i++) L.claimRow(key, `r${i}`, { name: `t${i}`, session: `chat-${i}` }); };
const heldBy = (key) => Object.entries(raw(key).docs).filter(([, d]) => d.claim).map(([id, d]) => [id.slice(6), d.claim.session]);
test('after a sleep no background worker takes a task from the agents of a chat, however many pools look', linux, async (t) => {
  const { off, go, pids } = clocked(t); starts(); fs.writeFileSync(memory, '64e9'); fill('chats', 7, {}); chatOf('chats', 5); S.write(file('chats'), 'update', 'meta/summary', { dispatchLimit: 9 });
  go('chats'); go('chats'); await until('the two others are at work', () => pids().length === 2); const was = pids(), end = () => Date.parse(raw('chats').docs['tasks/r1'].claim.until), before = end(), who = heldBy('chats');
  for (const slept of [31 * 60000, 8 * 3600000]) {
    fs.writeFileSync(off, String(slept)); await sleep(6500); assert.deepEqual(pids(), was, 'nobody new'); assert.deepEqual(heldBy('chats'), who);
    assert.ok(end() <= before + slept + 5000, `moved once, not once for each: ${(end() - before - slept) / 60000} minutes too far`);
  }
});

test('a pool that begins after the sleep, and a chat that asks for work, leave them alone too; what was left long before is free', linux, async (t) => {
  const { off, go, pids, ask } = clocked(t); starts(); fs.writeFileSync(memory, '64e9');
  for (const k of ['late', 'left']) { fill(k, 4, {}); chatOf(k, 3); S.write(file(k), 'update', 'meta/summary', { dispatchLimit: 9 }); S.transact(file(k), (data) => { data.docs['tasks/r3'].claim.until = new Date(Date.now() - 600000).toISOString(); }); }
  fs.writeFileSync(off, String(3 * 3600000)); const said = ask("return L.coordinate('left', { max: 9 });");
  assert.deepEqual(heldBy('left').map(([id]) => id), ['r1', 'r2']); assert.deepEqual([...said.matchAll(/^--- (\d+) /gm)].map((m) => Number(m[1])).sort(), [3, 4]);
  go('late'); await until('the free ones are taken', () => pids().length === 2); await sleep(1500); assert.deepEqual(heldBy('late').slice(0, 2), [['r1', 'chat-1'], ['r2', 'chat-2']]); assert.equal(pids().length, 2);
  // The owner takes one back while everything sleeps or right after: it stays free, whoever reads the list.
  ask("return S.write(S.findList('left').file, 'update', 'tasks/r1', { claim: null, status: 'todo', stopped: { session: 'chat-1', by: 't1' } });"); assert.deepEqual(ask("return [L.keepClaim('left', 'r1', { name: 't1', session: 'chat-1' }), L.rowsOf('left').rows.find((r) => r.id === 'r1').claim];"), [false, null]);
});

test('a claim lasts half an hour of being awake: sleep and a clock set by hand neither shorten nor lengthen it', linux, (t) => {
  const { off, ask } = clocked(t); fill('set', 2, {}); chatOf('set', 1); const left = () => ask("const c = L.rowsOf('set').rows.find((r) => r.id === 'r1').claim; return Date.parse(c.until) - Date.now();");
  for (const ms of [3600000, -3600000, 8 * 3600000, 0]) { fs.writeFileSync(off, String(ms)); for (let n = 0; n < 2; n++) { const l = left(); assert.ok(l > HALF - 60000 && l <= HALF + 1000, `${l / 60000} minutes left at ${ms}`); ask("return void L.updateRow('set', 'r2', { note: 'x' });"); } }
  assert.deepEqual(ask("const f = S.findList('set').file, v = () => S.version(f), all = [v()]; for (const ms of [2000, 3600000, 3600500]) { set(ms); all.push(v()); } return all.map((x) => x === all[0]);"), [true, true, false, false], 'an open page reads the list again after a jump');
  fs.writeFileSync(off, '0'); ask("return void L.updateRow('set', 'r2', { note: 'y' });");
  // Used up while awake, so gone, and a clock set back does not bring it back.
  S.transact(file('set'), (data) => { data.docs['tasks/r1'].claim.until = new Date(Date.now() - 1000).toISOString(); }); for (const ms of [3600000, -3600000]) { fs.writeFileSync(off, String(ms)); assert.ok(left() < 0); }
});

test('a worker whose claim was tidied away goes on, unless somebody else has the task or its files since', async (t) => {
  const { go, pids } = clocked(t); starts(); fs.writeFileSync(memory, '64e9'); fill('tidied', 3, {}); S.write(file('tidied'), 'update', 'meta/summary', { dispatchLimit: 3 }); go('tidied'); await until('three at work', () => pids().length === 3); const was = pids(), who = heldBy('tidied');
  // In one step, as the pool would find it: the time of all ran out, the tidy-up freed them, and one was taken.
  const tidy = (more = () => {}) => S.transact(file('tidied'), (data) => { for (const [id, d] of Object.entries(data.docs)) if (d.claim) { const c = d.claim, to = new Date(Date.now() - 1000).toISOString(); d.attempts = [{ by: c.by, from: c.at, to, effort: 'medium', outcome: 'none', why: 'its time ran out', session: c.session }]; d.claim = null; d.status = 'todo'; more(id, d, data); } });
  tidy(); await until('theirs again', () => heldBy('tidied').length === 3); await sleep(1500); assert.deepEqual(pids(), was); assert.deepEqual(heldBy('tidied'), who); assert.ok(Object.values(raw('tidied').docs).every((d) => !d.attempts?.length), 'no try was lost');
  const other = { by: 'ivy', session: 'other', at: new Date().toISOString(), until: new Date(Date.now() + HALF).toISOString() }; tidy((id, d, data) => { if (id === 'tasks/r1') d.claim = other; if (id === 'tasks/r2') data.docs['tasks/new'] = { no: 9, title: 'Other', status: 'in_progress', section: 'Next', sectionOrder: 1, order: 9, files: ['f2'], claim: other }; });
  await until('two stop', () => was.filter((p) => pids().includes(p)).length === 1); await sleep(1500); const now = new Map(heldBy('tidied')); assert.equal(now.get('r1'), 'other'); assert.equal(now.get('r2'), undefined, 'its files are another\'s now'); assert.equal(now.get('r3'), new Map(who).get('r3'));
});

test('a task that was freed is not given out while its old worker is still closing', async (t) => {
  const { go, pids } = clocked(t, 'process.on("SIGTERM",()=>{});process.stdin.resume();setTimeout(()=>{},60000)'), all = () => fs.readFileSync(path.join(dir, 'ran'), 'utf8').trim().split('\n').filter(Boolean);
  starts(); fs.writeFileSync(memory, '64e9'); fill('slow', 1, {}); S.write(file('slow'), 'update', 'meta/summary', { dispatchLimit: 4 }); go('slow'); await until('at work', () => pids().length === 1); await sleep(300);
  S.transact(file('slow'), (data) => { Object.assign(data.docs['tasks/r1'], { claim: null, status: 'todo' }); }); let most = 0; await until('it begins again', () => { most = Math.max(most, pids().length); return all().length === 2; }); for (let n = 0; n < 40; n++) { most = Math.max(most, pids().length); await sleep(50); } assert.equal(most, 1, 'never two on the same task');
});

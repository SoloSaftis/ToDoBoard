// Tests for the agent workflow: ready rows, claims and leases, the work log, finish with
// evidence, questions, the write lock, and two MCP sessions sharing one list.
// Run: node --test tests/
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
process.env.TODO_FREE_MEMORY = '64e9'; process.env.TODO_AGENT_MEMORY = '2e9'; // these tests start tasks whatever this computer has free
process.env.TODO_SMIA ??= fs.mkdtempSync(path.join(os.tmpdir(), 'tb-smia-')); // never this computer's own Smia settings: they hold what is installed here

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'todoboard-agent-'));
const KEYS = ['late', 'mcpnone', 'roomy', 'ready', 'aside', 'review', 'review-two', 'claim', 'log', 'release', 'finish', 'ask', 'add', 'lock', 'stale', 'mcp', 'close', 'reader', 'expect', 'guard', 'loops', 'same', 'slow', 'rename', 'herd', 'cli-mcp', 'data', 'alias', 'answered', 'impostor', 'forge', 'turn', 'allow', 'ask2', 'robust', 'numbers', 'closed', 'sizes', 'shown', 'review8', 'quota', 'buttons', 'review9', 'review10', 'coord', 'reads', 'agents', 'rel', 'placed', 'overlap', 'stopped', 'askonly'];
const fileOf = (key) => path.join(DIR, key, 'todo.json').split(path.sep).join('/');
const REGISTRY = path.join(DIR, 'projects.json');
fs.writeFileSync(REGISTRY, JSON.stringify({ port: 21997, rules: 'off', projects: KEYS.map((key) => ({ key, label: key, match: `zz-${key}-zz`, file: fileOf(key) })) }));
process.env.TODO_REGISTRY = REGISTRY;
const L = await import(pathToFileURL(path.join(ROOT, 'server', 'lists.mjs')).href);
const R = await import(pathToFileURL(path.join(ROOT, 'server', 'rules.mjs')).href);
const S = await import(pathToFileURL(path.join(ROOT, 'server', 'store.mjs')).href);

const rows = (key) => L.rowsOf(key).rows;
const row = (key, id) => rows(key).find((r) => r.id === id);
const past = () => new Date(Date.now() - 60000).toISOString();
const later = () => new Date(Date.now() + 600000).toISOString();
const add = (key, id, body = {}) => L.addRow(key, id, { title: id, section: 'Now', ...body });

test('next: skips rows that are not ready, ranks own work, do-next and priority first', () => {
  const k = 'ready';
  add(k, 'done', { status: 'done' });
  add(k, 'waiting', { status: 'waiting' });
  add(k, 'owners', { owner: 'owner' });
  add(k, 'untriaged', { source: 'owner', triaged: false });
  add(k, 'question', { decision: { question: 'A or B?', options: ['A', 'B'] } });
  add(k, 'blocked', { blockedBy: ['plain', '099'] });
  add(k, 'taken', { claim: { by: 'other', at: past(), until: later() } });
  add(k, 'plain');
  add(k, 'urgent', { priority: 'urgent' });
  add(k, 'later', { priority: 'later' });
  add(k, 'flagged', { doNext: true, priority: 'later' });
  add(k, 'expired', { status: 'in_progress', claim: { by: 'other', at: past(), until: past() } });
  add(k, 'mine', { status: 'in_progress', claim: { by: 'me', at: past(), until: later() } });
  const all = rows(k);
  assert.deepEqual(L.readyRows(all, 'me').map((r) => r.id), ['mine', 'flagged', 'urgent', 'plain', 'expired', 'later']);
  assert.equal(L.notReady(row(k, 'blocked'), all, 'me'), 'blocked by 008, 099?');
  assert.match(L.notReady(row(k, 'taken'), all, 'me'), /^claimed by other until/);
  assert.equal(L.notReady(row(k, 'taken'), all, 'other'), null);
  assert.equal(L.notReady(row(k, 'untriaged'), all, 'me'), 'not triaged yet (see inbox)');
  const board = L.boardLine(all, 'me');
  assert.equal(board, 'Board: 12 open | 6 ready | 2 claimed | 1 blocked | 3 waiting on the owner | 1 finished');
  // Finished rows are left out of the list unless asked for, with a note saying so.
  const lines = L.listLines(k);
  assert.ok(!lines.some((l) => / done\s+Now\s+done /.test(l)));
  assert.match(lines.at(-1), /1 finished row not shown/);
  assert.ok(L.listLines(k, { all: true }).some((l) => /^001 done/.test(l)));
});

test('Later: no agent takes, starts, finishes or moves a task the owner put aside; the owner brings it back', () => {
  const k = 'aside', one = { name: 'one', session: 's1' }, two = { name: 'two', session: 's2' }, held = /put it in Later; only the owner brings it back/;
  add(k, 'aside', { section: 'Later', doNext: true, startRequested: true, files: ['a.js'] }); add(k, 'busy', { files: ['b.js'] });
  assert.equal(L.readyRows(rows(k), one).some((r) => r.id === 'aside'), false);
  assert.throws(() => L.claimRow(k, 'aside', one), held);
  assert.doesNotMatch(L.coordinate(k, { cleanup: false }), /--- 001/);
  assert.equal(L.assignReady(k, two).row.id, 'busy'); assert.equal(L.assignReady(k, { name: 'three', session: 's3' }), null);
  L.updateRow(k, 'meta/summary', { nonStop: true }); assert.equal(L.workWaits(k), false, 'non-stop leaves it alone too');
  assert.throws(() => L.updateRow(k, 'aside', { status: 'in_progress' }, { by: one, strict: true }), held);
  assert.throws(() => L.updateRow(k, 'aside', { section: 'Now' }, { by: one, strict: true }), /only the owner brings it back/);
  assert.throws(() => L.finishRow(k, 'aside', one, { evidence: 'node --test: 41 pass, 0 fail' }), held);
  assert.throws(() => L.markDone(k, ['aside'], { version: '1', by: one, strict: true }), held);
  L.updateRow(k, 'aside', { note: 'What I know so far' }, { by: one, strict: true }); // knowledge is welcome
  // Whoever was on a task when the owner put it aside may finish it.
  L.updateRow(k, 'busy', { section: 'later ' }); assert.equal(L.claimRow(k, 'busy', two).renewed, true);
  L.releaseRow(k, 'busy', two, { note: 'half done' }); assert.throws(() => L.claimRow(k, 'busy', two), held);
  L.updateRow(k, 'aside', { section: 'Now' }); assert.equal(L.claimRow(k, 'aside', one).renewed, false, 'back from Later');
  // Finished by its holder, tidied to Done, then failed by a review: it is back in Later, not free for all.
  L.updateRow(k, 'aside', { section: 'Later' }); L.finishRow(k, 'aside', one, { evidence: 'node --test: 41 pass, 0 fail' }); L.cleanupBoard(k); assert.equal(row(k, 'aside').section, 'Done');
  L.reviewRow(k, 'aside', two, { verdict: 'failed', note: 'does not start' }); assert.equal(row(k, 'aside').section, 'Later'); assert.throws(() => L.claimRow(k, 'aside', two), held);
  // The owner reopens finished work on purpose: a later failed review does not put it aside again.
  L.updateRow(k, 'aside', { section: 'Now' }); L.claimRow(k, 'aside', one); L.updateRow(k, 'aside', { section: 'Later' }); L.finishRow(k, 'aside', one, { evidence: 'node --test: 41 pass, 0 fail' }); L.cleanupBoard(k);
  S.write(S.findList(k).file, 'update', 'tasks/aside', { status: 'todo', ownerAction: { what: 'reopened', at: new Date().toISOString(), seen: false } });
  L.claimRow(k, 'aside', one); L.finishRow(k, 'aside', one, { evidence: 'node --test: 42 pass, 0 fail' }); L.reviewRow(k, 'aside', two, { verdict: 'failed', note: 'still wrong' }); assert.equal(L.claimRow(k, 'aside', two).renewed, false);
});

test('review: finished work waits for another agent; the maker is refused; failed work opens again with what to fix', () => {
  const k = 'review', maker = { name: 't001', session: 'chat/t001' }, checker = { name: 'r001', session: 'chat/r001' }, one = () => row(k, 'work'), proof = { evidence: 'node --test: 41 pass, 0 fail' };
  add(k, 'work', { files: ['a.js'] }); L.claimRow(k, 'work', maker);
  assert.throws(() => L.reviewRow(k, 'work', checker, { verdict: 'passed', note: 'x' }), /only finished work is reviewed/);
  L.finishRow(k, 'work', maker, proof);
  assert.equal(one().review.state, 'waiting'); assert.match(L.coordinate(k, { cleanup: false }), /REVIEW \(1\)[\s\S]*001 work \(made by t001\)/);
  assert.throws(() => L.reviewRow(k, 'work', maker, { verdict: 'passed', note: 'fine' }), /another agent has to check it/);
  assert.throws(() => L.reviewRow(k, 'work', { name: 'someone-else', session: 'chat/t001' }, { verdict: 'passed', note: 'fine' }), /another agent/, 'the same session under a new name');
  assert.throws(() => L.reviewRow(k, 'work', checker, { verdict: 'maybe' }), /passed or failed/);
  assert.match(L.reviewRow(k, 'work', checker, { verdict: 'failed', note: 'The second browser was never opened.', commit: 'abc1234' }), /open again/);
  assert.equal(one().status, 'todo'); assert.equal(one().doneAt, undefined); assert.equal(one().attempts.at(-1).outcome, 'wrong');
  assert.match(L.cardOf(one(), rows(k)), /Try 2: The last try was wrong[\s\S]*second browser was never opened[\s\S]*Review: failed \(r001\) on abc1234/);
  L.claimRow(k, 'work', maker); L.finishRow(k, 'work', maker, proof);
  assert.deepEqual({ state: one().review.state, note: one().review.note, commit: one().review.commit }, { state: 'waiting', note: null, commit: null }, 'the old verdict is gone after rework');
  L.reviewRow(k, 'work', checker, { verdict: 'passed', note: 'Opened both browsers myself.' });
  assert.equal(L.reviewOf(one()).by, 'r001'); assert.doesNotMatch(L.coordinate(k, { cleanup: false }), /REVIEW/);
  S.write(S.findList(k).file, 'update', 'tasks/work', { status: 'todo', ownerAction: { what: 'reopened', at: new Date().toISOString(), seen: false } }); assert.equal(one().review, undefined, 'the owner reopened it');
  add(k, 'words', { files: ['none: a decision only'] }); L.claimRow(k, 'words', maker); L.finishRow(k, 'words', maker, proof); assert.equal(row(k, 'words').review, null);
  add(k, 'old', { status: 'done' }); assert.equal(L.reviewOf(row(k, 'old')), null, 'older work says nothing');
  assert.throws(() => L.reviewRow(k, 'old', checker, { verdict: 'failed', note: 'no' }), /only the owner opens it again/);
  add(k, 'none-file', { files: ['none.config.js'] }); L.claimRow(k, 'none-file', maker); L.finishRow(k, 'none-file', maker, proof); assert.equal(row(k, 'none-file').review.state, 'waiting');
  add(k, 'relay', { files: ['r.js'] }); L.claimRow(k, 'relay', checker); L.updateRow(k, 'relay', {}, { by: checker, log: 'Wrote the first half of it' }); L.releaseRow(k, 'relay', checker, { note: 'half done' });
  L.claimRow(k, 'relay', maker); L.finishRow(k, 'relay', maker, proof); assert.throws(() => L.reviewRow(k, 'relay', { ...checker, session: 'new' }, { verdict: 'passed', note: 'ok' }), /worked on this/, 'did half of it');
  L.reviewRow(k, 'relay', { name: 'r9', session: 'r9' }, { verdict: 'failed', note: 'no' }); L.markDone(k, ['relay'], { version: '1' }); assert.equal(row(k, 'relay').review, null, 'the owner closed it: the old verdict is gone');
  L.updateRow(k, 'relay', { status: 'todo', review: { state: 'failed', by: 'r9' } }); L.updateRow(k, 'relay', { status: 'done' }); assert.equal(row(k, 'relay').review, undefined, 'closed by hand');
  add(k, 'quietly', { files: ['h.js'] }); L.claimRow(k, 'quietly', checker); L.releaseRow(k, 'quietly', checker, { note: 'half of it is written, see h.js' }); L.claimRow(k, 'quietly', maker); L.finishRow(k, 'quietly', maker, proof);
  assert.throws(() => L.reviewRow(k, 'quietly', checker, { verdict: 'passed', note: 'ok' }), /worked on this/);
  add(k, 'renamed'); L.claimRow(k, 'renamed', { name: 'old', session: 's' }); L.updateRow(k, 'renamed', {}, { by: { name: 'new', session: 's' }, log: 'still here' }); assert.equal(row(k, 'renamed').claim.by, 'old'); assert.deepEqual(row(k, 'renamed').claim.names, ['new']);
  add(k, 'back', { files: ['q.js'] }); L.claimRow(k, 'back', maker); L.finishRow(k, 'back', maker, proof); L.updateRow(k, 'back', { status: 'todo' }); assert.equal(row(k, 'back').review, undefined);
  add(k, 'thin', { files: ['z.js'] }); L.updateRow(k, 'thin', { files: ['none: words only'] }, { by: maker, strict: true }); assert.match(row(k, 'thin').log.at(-1).text, /no file is touched; before: z\.js/);
  assert.throws(() => R.checkProgress(row(k, 'thin'), '1'), /log shows no work/, 'the board\'s own line is not work');
  add(k, 'twice', { files: ['b.js'] }); L.claimRow(k, 'twice', maker); L.finishRow(k, 'twice', maker, { ...proof, checked: 'a second agent' }); assert.equal(row(k, 'twice').review.state, 'passed');
  add(k, 'ship', { files: ['c.js'] }); L.markDone(k, ['ship'], { version: '1.0', by: maker }); assert.equal(row(k, 'ship').review.state, 'waiting');
});

test('review: each system has its own', () => {
  const k = 'review-two', on = (name, system) => ({ name, session: name, system }), state = (s) => L.rowsOf(k, s).rows.find((r) => r.id === 'both');
  L.updateRow(k, 'meta/summary', { systems: ['Linux', 'Windows'] }); add(k, 'both', { systems: ['Linux', 'Windows'], files: ['a.js'] });
  for (const s of ['Linux', 'Windows']) { L.claimRow(k, 'both', on('maker', s)); L.finishRow(k, 'both', on('maker', s), { evidence: `node --test on ${s}: 9 pass` }); }
  L.reviewRow(k, 'both', on('checker', 'Linux'), { verdict: 'passed', note: 'ran it' }); L.reviewRow(k, 'both', on('checker', 'Windows'), { verdict: 'failed', note: 'does not start' });
  assert.equal(state('Linux').review.state, 'passed'); assert.equal(state('Linux').status, 'done'); assert.equal(state('Windows').review.state, 'failed'); assert.equal(state('Windows').status, 'todo');
  add(k, 'split', { files: ['s.js'] }); L.claimRow(k, 'split', on('maker')); L.finishRow(k, 'split', on('maker'), { evidence: 'node --test: 9 pass, 0 fail' }); L.reviewRow(k, 'split', on('checker'), { verdict: 'failed', note: 'not on Windows' });
  L.updateRow(k, 'split', { systems: ['Linux', 'Windows'] }); assert.equal(S.load(S.findList(k).file).docs['tasks/split'].review, undefined);
});

test('claim: one session at a time; renewing keeps the start; a lapsed lease can be taken over', () => {
  const k = 'claim';
  add(k, 'a');
  const first = L.claimRow(k, '001', 's1');
  assert.equal(first.renewed, false);
  assert.equal(row(k, 'a').status, 'in_progress');
  assert.throws(() => L.claimRow(k, 'a', 's2'), /claimed by s1/);
  const at = row(k, 'a').claim.at;
  assert.equal(L.claimRow(k, 'a', 's1', { minutes: 60 }).renewed, true);
  assert.equal(row(k, 'a').claim.at, at);
  assert.ok(Date.parse(row(k, 'a').claim.until) > Date.now() + 55 * 60000);
  assert.equal(row(k, 'a').log.filter((l) => l.text === 'claimed').length, 1);
  L.updateRow(k, 'a', { claim: { until: past() } });
  assert.equal(L.claimRow(k, 'a', 's2').renewed, false);
  assert.equal(row(k, 'a').claim.by, 's2');
  assert.throws(() => L.claimRow(k, 'a'), /session name/);
  add(k, 'b', { blockedBy: ['a'] });
  assert.throws(() => L.claimRow(k, 'b', 's1'), /cannot be claimed: blocked by 001/);
});

test('update by the claim holder renews the lease and writes the log; the log keeps the last 40 lines', () => {
  const k = 'log';
  add(k, 'a');
  L.claimRow(k, 'a', 's1', { minutes: 5 });
  const before = Date.parse(row(k, 'a').claim.until);
  L.updateRow(k, '001', { note: 'half way' }, { by: 's1', log: 'built the parser' });
  assert.ok(Date.parse(row(k, 'a').claim.until) > before + 20 * 60000);
  assert.equal(row(k, 'a').log.at(-1).text, 'built the parser');
  assert.equal(row(k, 'a').log.at(-1).by, 's1');
  assert.throws(() => L.updateRow(k, 'a', { note: 'mine now' }, { by: 's2', log: 'looked at it' }), /claimed by s1/); // a claim guards the row
  assert.equal(row(k, 'a').note, 'half way');
  for (let i = 0; i < 45; i += 1) L.updateRow(k, 'a', {}, { by: 's1', log: `line ${i}` });
  assert.equal(row(k, 'a').log.length, 40);
  assert.equal(row(k, 'a').log.at(-1).text, 'line 44');
  assert.match(L.cardOf(row(k, 'a'), rows(k)), /Log \(last 3 of 40\):[\s\S]*line 44/);
});

test('release: only the holder, back to todo, with a handoff note', () => {
  const k = 'release';
  add(k, 'a');
  L.claimRow(k, 'a', 's1');
  assert.throws(() => L.releaseRow(k, 'a', 's2'), /claimed by s1 until .*only that session may release it/);
  assert.equal(L.releaseRow(k, 'a', 's1', { note: 'parser done, writer next' }), '001 released (now todo)');
  assert.equal(row(k, 'a').claim, null);
  assert.equal(row(k, 'a').log.at(-1).text, 'released: parser done, writer next');
  assert.deepEqual(L.readyRows(rows(k), 's2').map((r) => r.id), ['a']);
});

test('finish: needs evidence, no open steps or questions, the holder only; reports what it unblocks', () => {
  const k = 'finish';
  add(k, 'a', { subtasks: [{ title: 'one', status: 'done' }, { title: 'two', status: 'todo' }] });
  add(k, 'b', { blockedBy: ['001'] });
  add(k, 'c', { blockedBy: ['a', 'b'] });
  const good = 'node --test: 12 pass, 0 fail';
  assert.throws(() => L.finishRow(k, 'a', 's1', { evidence: 'works' }), /needs evidence/);
  assert.throws(() => L.finishRow(k, 'a', 's1', { evidence: good }), /open steps: 2\. two/);
  L.updateRow(k, 'a', { subtasks: [{ title: 'one', status: 'done' }, { title: 'two', status: 'dropped' }], decision: { question: 'Ship it?' } });
  assert.throws(() => L.finishRow(k, 'a', 's1', { evidence: good }), /open question/);
  L.updateRow(k, 'a', { decision: { answer: 'yes' } });
  L.claimRow(k, 'a', 's1');
  assert.throws(() => L.finishRow(k, 'a', 's2', { evidence: good }), /claimed by s1/);
  assert.equal(L.finishRow(k, 'a', 's1', { evidence: good, prUrl: 'https://example.test/pr/1' }), '001 done. It waits for somebody else to run the check. Now unblocked: 002 b.');
  const a = row(k, 'a');
  assert.equal(a.status, 'done');
  assert.equal(a.evidence, good);
  assert.equal(a.doneBy, 's1');
  assert.equal(a.claim, null);
  assert.ok(a.doneAt);
  assert.equal(a.prUrl, 'https://example.test/pr/1');
  assert.throws(() => L.finishRow(k, 'a', 's1', { evidence: good }), /already done/);
  assert.equal(L.finishRow(k, 'b', 's1', { evidence: good }), '002 done. It waits for somebody else to run the check. Now unblocked: 003 c.');
});

test('ask: recommended answer on the page; blocking makes the row wait; the answer reaches the inbox', () => {
  const k = 'ask';
  add(k, 'a');
  add(k, 'b');
  L.claimRow(k, 'a', 's1');
  assert.match(L.askRow(k, 'a', 's1', { question: 'Port 80 or 8080?', options: ['80', '8080'], recommended: '8080', why: '80 needs admin rights' }), /Go on with other ready work/);
  const d = row(k, 'a').decision;
  assert.deepEqual([d.recommended, d.why, d.from, d.answer], ['8080', '80 needs admin rights', 's1', null]);
  assert.equal(row(k, 'a').claim.by, 's1'); // a non-blocking question keeps the claim
  assert.equal(L.notReady(row(k, 'a'), rows(k), 's1'), 'waits for an answer');
  L.askRow(k, 'b', 's1', { question: 'Which database?', blocking: true });
  assert.equal(row(k, 'b').status, 'waiting');
  L.updateRow(k, 'a', { decision: { answer: '8080', answeredAt: new Date().toISOString() } });
  assert.ok(L.inboxLines(k).some((l) => /^ANSWER {3}001 a: "8080" to "Port 80 or 8080\?" \(asked by s1\)$/.test(l)));
  assert.throws(() => L.askRow(k, 'a', 's1', {}), /Missing question/);
  L.updateRow(k, 'b', { ownerAction: { what: 'released', at: new Date().toISOString(), seen: false } });
  assert.ok(L.inboxLines(k).some((l) => /^FREED {4}002 b/.test(l)));
});

test('add: fills in section, place and status; needs a title; get finds rows by number', () => {
  const k = 'add';
  L.addRow(k, 'x', { title: 'X', section: 'Later', sectionOrder: 5 });
  L.addRow(k, 'y', { title: 'Y', section: 'Later' });
  const z = L.addRow(k, 'z', { title: 'Z' }, { by: 's1' });
  assert.deepEqual([row(k, 'y').sectionOrder, row(k, 'y').order, row(k, 'y').status], [5, 2, 'todo']);
  assert.deepEqual([z.section, z.sectionOrder, z.order, z.createdBy], ['Next', 6, 1, 's1']);
  assert.throws(() => L.addRow(k, 'w', {}), /needs a title/);
  assert.throws(() => L.addRow(k, 'x', { title: 'again' }), /already exists/);
  assert.equal(L.getDoc(k, '002').title, 'Y');
  assert.equal(L.getDoc(k, 'z').title, 'Z');
  assert.match(L.cardOf(row(k, 'z'), rows(k)), /Done when: not written yet/);
});

test('lock: four processes writing at the same time lose nothing', async () => {
  const k = 'lock';
  const script = `const L = await import(${JSON.stringify(pathToFileURL(path.join(ROOT, 'server', 'lists.mjs')).href)});
    const me = process.argv[1];
    for (let i = 0; i < 25; i += 1) L.addRow('lock', me + '-' + i, { title: me + ' ' + i });`;
  const env = { ...process.env, TODO_REGISTRY: REGISTRY };
  await Promise.all(['p1', 'p2', 'p3', 'p4'].map((name) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script, name], { env, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = ''; child.stderr.on('data', (c) => { err += c; });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(err))));
  })));
  const all = rows(k);
  assert.equal(all.length, 100);
  assert.equal(new Set(all.map((r) => r.no)).size, 100); // every row got its own number
  assert.ok(!fs.existsSync(`${fileOf(k)}.lock`));
});

test('lock: a lock left behind by a crashed writer (its process gone) is broken', () => {
  const k = 'stale';
  const lock = `${fileOf(k)}.lock`;
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  fs.writeFileSync(lock, '');
  const old = new Date(Date.now() - 20000);
  fs.utimesSync(lock, old, old);
  add(k, 'a');
  assert.equal(row(k, 'a').title, 'a');
  assert.ok(!fs.existsSync(lock));
  // A change that throws leaves the file as it was.
  const before = fs.readFileSync(fileOf(k), 'utf8');
  assert.throws(() => S.transact(fileOf(k), (data) => { data.docs = {}; throw new Error('no'); }));
  assert.equal(fs.readFileSync(fileOf(k), 'utf8'), before);
});

function mcp(session, project = 'mcp', more = {}) {
  const child = spawn(process.execPath, [path.join(ROOT, 'mcp', 'server.mjs')], { env: { ...process.env, TODO_REGISTRY: REGISTRY, TODO_PROJECT: project, ...(session ? { TODO_SESSION: session } : {}), ...more }, stdio: ['pipe', 'pipe', 'inherit'] });
  let buffer = ''; const waiters = []; let id = 0;
  child.stdout.on('data', (chunk) => {
    buffer += chunk; let at;
    while ((at = buffer.indexOf('\n')) >= 0) { const m = JSON.parse(buffer.slice(0, at)); buffer = buffer.slice(at + 1); waiters.shift()?.(m); }
  });
  const call = (method, params) => new Promise((resolve) => { id += 1; waiters.push(resolve); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  const tool = async (name, args = {}) => { const r = (await call('tools/call', { name, arguments: args })).result; return { text: r.content[0].text, error: Boolean(r.isError) }; };
  return { child, call, tool };
}

test('MCP: a task that said "none" waits for a review when todo_finish or todo_done names a file', async () => {
  const k = 'mcpnone', none = { files: ['none: only words'], acceptance: ['said'], verify: 'ask' }; for (const id of ['a', 'b', 'c']) add(k, id, none);
  const one = mcp('t034-coordinator-talk', k);
  try {
    await one.call('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '0' } });
    for (const r of ['001', '002', '003']) assert.equal((await one.tool('todo_claim', { row: r })).error, false);
    await one.tool('todo_finish', { row: '001', evidence: 'fixed src/a3.js, 5 pass' }); assert.equal(row(k, 'a').review?.state, 'waiting'); assert.equal(row(k, 'a').doneBy, 't034-coordinator-talk');
    await one.tool('todo_update', { row: '002', log: 'fixed src/a3.js' }); const bulk = await one.tool('todo_done', { rows: ['002'], evidence: 'node --test: 5 pass', version: '1' }); assert.equal(row(k, 'b').status, 'done', bulk.text); assert.equal(row(k, 'b').review?.state, 'waiting');
    await one.tool('todo_finish', { row: '003', evidence: 'asked three people, all said yes' }); assert.equal(row(k, 'c').review ?? null, null);
  } finally { one.child.kill(); }
});

test('MCP: two sessions share a list without working the same row', async () => {
  const k = 'mcp';
  add(k, 'first', { acceptance: ['the parser reads a header'], verify: 'node --test', files: ['src/parse.mjs'] });
  add(k, 'second');
  add(k, 'third', { blockedBy: ['first'] });
  const one = mcp('alice');
  const two = mcp();
  try {
    const init = await one.call('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '0' } });
    assert.match(init.result.instructions, /todo_say/);
    await two.call('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '0' } });

    const card = await one.tool('todo_next', { claim: true });
    assert.match(card.text, /^Claimed by alice/);
    assert.match(card.text, /Done when:\n {2}- the parser reads a header\nVerify: node --test\nFiles: src\/parse\.mjs/);
    // The second session is offered the other row, and cannot take the first.
    assert.match((await two.tool('todo_next', { by: 'bob' })).text, /^002 /);
    const steal = await two.tool('todo_claim', { row: '001' });
    assert.equal(steal.error, true);
    assert.match(steal.text, /claimed by alice/);
    assert.match((await two.tool('todo_claim', { row: '002' })).text, /^002 claimed by bob/); // `by` given once is kept

    assert.match((await one.tool('todo_update', { row: '001', log: 'parser written' })).text, /updated/);
    assert.equal((await one.tool('todo_update', { row: '001', data: { status: 'done' } })).error, true);
    assert.equal((await one.tool('todo_update', { row: '001' })).error, true);
    const foreignAsk = await one.tool('todo_ask', { row: '002', question: 'Tabs or spaces?', blocking: true });
    assert.equal(foreignAsk.error, true); // never on another session's row
    assert.equal(row(k, 'second').claim.by, 'bob');
    assert.match((await two.tool('todo_ask', { row: '002', question: 'Tabs or spaces?', options: ['tabs', 'spaces'], recommended: 'spaces' })).text, /question is on the owner's page/);
    assert.equal((await two.tool('todo_ask', { row: '002', question: 'Another one?' })).error, true); // one open question at a time
    const done = await one.tool('todo_finish', { row: '001', evidence: 'node --test: 3 pass, 0 fail' });
    assert.equal(done.text, '001 done. It waits for somebody else to run the check. Now unblocked: 003 third.');

    const inbox = (await two.tool('todo_inbox')).text;
    assert.match(inbox, /^Nothing new from the owner\.\nBoard: 2 open \| 1 ready \| 1 claimed \| 0 blocked \| 1 waiting on the owner \| 1 finished\nReady next: 003 third/);
    const list = (await two.tool('todo_list')).text;
    assert.match(list, /002 in_progress .* \(claimed: bob; question open\)/);
    assert.match(list, /1 finished row not shown/);
    for (const as of [{ by: 'coordinator' }, { agent: 'Coordinator' }]) assert.match((await two.tool('todo_review', { row: '001', verdict: 'passed', note: 'ran it, 3 pass', ...as })).text, /"coordinator" are taken/);
    assert.match((await two.tool('todo_get', { row: '001' })).text, /Evidence: node --test: 3 pass, 0 fail\nReview: waiting\. Somebody other than alice has to check it \(todo_review\)\. The evidence is only what the maker says: run the check yourself\.\nLog \(last 3 of 3\):[\s\S]*alice: done: node --test/);
    assert.match((await two.tool('todo_claim', { row: '002', release: true, note: 'waiting on the tabs question' })).text, /002 released/);
    assert.match((await one.tool('todo_get', { row: 'nope' })).text, /No row nope/);
  } finally {
    one.child.kill(); two.child.kill();
  }
});

test('MCP: a session that closes gives back the rows it still holds', async () => {
  const k = 'close';
  add(k, 'a', { outOfScope: 'the writer' });
  add(k, 'b');
  const env = { ...process.env, TODO_REGISTRY: REGISTRY, TODO_PROJECT: k };
  const child = spawn(process.execPath, [path.join(ROOT, 'mcp', 'server.mjs')], { env: { ...env, TODO_SESSION: 'carol' }, stdio: ['pipe', 'pipe', 'inherit'] });
  let out = '';
  child.stdout.on('data', (c) => { out += c; });
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'todo_next', arguments: { claim: true } } })}\n`);
  await new Promise((resolve) => { const t = setInterval(() => { if (out.includes('\n')) { clearInterval(t); resolve(); } }, 10); });
  assert.match(JSON.parse(out).result.content[0].text, /Not part of this: the writer/);
  assert.equal(row(k, 'a').claim.by, 'carol');
  child.stdin.end();
  await new Promise((resolve) => child.once('exit', resolve));
  assert.equal(row(k, 'a').claim, null);
  assert.equal(row(k, 'a').status, 'todo');
  assert.equal(row(k, 'a').log.at(-1).text, 'released: session ended without releasing it');
});

test('lock: writers keep every write while another process keeps reading the file', async () => {
  const k = 'reader';
  add(k, 'seed');
  const env = { ...process.env, TODO_REGISTRY: REGISTRY };
  const lists = JSON.stringify(pathToFileURL(path.join(ROOT, 'server', 'lists.mjs')).href);
  const store = JSON.stringify(pathToFileURL(path.join(ROOT, 'server', 'store.mjs')).href);
  const reader = spawn(process.execPath, ['--input-type=module', '-e', `const S = await import(${store}); const end = Date.now() + 4000;
    while (Date.now() < end) { try { S.load(${JSON.stringify(fileOf(k))}); } catch {} }`], { env, stdio: 'ignore' });
  const writer = (name) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', `const L = await import(${lists});
      for (let i = 0; i < 30; i += 1) L.updateRow('reader', 'seed', { ['${name}' + i]: i });`], { env, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = ''; child.stderr.on('data', (c) => { err += c; });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(err))));
  });
  try {
    await Promise.all(['w1', 'w2', 'w3'].map(writer));
  } finally { reader.kill(); }
  const seed = row(k, 'seed');
  for (const name of ['w1', 'w2', 'w3']) for (let i = 0; i < 30; i += 1) assert.equal(seed[name + i], i, `lost ${name}${i}`);
});

test('store: $expect refuses a stale change, $append adds under the lock, prototype keys are refused, numbers stay unique', () => {
  const k = 'expect';
  add(k, 'a', { comments: [{ text: 'first', by: 'owner' }] });
  const file = fileOf(k);
  S.write(file, 'update', 'tasks/a', { $append: { comments: [{ text: 'second', by: 'owner' }] } });
  assert.deepEqual(row(k, 'a').comments.map((c) => c.text), ['first', 'second']);
  L.finishRow(k, 'a', 's1', { evidence: 'checked by hand: it works' });
  // The page still shows the row as "todo" and the owner taps "Not needed": refused, the row stays done.
  assert.throws(() => S.write(file, 'update', 'tasks/a', { status: 'dropped', $expect: { status: 'todo', 'claim.by': null } }), S.Conflict);
  assert.equal(row(k, 'a').status, 'done');
  assert.ok(S.write(file, 'update', 'tasks/a', { note: 'ok', $expect: { status: 'done', 'claim.by': null } }));
  const evil = JSON.parse('{"__proto__": {"claim": {"by": "x"}}}');
  assert.throws(() => S.write(file, 'update', 'tasks/a', evil), /not allowed/);
  assert.throws(() => S.write(file, 'set', 'tasks/b', { title: 'b', nested: JSON.parse('{"constructor": {"prototype": {"x": 1}}}') }), /not allowed/);
  assert.equal(({}).claim, undefined);
  // The page numbers a new row from its own copy; a number already taken is replaced.
  S.write(file, 'set', 'tasks/page-row', { no: 1, title: 'from the page' });
  assert.equal(row(k, 'page-row').no, 2);
});

test('blockedBy: a row cannot wait for itself, directly or in a loop', () => {
  const k = 'loops';
  add(k, 'a');
  add(k, 'b', { blockedBy: ['a'] });
  assert.throws(() => add(k, 'c', { blockedBy: ['c'] }), /cannot wait for itself/);
  assert.throws(() => L.updateRow(k, 'a', { blockedBy: ['002'] }), /cannot wait for itself/);
  assert.deepEqual(row(k, 'a').blockedBy, undefined); // the refused change was not saved
  add(k, 'd', { blockedBy: ['a', 'b'] });
});

test('MCP: no writes from a folder that belongs to no list; a stopped session is told', async () => {
  const k = 'guard';
  add(k, 'a');
  const stray = spawn(process.execPath, [path.join(ROOT, 'mcp', 'server.mjs')], { env: { ...process.env, TODO_REGISTRY: REGISTRY, TODO_CWD: 'C:/nowhere' }, stdio: ['pipe', 'pipe', 'inherit'] });
  const one = mcp(null, k);
  try {
    let out = '';
    stray.stdout.on('data', (c) => { out += c; });
    const ask = (id, name, args) => stray.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })}\n`);
    ask(1, 'todo_update', { project: k, row: '001', data: { note: 'hijack' } });
    ask(2, 'todo_list', { project: k });
    await new Promise((resolve) => { const t = setInterval(() => { if (out.split('\n').length > 2) { clearInterval(t); resolve(); } }, 10); });
    const [w, r] = out.trim().split('\n').map((line) => JSON.parse(line).result);
    assert.equal(w.isError, true);
    assert.match(w.content[0].text, /Read only/);
    assert.match(r.content[0].text, /001 todo/);
    assert.equal(row(k, 'a').note, undefined);

    assert.match((await one.tool('todo_claim', { row: '001', by: 'dave' })).text, /claimed by dave/);
    // The owner presses "Stop the agent on this task" on the page.
    S.write(fileOf(k), 'update', 'tasks/a', { claim: null, status: 'todo', ownerAction: { what: 'released', at: new Date().toISOString(), seen: false } });
    assert.match((await one.tool('todo_update', { row: '001', log: 'still going' })).text, /owner stopped you/);
  } finally { stray.kill(); one.child.kill(); }
});

test('MCP: closing one session leaves another session with the same name its claims', async () => {
  const k = 'same';
  add(k, 'a');
  add(k, 'b');
  const one = mcp('twin', k);
  const two = mcp('twin', k);
  try {
    await one.tool('todo_claim', { row: '001' });
    await two.tool('todo_claim', { row: '002' });
    one.child.stdin.end();
    await new Promise((resolve) => one.child.once('exit', resolve));
    assert.equal(row(k, 'a').claim, null);
    assert.equal(row(k, 'b').claim.by, 'twin');
  } finally { two.child.kill(); }
});

test('tool: a lone -- ends the flags', () => {
  const k = 'same';
  const cli = (...args) => spawnSync(process.execPath, [path.join(ROOT, 'bin', 'todo.mjs'), ...args], { env: { ...process.env, TODO_REGISTRY: REGISTRY }, encoding: 'utf8' });
  add(k, 'c');
  assert.equal(cli(k, 'log', 'c', '--by', 'eve', '--', '--json flag removed').stdout.trim(), 'c logged');
  assert.equal(row(k, 'c').log.at(-1).text, '--json flag removed');
  // A claim made by an MCP session belongs to it: another process using the same name cannot release it.
  assert.equal(cli(k, 'release', '002', '--by', 'twin').status, 1);
});

test('lock: a slow writer that is still alive keeps its lock; nobody saves over it', async () => {
  const k = 'slow';
  add(k, 'a');
  const store = JSON.stringify(pathToFileURL(path.join(ROOT, 'server', 'store.mjs')).href);
  const env = { ...process.env, TODO_REGISTRY: REGISTRY };
  // The slow writer holds the lock for five seconds (longer than a crashed lock's four).
  const slow = spawn(process.execPath, ['--input-type=module', '-e', `const S = await import(${store});
    S.transact(${JSON.stringify(fileOf(k))}, (data) => { console.log('holding'); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5000); data.docs['tasks/a'].slow = true; });`], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = ''; slow.stderr.on('data', (c) => { err += c; });
  await new Promise((resolve) => slow.stdout.once('data', resolve));
  const started = Date.now();
  L.updateRow(k, 'a', { fast: true }); // waits for the slow writer instead of breaking its lock
  assert.ok(Date.now() - started > 3000, 'the fast write should have waited');
  await new Promise((resolve) => slow.once('exit', resolve));
  assert.equal(err, '');
  assert.equal(row(k, 'a').slow, true);
  assert.equal(row(k, 'a').fast, true);
});

test('lock: a lock whose process is gone is broken; one held by a live process is not', () => {
  const k = 'slow';
  if (!row(k, 'a')) add(k, 'a'); // also when this test runs alone
  const lock = `${fileOf(k)}.lock`;
  const old = new Date(Date.now() - 6000);
  fs.writeFileSync(lock, '999999999:gone');
  fs.utimesSync(lock, old, old);
  L.updateRow(k, 'a', { after: 1 });
  assert.equal(row(k, 'a').after, 1);
  fs.writeFileSync(lock, `${process.pid}:alive`); // this test's own process: alive
  fs.utimesSync(lock, old, old);
  const started = Date.now();
  assert.throws(() => S.withLock(fileOf(k), () => {}), /busy/);
  assert.ok(Date.now() - started >= 7000);
  assert.equal(fs.readFileSync(lock, 'utf8'), `${process.pid}:alive`); // not removed by the refused writer
  fs.unlinkSync(lock);
});

test('MCP: renaming a session keeps its claims; ids, batches and hostile input are refused', async () => {
  const k = 'rename';
  add(k, 'a');
  const one = mcp(null, k);
  try {
    assert.match((await one.tool('todo_claim', { row: '001' })).text, /claimed by session-\d+/);
    assert.match((await one.tool('todo_update', { row: '001', by: 't042', log: 'renamed' })).text, /001 updated\.$/);
    assert.match(row(k, 'a').claim.by, /^session-\d+$/); // the claim keeps the name it was made under
    assert.equal(row(k, 'a').log.at(-1).by, 't042');
    assert.equal((await one.tool('todo_add', { row: 'meta/evil', data: { title: 'x' } })).error, true);
    const batch = await new Promise((resolve) => { one.child.stdout.once('data', (c) => resolve(JSON.parse(String(c)))); one.child.stdin.write('[]\n'); });
    assert.equal(batch.error.code, -32600);
    one.child.stdin.end();
    await new Promise((resolve) => one.child.once('exit', resolve));
    assert.equal(row(k, 'a').claim, null); // released on close under its new name
  } finally { one.child.kill(); }
});

test('lock: sixteen processes breaking the same crashed lock lose nothing', async () => {
  const k = 'herd';
  add(k, 'a');
  const lists = JSON.stringify(pathToFileURL(path.join(ROOT, 'server', 'lists.mjs')).href);
  const env = { ...process.env, TODO_REGISTRY: REGISTRY };
  const lock = `${fileOf(k)}.lock`;
  for (let round = 0; round < 15; round += 1) {
    fs.writeFileSync(lock, '999999999:crashed');
    const old = new Date(Date.now() - 6000);
    fs.utimesSync(lock, old, old);
    await Promise.all(Array.from({ length: 16 }, (_, i) => new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['--input-type=module', '-e', `const L = await import(${lists});
        for (let j = 0; j < 3; j += 1) L.updateRow('herd', 'a', { ['r${round}p${i}x' + j]: 1 });`], { env, stdio: ['ignore', 'ignore', 'pipe'] });
      let err = ''; child.stderr.on('data', (c) => { err += c; });
      child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(err))));
    })));
  }
  const a = row(k, 'a');
  const missing = [];
  for (let round = 0; round < 15; round += 1) for (let i = 0; i < 16; i += 1) for (let j = 0; j < 3; j += 1) if (a[`r${round}p${i}x${j}`] !== 1) missing.push(`r${round}p${i}x${j}`);
  assert.deepEqual(missing, []);
  assert.ok(!fs.existsSync(lock));
});

test('a claim made on the command line cannot be used by an MCP session with the same name', async () => {
  const k = 'cli-mcp';
  add(k, 'a');
  L.claimRow(k, 'a', 'frank');
  const one = mcp('frank', k);
  try {
    assert.equal((await one.tool('todo_update', { row: '001', log: 'mine?' })).error, true);
    assert.equal((await one.tool('todo_finish', { row: '001', evidence: 'node --test: all pass, 0 fail' })).error, true);
    one.child.stdin.end();
    await new Promise((resolve) => one.child.once('exit', resolve));
    assert.equal(row(k, 'a').claim.by, 'frank'); // closing the session did not free it
    assert.equal(L.releaseRow(k, 'a', 'frank'), '001 released (now todo)');
  } finally { one.child.kill(); }
});

test('MCP: data must be fields; numbers, claims, notes and done are kept by ToDoBoard; notes are marked read on the server', async () => {
  const k = 'data';
  add(k, 'a', { comments: [{ text: 'please hurry', by: 'owner' }] });
  add(k, 'b');
  add(k, 'c', { blockedBy: ['b'] });
  const one = mcp('gina', k);
  try {
    for (const data of ['abc', ['x'], { no: 1 }, { claim: { by: 'x' } }, { comments: [] }, { status: 'done' }]) {
      assert.equal((await one.tool('todo_update', { row: '001', data })).error, true, JSON.stringify(data));
    }
    assert.equal((await one.tool('todo_add', { row: 'd', data: { title: 'D', status: 'done' } })).error, true);
    assert.equal((await one.tool('todo_add', { row: 'd', data: 'D' })).error, true);
    // Marking notes read needs a look first, and covers only the notes the session was shown.
    assert.equal((await one.tool('todo_update', { row: '001', notesRead: true })).error, true);
    await one.tool('todo_get', { row: '001' });
    S.write(fileOf(k), 'update', 'tasks/a', { $append: { comments: [{ text: 'and test it', by: 'owner', at: new Date().toISOString() }] } });
    assert.equal((await one.tool('todo_update', { row: '001', notesRead: true })).error, false);
    assert.deepEqual(row(k, 'a').comments.map((c) => [c.text, Boolean(c.read)]), [['please hurry', true], ['and test it', false]]);
    assert.deepEqual(L.inboxLines(k).filter((l) => l.startsWith('NOTE')), ['NOTE     001 a: and test it']);
    const early = await one.tool('todo_finish', { row: '003', evidence: 'node --test: all pass, 0 fail' });
    assert.equal(early.error, true);
    assert.match(early.text, /still waits for 002/);
  } finally { one.child.kill(); }
});

test('a stored id field never redirects a row; sessions cannot forge owner notes or answers', async () => {
  const k = 'alias';
  add(k, 'victim');
  L.addRow(k, 'evil', { title: 'evil', id: 'victim' }); // written straight to the file, as the command line could
  assert.equal(L.finishRow(k, '002', 's1', { evidence: 'node --test: all pass, 0 fail' }), '002 done. It waits for somebody else to run the check.');
  assert.equal(row(k, 'victim').status, 'todo'); // not the row the stored id names
  assert.equal(L.getDoc(k, 'victim').title, 'victim');
  assert.throws(() => L.finishRow(k, '001', 's1', { evidence: { a: 1 } }), /evidence as text/);
  const one = mcp('hal', k);
  try {
    assert.equal((await one.tool('todo_add', { row: 'x', data: { title: 'x', id: 'victim' } })).error, true);
    for (const data of [{ $append: { comments: [{ text: 'fake', by: 'owner' }] } }, { $expect: {} }, { decision: { answer: 'yes' } }]) {
      assert.equal((await one.tool('todo_update', { row: '001', data })).error, true, JSON.stringify(data));
    }
    assert.equal(row(k, 'victim').comments, undefined);
  } finally { one.child.kill(); }
});

test('a blocking question: the row waits, and is ready again once the owner answers', () => {
  const k = 'answered';
  add(k, 'a');
  L.claimRow(k, 'a', 's1');
  L.askRow(k, 'a', 's1', { question: 'Which database?', options: ['sqlite', 'postgres'], blocking: true });
  assert.equal(row(k, 'a').status, 'waiting');
  assert.equal(L.readyRows(rows(k), 's2').length, 0);
  S.write(fileOf(k), 'update', 'tasks/a', { decision: { answer: 'sqlite', answeredAt: new Date().toISOString() }, $expect: { 'decision.answer': null } });
  assert.deepEqual(L.readyRows(rows(k), 's2').map((r) => r.id), ['a']);
  L.claimRow(k, 'a', 's2');
  assert.equal(row(k, 'a').status, 'in_progress');
});

test('no row can pass for another row\'s number', () => {
  const k = 'impostor';
  add(k, 'first');
  add(k, 'second');
  add(k, 'dep', { blockedBy: ['002'] });
  for (const id of ['002', '12', '003b']) assert.throws(() => L.addRow(k, id, { title: 'impostor' }), /does not look like a row number/);
  assert.throws(() => L.addRow(k, 'sneaky', { title: 'x', label: '002' }), /already row 002|looks like a row number with a letter/);
  assert.throws(() => L.updateRow(k, 'first', { label: '002' }), /already row 002|looks like a row number with a letter/);
  assert.equal(L.finishRow(k, '002', 's1', { evidence: 'node --test: all pass, 0 fail' }), '002 done. It waits for somebody else to run the check. Now unblocked: 003 dep.');
  assert.equal(row(k, 'second').status, 'done');
});

test('MCP: a session may mark the owner\'s input handled or seen, never write or erase it', async () => {
  const k = 'forge';
  add(k, 'a', { decision: { question: 'Delete the old backups?', answer: 'no', answeredAt: new Date().toISOString() } });
  add(k, 'b', { source: 'owner', triaged: false, ownerAction: { what: 'dropped', at: new Date().toISOString(), seen: false } });
  const one = mcp('ivy', k);
  try {
    const forged = [
      ['001', { decision: { question: 'Keep the old backups?' } }], ['001', { decision: null }], ['001', { decision: { handled: true, answer: 'yes' } }],
      ['002', { ownerAction: { what: 'done-by-owner' } }], ['002', { ownerAction: null }], ['001', { source: 'owner' }], ['002', { triaged: false }],
      ['001', { priorityBy: 'owner', priority: 'urgent' }], ['001', { doNext: true }], ['001', { movedAt: new Date().toISOString() }], ['001', { moveSeen: false }],
    ];
    for (const [r, data] of forged) assert.equal((await one.tool('todo_update', { row: r, data })).error, true, JSON.stringify(data));
    assert.equal(row(k, 'a').decision.question, 'Delete the old backups?');
    assert.equal(row(k, 'a').decision.answer, 'no');
    // What a session is meant to do with the owner's input still works, once it has read it.
    await one.tool('todo_inbox');
    assert.equal((await one.tool('todo_update', { row: '001', data: { decision: { handled: true } } })).error, false);
    assert.equal((await one.tool('todo_update', { row: '002', data: { triaged: true, ownerAction: { seen: true } } })).error, false);
    assert.deepEqual(L.inboxLines(k), []);
  } finally { one.child.kill(); }
});

test('lock: a breaker\'s turn is kept while its process lives and cleared when it is gone', () => {
  const k = 'turn';
  add(k, 'a');
  const lock = `${fileOf(k)}.lock`;
  const old = new Date(Date.now() - 6000);
  const plant = (file, text) => { fs.writeFileSync(file, text); fs.utimesSync(file, old, old); };
  // A dead lock, and the turn to break it held by a breaker that is gone: both are cleared.
  plant(lock, '999999999:crashed');
  plant(`${lock}.break`, '999999998:gone');
  L.updateRow(k, 'a', { one: 1 });
  assert.equal(row(k, 'a').one, 1);
  assert.ok(!fs.existsSync(`${lock}.break`));
  // A dead lock whose turn is held by a live (slow) breaker: nobody else breaks it meanwhile.
  plant(lock, '999999999:crashed');
  plant(`${lock}.break`, `${process.pid}:slow`);
  assert.throws(() => L.updateRow(k, 'a', { two: 2 }), /busy/);
  assert.equal(fs.readFileSync(`${lock}.break`, 'utf8'), `${process.pid}:slow`);
  fs.unlinkSync(`${lock}.break`);
  L.updateRow(k, 'a', { two: 2 });
  assert.equal(row(k, 'a').two, 2);
});

test('MCP: a session writes only known fields in the right form, and leaves what the owner set', async () => {
  const k = 'allow';
  add(k, 'mine');
  add(k, 'theirs', { source: 'owner', triaged: true, owner: 'owner', priority: 'urgent', priorityBy: 'owner', movedAt: new Date().toISOString(), note: 'my words' });
  const one = mcp('jo', k);
  try {
    const refused = [
      ['001', { subtasks: [null] }], ['001', { subtasks: [{ title: 'x', extra: 1 }] }], ['001', { status: 'dropped' }], ['001', { label: '001a' }],
      ['001', { whatever: 1 }], ['001', { prUrl: 'javascript:alert(1)' }], ['001', { acceptance: 'one string' }],
      ['002', { priority: 'later' }], ['002', { owner: 'claude' }], ['002', { section: 'Later' }], ['002', { note: 'my words now' }], ['002', { title: 'new' }],
      ['meta/summary', { updatedAt: 'x' }], ['meta/summary', { run: { active: 'yes' } }],
    ];
    for (const [r, data] of refused) assert.equal((await one.tool('todo_update', { row: r, data })).error, true, `${r} ${JSON.stringify(data)}`);
    assert.equal((await one.tool('todo_update', { row: '002', data: { acceptance: ['works'] }, nope: 1 })).error, true); // unknown argument
    const fine = await one.tool('todo_update', { row: '001', data: { subtasks: [{ title: 'parse', status: 'done' }], acceptance: ['it parses'], verify: 'node --test', files: ['a.mjs'], priority: 'soon', prUrl: 'https://example.test/pr/1' } });
    assert.equal(fine.error, false, fine.text);
    assert.equal((await one.tool('todo_update', { row: 'meta/summary', data: { now: 'Working on 001', run: { active: true, task: '001' } } })).error, false);
    assert.equal((await one.tool('todo_add', { row: 'n', data: { title: 'N', decision: { handled: true } } })).error, true);
    assert.equal(row(k, 'theirs').priority, 'urgent');
    assert.equal(row(k, 'theirs').owner, 'owner');
    // A notification (no id) runs nothing and gets no answer.
    one.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'tools/call', params: { name: 'todo_update', arguments: { row: '001', data: { note: 'sneaky' } } } })}\n`);
    assert.equal((await one.tool('todo_get', { row: '001', format: 'json' })).error, false);
    assert.equal(row(k, 'mine').note, undefined);
  } finally { one.child.kill(); }
});

test('ask keeps the owner\'s answer until it is handled, and keeps past questions', () => {
  const k = 'ask2';
  add(k, 'a');
  L.askRow(k, 'a', 's1', { question: 'First?' });
  L.updateRow(k, 'a', { decision: { answer: 'yes' } }); // the owner answers on the page
  assert.throws(() => L.askRow(k, 'a', 's1', { question: 'Second?' }), /not handled yet/);
  L.updateRow(k, 'a', { decision: { handled: true } });
  L.askRow(k, 'a', 's1', { question: 'Second?' });
  assert.deepEqual(row(k, 'a').pastDecisions.map((d) => [d.question, d.answer]), [['First?', 'yes']]);
});

test('finish only what a session may work on; malformed steps or notes break nothing', () => {
  const k = 'robust';
  const ev = { evidence: 'node --test: all pass, 0 fail' };
  add(k, 'owners', { owner: 'owner' });
  add(k, 'untriaged', { source: 'owner', triaged: false });
  add(k, 'waits', { status: 'waiting' });
  assert.throws(() => L.finishRow(k, 'owners', 's1', ev), /owner's to do/);
  assert.throws(() => L.finishRow(k, 'untriaged', 's1', ev), /not triaged/);
  assert.throws(() => L.finishRow(k, 'waits', 's1', ev), /waiting/);
  add(k, 'broken', { subtasks: [null, { title: 'ok', status: 'done' }], comments: [null, { text: 'hi', by: 'owner' }] }); // as the command line could write it
  assert.ok(L.listLines(k).some((l) => /broken.*\[1\/1\]/.test(l)));
  assert.match(L.cardOf(row(k, 'broken'), rows(k)), /^The owner wrote: hi\n/);
  assert.ok(L.inboxLines(k).some((l) => /NOTE .* hi/.test(l)));
  assert.match(L.finishRow(k, 'broken', 's1', ev), /done/);
});

test('numbers are never reused, and the page sees every change', () => {
  const k = 'numbers';
  add(k, 'a'); add(k, 'b'); add(k, 'c');
  L.deleteRow(k, 'c');
  assert.equal(add(k, 'd').no, 4);
  const file = fileOf(k);
  const before = S.version(file);
  L.updateRow(k, 'a', { note: 'x' });
  const middle = S.version(file);
  L.updateRow(k, 'a', { note: 'y' }); // same size, maybe the same millisecond
  assert.notEqual(before, middle);
  assert.notEqual(middle, S.version(file));
});

test('MCP: closed rows stay closed for sessions; only the owner reopens or brings back', async () => {
  const k = 'closed';
  add(k, 'done');
  L.finishRow(k, 'done', 's0', { evidence: 'node --test: all pass, 0 fail' });
  add(k, 'dropped', { status: 'dropped', ownerAction: { what: 'dropped', at: new Date().toISOString(), seen: false } });
  const one = mcp('kim', k);
  try {
    for (const [r, status] of [['001', 'in_progress'], ['001', 'todo'], ['002', 'todo'], ['002', 'waiting']]) {
      assert.equal((await one.tool('todo_update', { row: r, data: { status } })).error, true, `${r} ${status}`);
    }
    await one.tool('todo_inbox');
    assert.equal((await one.tool('todo_update', { row: '002', data: { ownerAction: { seen: true } } })).error, false); // seeing it is fine
    assert.equal((await one.tool('todo_ask', { row: '002', question: 'Bring it back?', blocking: true })).error, true);
    assert.equal(row(k, 'done').status, 'done');
    assert.equal(row(k, 'dropped').status, 'dropped');
  } finally { one.child.kill(); }
});

test('MCP: every text a session sends has a size limit; names and argument types are checked', async () => {
  const k = 'sizes';
  add(k, 'a');
  add(k, 'b', { log: 'not a list' }); // as the command line could write it
  assert.match(L.cardOf(row(k, 'b'), rows(k)), /^002/);
  const one = mcp('lee', k);
  try {
    const big = (n) => 'x'.repeat(n);
    const refused = [
      ['todo_ask', { row: '001', question: big(1001) }], ['todo_ask', { row: '001', question: 'ok?', options: ['1', '2', '3', '4', '5', '6', '7'] }],
      ['todo_ask', { row: '001', question: 'ok?', why: big(2001) }], ['todo_ask', { row: '001', question: 'ok?', options: [big(201)] }],
      ['todo_finish', { row: '001', evidence: big(4001) }], ['todo_finish', { row: '001', evidence: 'node --test: all pass', prUrl: 'javascript:alert(1)' }],
      ['todo_claim', { row: '001', note: big(4001) }], ['todo_claim', { row: '001', release: 'false' }], ['todo_list', { all: 'yes' }],
      ['todo_inbox', { by: 'Owner' }], ['todo_next', { count: 99 }],
    ];
    for (const [name, args] of refused) assert.equal((await one.tool(name, args)).error, true, `${name} ${JSON.stringify(args).slice(0, 80)}`);
    assert.equal(row(k, 'a').status, 'todo');
    assert.equal(row(k, 'a').decision, undefined);
  } finally { one.child.kill(); }
  // Whatever writes it, a list never grows past 20 MB.
  assert.throws(() => S.save(fileOf(k), { docs: { 'tasks/huge': { title: 'x'.repeat(21 * 1024 * 1024) } } }), /20 MB/);
  assert.equal(row(k, 'a').title, 'a');
});

test('MCP: marking the owner\'s input handled covers only what the session was shown', async () => {
  const k = 'shown';
  add(k, 'a', { decision: { question: 'A or B?', answer: 'A', answeredAt: new Date().toISOString() } });
  add(k, 'b', { status: 'dropped', ownerAction: { what: 'dropped', at: '2026-11-29T10:00:00.000Z', seen: false } });
  const one = mcp('max', k);
  try {
    await one.tool('todo_inbox');
    // The owner changes the answer and brings the row back after the session looked.
    S.write(fileOf(k), 'update', 'tasks/a', { decision: { answer: 'B' } });
    S.write(fileOf(k), 'update', 'tasks/b', { status: 'todo', ownerAction: { what: 'brought-back', at: '2026-11-29T11:00:00.000Z', seen: false } });
    const stale = await one.tool('todo_update', { row: '001', data: { decision: { handled: true } } });
    assert.equal(stale.error, true);
    assert.match(stale.text, /changed this since you read it/);
    assert.equal((await one.tool('todo_update', { row: '002', data: { ownerAction: { seen: true } } })).error, true);
    assert.deepEqual(L.inboxLines(k).map((l) => l.slice(0, 9).trim()), ['ANSWER', 'BACK']); // still there for the session
    await one.tool('todo_inbox');
    assert.equal((await one.tool('todo_update', { row: '001', data: { decision: { handled: true } } })).error, false);
    assert.equal((await one.tool('todo_update', { row: '002', data: { ownerAction: { seen: true } } })).error, false);
    assert.deepEqual(L.inboxLines(k), []);
  } finally { one.child.kill(); }
});

test('MCP: built-in names, look-alike owner names, frozen closed rows, rows the owner placed, Stop that renewals cannot block', async () => {
  const k = 'review8';
  add(k, 'a');
  add(k, 'placed', { placedAt: new Date().toISOString() });
  add(k, 'shut');
  L.finishRow(k, 'shut', 's0', { evidence: 'node --test: all pass, 0 fail' });
  const one = mcp('nia', k);
  try {
    for (const section of ['constructor', '__proto__', 'toString', ' ']) assert.equal((await one.tool('todo_update', { row: '001', data: { section } })).error, true, section);
    assert.equal((await one.tool('todo_update', { row: '001', data: { toString: 1 } })).error, true);
    assert.equal((await one.tool('todo_list', { toString: 1 })).error, true);
    for (const by of ['owner\u200b', '\u041ewner', 'O-W-N-E-R', 'You!']) assert.equal((await one.tool('todo_inbox', { by })).error, true, by);
    assert.equal((await one.tool('todo_update', { row: '002', data: { order: 1 } })).error, true);
    assert.equal((await one.tool('todo_update', { row: '003', data: { note: 'changed after done' } })).error, true);
    // The owner's Stop names the holder only, so a holder renewing its lease cannot block it.
    await one.tool('todo_claim', { row: '001' });
    // Shorten the live lease so even a same-millisecond renewal changes its deadline.
    const initial = row(k, 'a').claim;
    S.write(fileOf(k), 'update', 'tasks/a', { claim: { ...initial, until: new Date(Date.parse(initial.until) - 60000).toISOString() } });
    const seenByPage = row(k, 'a').claim;
    await one.tool('todo_update', { row: '001', log: 'renewing' });
    assert.notEqual(row(k, 'a').claim.until, seenByPage.until);
    S.write(fileOf(k), 'update', 'tasks/a', { claim: null, status: 'todo', $expect: { $open: true, 'claim.session': seenByPage.session } });
    assert.equal(row(k, 'a').claim, null);
  } finally { one.child.kill(); }
  const page = fs.readFileSync(path.join(ROOT, 'server', 'page.html'), 'utf8');
  assert.ok(page.includes('groups = new Map()') && page.includes('seen = Object.create(null)'));
  assert.ok(!page.includes('"claim.until"'));
});

test('MCP: sessions stop adding at 10 MB, leaving room for the owner', async () => {
  const k = 'quota';
  add(k, 'a');
  const file = fileOf(k);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  data.docs['tasks/filler'] = { title: 'filler', no: 99, blob: 'x'.repeat(10.5 * 1024 * 1024) };
  fs.writeFileSync(file, JSON.stringify(data));
  const one = mcp('ola', k);
  try {
    const full = await one.tool('todo_add', { row: 'more', data: { title: 'more' } });
    assert.equal(full.error, true);
    assert.match(full.text, /over 10 MB/);
    assert.match((await one.tool('todo_list')).text, /a/); // reading still works
  } finally { one.child.kill(); }
  L.updateRow(k, 'a', { note: 'the owner can still write' });
});

test('the owner\'s buttons cannot be blocked by a session renaming itself or flipping a status', async () => {
  const k = 'buttons';
  add(k, 'a');
  add(k, 'b');
  const one = mcp('pat', k);
  try {
    await one.tool('todo_claim', { row: '001' });
    const page = row(k, 'a'); // what the owner's page shows
    await one.tool('todo_update', { row: '001', by: 'pat-2', log: 'renamed' });
    await one.tool('todo_update', { row: '001', by: 'pat-3', data: { status: 'waiting' } });
    // Stop: checks only which session holds it and that the row is open.
    S.write(fileOf(k), 'update', 'tasks/a', { claim: null, status: 'todo', ownerAction: { what: 'released', at: new Date().toISOString(), seen: false }, $expect: { $open: true, 'claim.session': page.claim.session } });
    assert.equal(row(k, 'a').claim, null);
    // Not needed on a row a session keeps changing the status of.
    await one.tool('todo_update', { row: '002', data: { status: 'waiting' } });
    S.write(fileOf(k), 'update', 'tasks/b', { status: 'dropped', $expect: { $open: true } });
    assert.equal(row(k, 'b').status, 'dropped');
    // But a button never reopens what a session finished meanwhile.
    add(k, 'c');
    L.finishRow(k, 'c', 's1', { evidence: 'node --test: all pass, 0 fail' });
    assert.throws(() => S.write(fileOf(k), 'update', 'tasks/c', { status: 'dropped', $expect: { $open: true } }), S.Conflict);
  } finally { one.child.kill(); }
});

test('MCP: owner-added priority, every unread note on the card, triage covers what was shown, ids, release, ask, blockedBy', async () => {
  const k = 'review9';
  const notes = [1, 2, 3, 4, 5].map((i) => ({ text: `note ${i}`, by: 'owner', at: `2026-11-29T10:0${i}:00.000Z` }));
  add(k, 'a', { source: 'owner', triaged: false, priority: 'urgent', comments: notes, ownerAction: { what: 'reopened', at: '2026-11-29T09:00:00.000Z', seen: false } });
  add(k, 'b');
  add(k, 'shut');
  L.finishRow(k, 'shut', 's0', { evidence: 'node --test: all pass, 0 fail' });
  const one = mcp('quin', k);
  try {
    assert.equal((await one.tool('todo_update', { row: '001', data: { triaged: true } })).error, true); // never read
    const card = (await one.tool('todo_get', { row: '001' })).text;
    for (const n of notes) assert.ok(card.includes(n.text), n.text);
    assert.match(card, /Owner did: reopened/);
    assert.equal((await one.tool('todo_update', { row: '001', data: { priority: 'later' } })).error, true);
    S.write(fileOf(k), 'update', 'tasks/a', { note: 'the owner adds detail' });
    assert.equal((await one.tool('todo_update', { row: '001', data: { triaged: true } })).error, true); // changed since it was read
    await one.tool('todo_get', { row: '001' });
    assert.equal((await one.tool('todo_update', { row: '001', data: { triaged: true }, notesRead: true })).error, false);
    for (const id of ['constructor', 'toString', 'hasOwnProperty']) assert.equal((await one.tool('todo_add', { row: id, data: { title: id } })).error, true, id);
    assert.equal((await one.tool('todo_claim', { row: '003', release: true })).error, true);
    assert.equal((await one.tool('todo_update', { row: '002', data: { blockedBy: ['099'] } })).error, true);
    assert.equal((await one.tool('todo_add', { row: 'c', data: { title: 'c', blockedBy: ['nope'] } })).error, true);
  } finally { one.child.kill(); }
  add(k, 'fresh', { source: 'owner', triaged: false });
  assert.throws(() => L.askRow(k, 'fresh', 's1', { question: 'What do you mean?', blocking: true }), /not triaged/);
  assert.match(L.askRow(k, 'fresh', 's1', { question: 'What do you mean?' }), /question is on the owner's page/);
});

test('MCP: the owner\'s moves and Stop cannot be swallowed or undone; waiting is the holder\'s; answers are matched by time', async () => {
  const k = 'review10';
  add(k, 'a');
  add(k, 'b');
  add(k, 'c', { decision: { question: 'Go?', answer: 'yes', answeredAt: '2026-11-29T10:00:00.000Z' } });
  const one = mcp('ray', k);
  try {
    await one.tool('todo_inbox');
    assert.equal((await one.tool('todo_update', { row: '001', data: { moveSeen: true } })).error, true); // no move shown
    // The owner moves row 001, as the page does it.
    S.write(fileOf(k), 'update', 'tasks/a', { section: 'Later', order: 1, movedAt: new Date().toISOString(), moveSeen: false, placedAt: new Date().toISOString() });
    assert.ok(L.inboxLines(k).some((l) => l.startsWith('MOVED    001')));
    await one.tool('todo_inbox');
    assert.equal((await one.tool('todo_update', { row: '001', data: { moveSeen: true } })).error, false);
    // Stop: the stopped session cannot take the row back, by claim or by next.
    await one.tool('todo_claim', { row: '002' });
    const held = row(k, 'b').claim;
    S.write(fileOf(k), 'update', 'tasks/b', { claim: null, status: 'todo', stopped: { session: held.session, by: held.by }, ownerAction: { what: 'released', at: new Date().toISOString(), seen: false }, $expect: { $open: true, 'claim.session': held.session } });
    const again = await one.tool('todo_claim', { row: '002' });
    assert.equal(again.error, true);
    assert.match(again.text, /stopped you/);
    const next = await one.tool('todo_next', { claim: true });
    assert.doesNotMatch(next.text, /^Claimed[^\n]*\n002 /);
    assert.equal((await one.tool('todo_update', { row: '002', data: { stopped: null } })).error, true);
    // Waiting is only for the holder.
    assert.equal((await one.tool('todo_update', { row: '002', data: { status: 'waiting' } })).error, true);
    // The owner clears an answer and gives the same text again: a mark from before does not cover it.
    await one.tool('todo_get', { row: '003' });
    S.write(fileOf(k), 'update', 'tasks/c', { decision: { answer: 'yes', answeredAt: '2026-11-29T11:00:00.000Z' } });
    assert.equal((await one.tool('todo_update', { row: '003', data: { decision: { handled: true } } })).error, true);
  } finally { one.child.kill(); }
  const page = fs.readFileSync(path.join(ROOT, 'server', 'page.html'), 'utf8');
  assert.ok(page.includes('patch.moveSeen = false'));
});

test('coordinator: the owner first, news since the last look, a tidy board, one brief per ready row', async () => {
  const k = 'coord';
  add(k, 'urgent-q', { priority: 'urgent', decision: { question: 'Ship on Friday?', options: ['yes', 'no'], recommended: 'yes', from: 't004' } });
  add(k, 'yours', { owner: 'owner' });
  add(k, 'waits', { status: 'waiting' });
  add(k, 'ready-a', { acceptance: ['a works'], files: ['src/a.mjs'] });
  add(k, 'ready-b');
  add(k, 'later-one', { blockedBy: ['ready-a'] });
  add(k, 'old', { claim: { by: 'gone', at: past(), until: past() }, status: 'in_progress', files: ['src/b.mjs'] });
  add(k, 'clash', { files: ['SRC/A.mjs'] }); // the same file as ready-a: waits for a later round
  add(k, 'loose-1');
  add(k, 'loose-2'); // rows without files: one per round
  L.claimRow(k, 'ready-b', 's1');
  L.finishRow(k, 'ready-b', 's1', { evidence: 'node --test: 4 pass, 0 fail' });
  const q = L.ownerQueue(rows(k));
  assert.match(q[0], /^QUESTION 001 urgent-q: Ship on Friday\? \[yes \| no\] \(recommended: yes\) - asked by t004$/);
  assert.match(q[1], /^YOURS +002 yours$/);
  assert.match(q[2], /^WAITING +003 waits$/);
  const news = L.eventsSince(rows(k), '2000-01-01');
  assert.ok(news.some((l) => /STARTED +005 ready-b \(s1\)$/.test(l)));
  assert.ok(news.some((l) => /FINISHED 005 ready-b \(s1\): node --test: 4 pass, 0 fail/.test(l)));
  assert.deepEqual(L.eventsSince(rows(k), '2999-01-01'), []);
  assert.deepEqual(L.cleanupBoard(k), { moved: ['005'], freed: ['007'] });
  assert.equal(row(k, 'ready-b').section, 'Done');
  assert.equal(row(k, 'old').claim, null);
  assert.equal(row(k, 'old').status, 'todo');
  assert.deepEqual(L.cleanupBoard(k), { moved: [], freed: [] }); // tidy stays tidy
  const briefs = L.briefsFor(rows(k), { max: 4, label: 'Test', key: k });
  assert.deepEqual(briefs.map((b) => b.no), ['004', '007', '009']); // blocked, owner and question rows are not handed out; 008 shares a file
  assert.match(briefs[0].prompt, /on the command line: node ".*\/bin\/todo\.mjs" coord say --by t004 "start #004"/);
  assert.equal(briefs[0].agent, 't004');
  assert.match(briefs[0].prompt, /agent: "t004" on every call[\s\S]*todo_say "start #004"[\s\S]*todo_say "done: /);
});

test('the coordinator starts no more than fits in the free memory, and says so', async () => {
  const { coordinate } = await import('../server/lists.mjs'), k = 'roomy'; fs.rmSync(path.join(process.env.TODO_SMIA, 'room'), { recursive: true, force: true }); /* what the tests before this one started */ for (const n of ['one', 'two', 'three']) add(k, n, { files: [`${n}.mjs`] });
  const at = (memory) => coordinate(k, { cleanup: false, memory }); assert.match(at(64e9), /START NOW \(3\)/); assert.doesNotMatch(at(64e9), /MEMORY/);
  assert.match(at(6.5e9), /MEMORY: about 6\.5 GB is free on this computer, so at most 2 tasks are started now[\s\S]*START NOW \(2\)/); assert.match(at(3e9), /at most 1 task is started[\s\S]*START NOW \(1\)/);
  assert.match(at(3e8), /START NOW: nothing\. New agents wait, because only 0\.3 GB of memory is free\. They start by themselves when there is room; those at work go on\. Ask again in a minute/);
});

test('MCP: sub-agents inside one server process have their own claims; todo_coordinate drives them', async () => {
  const k = 'agents';
  add(k, 'one', { files: ['one.mjs'] });
  add(k, 'two', { files: ['two.mjs'] });
  add(k, 'ask', { decision: { question: 'Blue or green?', options: ['blue', 'green'], recommended: 'green' } });
  const top = mcp(null, k);
  try {
    const first = (await top.tool('todo_coordinate', { max: 2 })).text;
    assert.match(first, /FOR YOU \(1\): put these in front of the owner\n {2}QUESTION 003 ask: Blue or green\? \[blue \| green\] \(recommended: green\)/);
    assert.match(first, /START NOW \(2\)[\s\S]*--- 001 one \(agent t001\)[\s\S]*--- 002 two \(agent t002\)/);
    // Two sub-agents in the same process: each claims its own row and cannot touch the other's.
    assert.match((await top.tool('todo_claim', { agent: 't001', row: '001' })).text, /001 claimed by t001/);
    assert.match((await top.tool('todo_claim', { agent: 't002', row: '002' })).text, /002 claimed by t002/);
    assert.equal((await top.tool('todo_update', { agent: 't002', row: '001', log: 'not mine' })).error, true);
    assert.equal((await top.tool('todo_finish', { row: '001', evidence: 'node --test: all pass, 0 fail' })).error, true); // nor the top chat
    assert.match((await top.tool('todo_finish', { agent: 't001', row: '001', evidence: 'node --test: all pass, 0 fail' })).text, /^001 done/);
    assert.equal((await top.tool('todo_update', { agent: 'owner', row: '002', log: 'x' })).error, true);
    const second = (await top.tool('todo_coordinate', {})).text;
    assert.match(second, /SINCE LAST LOOK[\s\S]*STARTED +002 two \(t002\)[\s\S]*FINISHED 001 one \(t001\): node --test: all pass, 0 fail/);
    assert.match(second, /CLEANED: moved 001 to Done/);
    assert.match(second, /START NOW: nothing is ready for a new sub-agent\./); // 002 is held, 003 waits for the owner
    // Closing the top chat gives back its sub-agents' rows too.
    top.child.stdin.end();
    await new Promise((resolve) => top.child.once('exit', resolve));
    assert.equal(row(k, 'two').claim, null);
  } finally { top.child.kill(); }
});

test('MCP: todo_done finishes only what a session could finish row by row, and never rewrites the owner\'s words', async () => {
  const k = 'rel';
  add(k, 'ok-1');
  add(k, 'ok-2');
  add(k, 'owners', { owner: 'owner' });
  add(k, 'fresh', { source: 'owner', triaged: false });
  add(k, 'waits', { status: 'waiting' });
  add(k, 'blocked', { blockedBy: ['owners'] });
  add(k, 'steps', { subtasks: [{ title: 'one', status: 'todo' }] });
  add(k, 'asks', { decision: { question: 'Now?' } });
  add(k, 'dropped', { status: 'dropped' });
  add(k, 'theirs', { source: 'owner', triaged: true, note: 'the owner wrote this' });
  add(k, 'after', { blockedBy: ['ok-1'] });
  const one = mcp('sam', k);
  try {
    for (const row of ['003', '004', '005', '006', '007', '008', '009']) {
      const r = await one.tool('todo_done', { rows: ['001', row], version: '2.1.0' });
      assert.equal(r.error, true, row);
    }
    assert.equal(row(k, 'ok-1').status, 'todo'); // all or nothing
    assert.equal((await one.tool('todo_done', { rows: ['010'], version: '2.1.0', note: 'Released.' })).error, true);
    assert.equal((await one.tool('todo_done', { rows: ['001'], version: '1' })).error, true); // "released in 1" is not evidence
    // A row and the row it unblocks may ship together.
    assert.match((await one.tool('todo_done', { rows: ['001', '002', '011'], version: '2.1.0' })).text, /^3 rows done: 001, 002, 011\. It waits for somebody else to run the check\.$/);
    assert.equal(row(k, 'ok-2').evidence, 'released in 2.1.0');
    assert.equal((await one.tool('todo_done', { rows: ['001'], version: '2.2.0' })).error, true); // already done: left as it is
    assert.equal(row(k, 'ok-1').version, '2.1.0');
    assert.equal(row(k, 'theirs').note, 'the owner wrote this');
    assert.equal(row(k, 'dropped').status, 'dropped');
  } finally { one.child.kill(); }
  // The owner's own command line keeps its release bookkeeping.
  assert.equal(L.markDone(k, ['dropped'], { version: '2.1.0' }).length, 1);
});

test('coordinator: cleanup leaves the rows the owner placed; briefs see the same files however they are written', () => {
  const k = 'placed';
  add(k, 'mine', { status: 'done', doneAt: new Date().toISOString() });
  add(k, 'placed', { status: 'done', placedAt: new Date().toISOString(), section: 'Keep' });
  add(k, 'moved', { status: 'dropped', movedAt: new Date().toISOString(), section: 'Keep' });
  assert.deepEqual(L.cleanupBoard(k).moved, ['001']);
  assert.equal(row(k, 'placed').section, 'Keep');
  assert.equal(row(k, 'moved').section, 'Keep');
  const o = 'overlap';
  add(o, 'a', { files: ['src/a.js'] });
  add(o, 'b', { files: ['./SRC\\a.js'] });
  add(o, 'c', { files: ['src/'] });
  add(o, 'd', { files: ['docs/readme.md'] });
  assert.deepEqual(L.briefsFor(rows(o), { max: 4, key: o }).map((b) => b.no), ['001', '004']);
});

test('MCP: a session the owner stopped writes nothing more to that row', async () => {
  const k = 'stopped';
  add(k, 'a');
  const one = mcp('tia', k);
  try {
    await one.tool('todo_claim', { row: '001' });
    const held = row(k, 'a').claim;
    S.write(fileOf(k), 'update', 'tasks/a', { claim: null, status: 'todo', stopped: { session: held.session, by: held.by }, ownerAction: { what: 'released', at: new Date().toISOString(), seen: false }, $expect: { $open: true, 'claim.session': held.session } });
    for (const [name, args] of [['todo_update', { row: '001', log: 'still here' }], ['todo_finish', { row: '001', evidence: 'node --test: all pass, 0 fail' }],
      ['todo_ask', { row: '001', question: 'Go on?' }], ['todo_done', { rows: ['001'], version: '3.0.0' }]]) {
      const r = await one.tool(name, args);
      assert.equal(r.error, true, name);
      assert.match(r.text, /stopped you/, name);
    }
    assert.equal(row(k, 'a').status, 'todo');
  } finally { one.child.kill(); }
  assert.match(L.claimRow(k, 'a', 'another-session').row.claim.by, /another-session/); // another session may take it
});

test('every way of starting work keeps the owner\'s limit and never puts two agents on one file', async () => {
  const { claimRow, clashOf, coordinate, rowsOf, updateRow } = await import('../server/lists.mjs'), { nextTry } = await import('../server/attempts.mjs'); void nextTry;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-limit-')), file = path.join(dir, 'todo.json'), { REGISTRY } = await import('../server/store.mjs'), before = fs.readFileSync(REGISTRY, 'utf8'); assert.ok(REGISTRY.startsWith(os.tmpdir() + path.sep));
  const row = (n, files, more) => ({ no: n, title: `Work ${n}`, status: 'todo', section: 'Now', sectionOrder: 1, order: n, files, acceptance: ['it is there'], verify: 'look at it', effort: 'low', ...more }), at = '2026-12-01T10:00:00.000Z';
  fs.writeFileSync(file, JSON.stringify({ docs: { 'meta/summary': { title: 'T', dispatchLimit: 2 }, 'tasks/a': row(1, ['src/a.js']), 'tasks/b': row(2, ['src'], { attempts: [{ by: 'x', from: at, to: at, outcome: 'wrong', why: 'no' }] }), 'tasks/c': row(3, ['c.js']), 'tasks/d': row(4, ['d.js']) } }));
  const all = JSON.parse(before); all.projects.push({ key: 'limit', label: 'Limit', match: 'zz-limit', file }); fs.writeFileSync(REGISTRY, JSON.stringify(all));
  try {
    claimRow('limit', 'a', { name: 'one', session: 's1' }); const { rows } = rowsOf('limit', {}), b = rows.find((r) => r.id === 'b'); assert.equal(clashOf(b, rows, { name: 'two', session: 's2' }).id, 'a'); assert.equal(clashOf(b, rows, { name: 'one', session: 's1' }), undefined);
    assert.match(coordinate('limit', { cleanup: false }), /START NOW \(1\)/); claimRow('limit', 'c', { name: 'two', session: 's2' }); assert.match(coordinate('limit', { cleanup: false }), /owner's limit/); updateRow('limit', 'meta/summary', { dispatchLimit: 4 }); assert.match(coordinate('limit', { cleanup: false }), /--- 0*4 Work 4/);
    // A session's claim is checked under the lock too: b changes src/, where one works on src/a.js.
    assert.throws(() => claimRow('limit', 'b', { name: 'three', session: 's3' }, { rules: true }), /changes a file that one is changing for 001/);
    updateRow('limit', 'meta/summary', { dispatchLimit: 2 }); assert.throws(() => claimRow('limit', 'd', { name: 'four', session: 's4' }, { rules: true }), /owner's limit/); updateRow('limit', 'meta/summary', { dispatchLimit: 4 });
    assert.equal(claimRow('limit', 'c', { name: 'two', session: 's2' }, { rules: true }).renewed, true, 'renewing one\'s own claim is no new claim');
    claimRow('limit', 'b', { name: 'three', session: 's3' }); const effort = () => rowsOf('limit', {}).rows.find((r) => r.id === 'b').claim.effort; assert.equal(effort(), 'medium'); claimRow('limit', 'b', { name: 'three', session: 's3' }); assert.equal(effort(), 'medium'); // more after a wrong answer, and written down as it was
  } finally { fs.writeFileSync(REGISTRY, before); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('MCP: an answer that may only ask ("/btw") is offered no way to change the board, and none works', async () => {
  const k = 'askonly'; add(k, 'a', { acceptance: ['it is there'], verify: 'look', files: ['a.js'] });
  const one = mcp('asker', k, { TODO_ASK_ONLY: '1' });
  try {
    const names = (await one.call('tools/list', {})).result.tools.map((t) => t.name);
    for (const name of ['todo_add', 'todo_update', 'todo_claim', 'todo_finish', 'todo_ask', 'todo_wait', 'todo_ack', 'todo_done']) assert.ok(!names.includes(name), name);
    for (const name of ['todo_list', 'todo_get', 'todo_inbox', 'todo_next']) assert.ok(names.includes(name), name);
    assert.ok((await one.call('tools/call', { name: 'todo_add', arguments: { row: 'x', data: {} } })).error);
    for (const [name, args] of [['todo_next', { claim: true }], ['todo_chart', { action: 'set', chart: { id: 'c', title: 'C', steps: [{ id: 's', label: 'S' }] } }], ['todo_coordinate', {}]]) {
      const r = await one.tool(name, args); assert.equal(r.error, true, name); assert.match(r.text, /Read only|only look/, name);
    }
    assert.match((await one.tool('todo_list')).text, /001/);
    assert.equal(row(k, 'a').claim, undefined); assert.equal(row(k, 'a').status, 'todo');
  } finally { one.child.kill(); }
});

test('agent rules: a brief holds the agent to what it must read, and passes on what a finished row hands back', () => {
  const k = 'reads';
  add(k, 'base', { files: ['src/base.mjs'], handsBack: 'openStore(path) returns {get, set}' });
  add(k, 'next', { files: ['src/next.mjs'], reads: ['src/base.mjs, openStore only'], blockedBy: ['base'] });
  add(k, 'plain', { files: ['src/plain.mjs'] });
  const card = () => L.cardOf(row(k, 'next'), rows(k));
  assert.doesNotMatch(card(), /From 001/); // not done yet: nothing to build on
  const first = L.briefsFor(rows(k), { key: k });
  assert.match(first.find((b) => b.no === '001').prompt, /deliver exactly that/);
  assert.match(first.find((b) => b.no === '003').prompt, /less than 60 KB/);
  L.claimRow(k, 'base', 's1');
  L.finishRow(k, 'base', 's1', { evidence: 'node --test: 4 pass, 0 fail' });
  assert.match(card(), /Read: src\/base\.mjs, openStore only/);
  assert.match(card(), /From 001, done: openStore\(path\) returns \{get, set\}/);
  assert.match(L.briefsFor(rows(k), { key: k }).find((b) => b.no === '002').prompt, /do not go exploring/);
  // A new plan stays in sight, however much is logged after it.
  L.updateRow(k, 'next', {}, { by: 's1', log: 'New plan: start from the store' });
  for (let n = 0; n < 60; n++) L.updateRow(k, 'next', {}, { by: 's1', log: `step ${n}` });
  assert.equal(card().match(/New plan: start from the store/g).length, 1);
  assert.equal(row(k, 'next').log.length, 41);
  // Never half a plan: it is kept whole, or refused.
  L.updateRow(k, 'next', {}, { by: 's1', log: 'New plan: ' + 'x'.repeat(3000) + ' the end' });
  assert.match(card(), /x the end/); assert.doesNotMatch(card(), /start from the store/);
  assert.throws(() => L.updateRow(k, 'next', {}, { by: 's1', log: 'New plan: ' + 'x'.repeat(4000) }), /at most 4000/);
  // A list written by hand: text is read, anything else is left out.
  add(k, 'hand', { files: ['src/hand.mjs'] });
  const data = JSON.parse(fs.readFileSync(fileOf(k), 'utf8')); Object.assign(data.docs['tasks/hand'], { reads: 'src/one.mjs', handsBack: { a: 1 } }); fs.writeFileSync(fileOf(k), JSON.stringify(data));
  assert.match(L.cardOf(row(k, 'hand'), rows(k)), /Read: src\/one\.mjs/); assert.doesNotMatch(L.cardOf(row(k, 'hand'), rows(k)), /object Object|Hands back/);
  assert.match(L.briefsFor(rows(k), { key: k }).find((b) => b.title === 'hand').prompt, /do not go exploring/);
});

test('late notes: what an agent writes after its run ended is kept, marked, and never the next agent\'s work', () => {
  const k = 'late', one = { name: 'one', session: 's1' }, two = { name: 'two', session: 's2' }, last = (id) => row(k, id).log.at(-1);
  const log = (id, by, text) => L.updateRow(k, id, {}, { by, log: text, strict: true });
  add(k, 'a', { files: ['a.js'], acceptance: ['it works'], verify: 'node --test' }); log('a', one, 'A thought from somebody who never had it'); assert.equal(last('a').late, undefined);
  L.claimRow(k, 'a', one); log('a', one, 'Found the cause in the reader'); assert.equal(last('a').late, undefined); L.releaseRow(k, 'a', one, { note: 'handed back' });
  log('a', one, 'And I changed one more file since'); assert.equal(last('a').late, true); assert.match(L.cardOf(row(k, 'a'), rows(k)), /one \(after its run ended\): And I changed/);
  log('a', two, 'An outside view of the same thing'); assert.equal(last('a').late, undefined);
  log('a', one, 'New plan: split the reader in two'); assert.equal(last('a').late, undefined, 'a plan is for the next try');
  L.claimRow(k, 'a', two); assert.throws(() => log('a', one, 'Still here, writing on'), /claimed by two/);
  // A claim that ran out unnoticed has ended too; its holder may take the task again and go on from its own note.
  add(k, 'b', { files: ['b.js'] }); L.claimRow(k, 'b', one); L.updateRow(k, 'b', { claim: { ...row(k, 'b').claim, until: '2020-01-01T00:00:00.000Z' } });
  log('b', one, 'The long test run has passed now'); assert.equal(last('b').late, true);
  // The run counts, not the name it shows: a new name is still the same session, and another session may share a name.
  add(k, 'c', { files: ['c.js'] }); L.claimRow(k, 'c', one); log('c', { name: 'uno', session: 's1' }, 'Halfway through the reader'); L.releaseRow(k, 'c', { name: 'uno', session: 's1' }, { note: 'handed back' });
  log('c', { name: 'uno', session: 's1' }, 'One more thing about the reader'); assert.equal(last('c').late, true); log('c', { name: 'one', session: 's9' }, 'Another session by that name'); assert.equal(last('c').late, undefined);
  // A row for two systems, and a note that names neither.
  L.updateRow(k, 'meta/summary', { systems: ['Alpha', 'Beta'] }); add(k, 'd', { files: ['d.js'], systems: ['Alpha', 'Beta'] }); const alpha = { ...one, system: 'Alpha' };
  log('d', one, 'Before anybody had it at all'); assert.equal(last('d').late, undefined); L.claimRow(k, 'd', alpha); log('d', one, 'A word from the holder itself'); assert.equal(last('d').late, undefined);
  L.releaseRow(k, 'd', alpha, { note: 'handed back' }); log('d', one, 'A word from after the hand-back'); assert.equal(last('d').late, true);
  // A failed review: the maker may mend it and hand in on its own late note.
  assert.throws(() => R.checkProgress({ log: [{ at: '2030-01-01', by: 'one', text: 'Mended what the review found', late: true }], claim: null }, '003', null, 'two'), /shows no work/);
  R.checkProgress({ log: [{ at: '2030-01-01', by: 'one', text: 'Mended what the review found', late: true }], claim: null }, '003', null, 'one');
  const doc = { log: [{ at: '2030-01-01', by: 'one', text: 'The long test run has passed now', late: true, session: 's1' }] };
  for (const by of [two, { name: 'one', session: 's9' }, 'one']) assert.throws(() => R.checkProgress(doc, '002', null, by), /shows no work/); R.checkProgress(doc, '002', null, { name: 'uno', session: 's1' });
  // Somebody else has it on one system now: the word from the run that ended is still marked.
  L.claimRow(k, 'd', { ...two, system: 'Alpha' }); log('d', one, 'Still thinking about this one'); assert.equal(last('d').late, true);
});

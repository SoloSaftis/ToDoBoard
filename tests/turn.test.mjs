import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { board, unfold } from '../test-support/board.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'smia-turn-')), file = path.join(DIR, 'todo.json'), REGISTRY = path.join(DIR, 'projects.json');
fs.writeFileSync(REGISTRY, JSON.stringify({ port: 1, rules: 'off', projects: [{ key: 'app', label: 'App', match: 'app', file }] })); process.env.TODO_REGISTRY = REGISTRY;
const L = await import('../server/lists.mjs'), S = await import('../server/store.mjs');
const ago = (m) => new Date(Date.now() - m * 60000).toISOString(), turn = (row, o) => globalThis.smiaTurn(row, o), hold = (m = 3) => ({ status: 'in_progress', claim: { by: 'moss', at: ago(60), until: ago(-60) }, log: [{ by: 'moss', at: ago(m), text: 'Half way' }] });
const list = (docs) => fs.writeFileSync(file, JSON.stringify({ lastNo: 99, docs: { 'meta/summary': {}, ...Object.fromEntries(docs.map((d, i) => ['tasks/' + d.id, { no: i + 1, title: d.id, status: 'todo', section: 'Next', sectionOrder: 1, order: i + 1, ...d }])) } }));
const row = (id) => L.rowsOf('app').rows.find((r) => r.id === id);
const agent = async (calls) => { // each call: [tool, arguments]; the answers as text
  const child = spawn(process.execPath, [path.join(ROOT, 'mcp/server.mjs')], { env: { ...process.env, TODO_PROJECT: 'app', TODO_SESSION: 'moss' }, stdio: ['pipe', 'pipe', 'inherit'] }), waiting = new Map(); let left = '';
  child.stdout.on('data', (d) => { left += d; const lines = left.split('\n'); left = lines.pop(); for (const l of lines) { const m = JSON.parse(l); waiting.get(m.id)?.(m.result.content[0].text); } });
  let id = 0; const call = (name, args = {}) => new Promise((done) => { waiting.set(++id, done); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }) + '\n'); });
  try { return await calls(call); } finally { child.stdin.end(); await new Promise((done) => child.on('close', done)); }
};
// The real page over the real list file.
const page = async (id) => {
  const errors = [], at = await board(async (patch) => { try { S.write(file, 'update', 'tasks/' + id, patch); } catch (e) { errors.push(e.message); throw Object.assign(e, { code: 'conflict' }); } });
  const show = () => at.send(L.rowsOf('app').rows), settle = () => new Promise((done) => setTimeout(done, 5)); show();
  if (L.isClosed(row(id))) at.get('filters').children.find((n) => n.dataset.view === 'history').events.click();
  const press = async (text) => { const b = unfold(at.get, id).all.find((n) => n.tag === 'button' && n.text.trim() === text); assert.ok(b, `no button ${text}`); b.events.click(); await settle(); };
  const type = (text) => { const i = unfold(at.get, id).all.find((n) => n.id === 'note-' + id); i.value = text; i.events.input(); };
  return { ...at, errors, show, press, type, text: () => unfold(at.get, id).all.find((n) => n.className === 'inner').text, need: () => at.get('list').all.find((n) => n.dataset.id === id).dataset.need };
};

test('one line says whose turn it is, for people and for agents', () => {
  const words = (r, o) => turn(r, o).words;
  assert.equal(words({ decision: { question: 'Which?', from: 'kit' } }), 'Your turn: kit asks you'); assert.equal(words({ decision: { question: 'Which?' } }, { agent: true }), "The owner's turn: an agent asks the owner");
  assert.equal(words({ status: 'waiting', look: { by: 'kit', at: ago(1) } }), 'Your turn: kit wants you to look at this'); assert.equal(words(hold()), 'moss is on it, last word 3 min ago'); assert.equal(words(hold(30)), 'moss has it, but has written nothing for 30 min');
  assert.equal(words({}), 'Ready, nobody has taken it'); assert.equal(words({}, { blockers: ['#003'] }), 'Waits for #003'); assert.equal(words({ status: 'done', review: { state: 'passed', by: 'kit' } }), 'Done, checked by kit'); assert.equal(words({ status: 'done', doneBy: 'kit', review: { state: 'waiting' } }), 'Finished by kit, nobody else has checked it yet');
  assert.match(words({ handedBack: { at: ago(0) } }), /^Handed back \d\d:\d\d, waiting for an agent$/); assert.match(words({ handedBack: { at: ago(0) } }, { blockers: ['#003'] }), /^Handed back .* then waits for #003$/); assert.equal(turn({ owner: 'you' }).yours, true);
});

test('an older list: words the owner wrote on a waiting task count as handed back, words from before do not', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 0, 15, 12) }); // noon: just after midnight "5 min ago" is yesterday, and is written with its date
  const old = (m) => ({ id: 'a', status: 'waiting', log: [{ by: 'kit', at: ago(10), text: 'Look' }], comments: [{ by: 'owner', at: ago(m), text: 'Go on' }] });
  assert.equal(turn(old(5)).need, 'ready'); assert.equal(turn(old(20)).need, 'wait');
  list([{ id: 'first' }, old(5)]); assert.equal(L.readyRows(L.rowsOf('app').rows, 'kit')[0].id, 'a'); assert.match(L.cardOf(row('a'), L.rowsOf('app').rows), /^The owner wrote at (?:\d+ \w+ )?\d\d:\d\d: Go on\n/);
});

test('Send back asks what should change, then gives the task to the next agent, who reads the words first', async () => {
  list([{ id: 'other', priority: 'urgent' }, { id: 'a', status: 'waiting', log: [{ by: 'moss', at: ago(9), text: 'Have a look' }] }]);
  const p = await page('a'); assert.match(p.text(), /Your turn: \S+ wants you to look at this/); assert.match(p.text(), /Have a look/); await p.press('Send back'); assert.equal(row('a').status, 'waiting'); assert.match(p.text(), /What should change/);
  p.type('Make <b>it</b> blue'); await p.press('Send back'); p.show(); assert.equal(row('a').status, 'todo'); assert.equal(p.need(), 'ready'); assert.match(p.text(), /Handed back.*You wrote: Make <b>it<\/b> blue.*The next agent sees this first/); assert.match(p.get('told').textContent, /The next agent sees this first/);
  await agent(async (call) => {
    assert.match((await call('todo_list')).split('\n')[1], /^002 .*handed back \d\d:\d\d; 1 unread from the owner/);
    const card = await call('todo_next', { claim: true }); assert.match(card, /^002: The owner wrote at \d\d:\d\d: Make <b>it<\/b> blue\n/); assert.equal(card.match(/blue/g).length, 1, 'said once'); assert.equal(row('a').comments[0].read, true);
    assert.doesNotMatch(await call('todo_update', { row: 'a', log: 'Blue now' }), /blue/, 'told once');
  });
  p.show(); assert.doesNotMatch(p.text(), /not read/i);
});

test('Looks good, an answer and a task of the owner\'s own all leave Needs you', async () => {
  for (const [body, act, what] of [[{ status: 'waiting' }, 'Looks good', /says it is good/], [{ owner: 'owner' }, 'Looks good', /says it is good/], [{ status: 'waiting', decision: { question: 'Which?', options: ['One', 'Two'], blocking: true } }, 'Two', /answered at \S+: "Two" to "Which\?"/]]) {
    list([{ id: 'a', ...body }]); const p = await page('a'); assert.ok(turn(row('a')).yours); await p.press(act); assert.equal(turn(row('a')).yours, false); assert.equal(turn(row('a')).need, 'ready'); assert.match(L.cardOf(row('a'), []), what);
  }
});

test('Undo gives the task back to the owner with the words, until an agent has it', async () => {
  const was = { id: 'a', status: 'waiting', comments: [{ by: 'owner', at: ago(50), text: 'Old', read: true }] }; list([was]); const p = await page('a'); p.type('Bigger'); await p.press('Send back'); p.show(); await p.press('Undo'); p.show();
  assert.equal(row('a').status, 'waiting'); assert.deepEqual(row('a').comments, was.comments); assert.equal(turn(row('a')).yours, true); assert.equal(unfold(p.get, 'a').all.find((n) => n.id === 'note-a').value, 'Bigger');
  await p.press('Send back'); p.show(); L.claimRow('app', 'a', 'kit'); await p.press('Undo'); assert.equal(p.errors.length, 1); assert.equal(row('a').claim.by, 'kit'); assert.equal(row('a').status, 'in_progress');
});

test('two windows, or an agent at the same moment: the second is refused and loses no words', async () => {
  list([{ id: 'a', status: 'waiting' }]); const one = await page('a'), two = await page('a'); one.type('First'); await one.press('Send back'); two.type('Second'); await two.press('Send back');
  assert.equal(two.errors.length, 1); assert.deepEqual(row('a').comments.map((c) => c.text), ['First']); two.show(); assert.equal(unfold(two.get, 'a').all.find((n) => n.id === 'note-a').value, 'Second');
});

test('words to an agent at work come with its next answer, and finishing waits until it has read them', async () => {
  list([{ id: 'a' }, { id: 'b' }]);
  await agent(async (call) => {
    await call('todo_claim', { row: 'a' }); const p = await page('a'); p.type('Also in red'); await p.press('Send to ' + unfold(p.get, 'a').all.find((n) => /^Send to/.test(n.text ?? '') && n.tag === 'button').text.trim().slice(8)); assert.equal(row('a').status, 'in_progress');
    p.show(); assert.match(p.text(), /Not read by an agent yet: Also in red/); assert.match(await call('todo_get', { row: 'b' }), /^001: The owner wrote at \d\d:\d\d: Also in red\n/); assert.doesNotMatch(await call('todo_get', { row: 'b' }), /Also in red/);
    p.show(); p.type('And round'); await p.press('Send to ' + p.get('list').all.find((n) => n.tag === 'button' && /^Send to/.test(n.text)).text.trim().slice(8)); const done = { row: 'a', evidence: 'Opened it and saw the red round button on both pages.' };
    assert.match(await call('todo_finish', done), /And round\nNot finished yet/); assert.equal(row('a').status, 'in_progress'); assert.match(await call('todo_finish', done), /001 done/);
  });
});

test('an agent shows the owner something with one call; waiting without a word gets a hint', async () => {
  list([{ id: 'a' }, { id: 'b' }]);
  await agent(async (call) => {
    await call('todo_claim', { row: 'a' }); assert.match(await call('todo_ask', { row: 'a', question: 'The new start page', look: 'javascript:alert(1)' }), /waits for them/); assert.equal(row('a').claim, null); assert.match(await call('todo_get', { row: 'a' }), /To look at: javascript/);
    await call('todo_claim', { row: 'b' }); assert.match(await call('todo_update', { row: 'b', data: { status: 'waiting' } }), /b updated\..*Hint: .*todo_ask/);
  });
  const p = await page('a'); assert.match(p.text(), /The new start page/); assert.equal(unfold(p.get, 'a').all.some((n) => n.tag === 'a' && n.className !== 'changes'), false, 'only web addresses become links');
});

test('the command line says the owner\'s words too, and Open again goes first', async () => {
  const cli = (...a) => spawnSync(process.execPath, [path.join(ROOT, 'bin/todo.mjs'), 'app', ...a], { env: process.env, encoding: 'utf8' }).stdout;
  list([{ id: 'b' }, { id: 'a', status: 'done', doneAt: ago(5), doneBy: 'kit', evidence: 'It works' }]); const p = await page('a'); await p.press('Open again'); assert.equal(row('a').status, 'done'); p.type('It is still slow'); await p.press('Open again'); assert.equal(row('a').status, 'todo');
  assert.match(cli('list'), /^Board.*\n002 /); assert.match(cli('claim', 'a', '--by', 'kit'), /^002: The owner wrote at \d\d:\d\d: It is still slow\n002 claimed/);
});

test('an assistant\'s suggestion is never started by a note: only Looks good starts it', async () => {
  list([{ id: 'a', owner: 'owner', status: 'waiting', assistant: { id: 'x', name: 'Mail' }, comments: [{ by: 'owner', at: ago(1), text: 'Hm' }] }]); assert.equal(turn(row('a')).yours, true); assert.throws(() => L.claimRow('app', 'a', 'kit'));
  const p = await page('a'); p.type('No thanks'); await p.press('Not needed'); assert.equal(row('a').status, 'dropped'); assert.equal(row('a').comments.at(-1).text, 'No thanks');
});

test('an open task shows at most two buttons and one field; everything else is under More', async () => {
  for (const [body, want] of [[{ status: 'waiting' }, 'Looks good|Send back'], [hold(), 'Send to .+|Stop'], [{}, 'Start|Add note'], [{ status: 'done' }, 'Open again'], [{ blockedBy: ['b'] }, 'Add note']]) {
    list([{ id: 'a', note: 'What it is about', acceptance: ['It is blue'], files: ['x.js'], ...body }, { id: 'b' }]); const { get, send } = await board(); send(L.rowsOf('app').rows); if (body.status === 'done') get('filters').children.find((n) => n.dataset.view === 'history').events.click(); const r = get('list').all.find((n) => n.dataset.id === 'a'); r.open = true; r.events.toggle();
    const inner = r.all.find((n) => n.className === 'inner'), more = () => inner.all.find((n) => n.className === 'more-of'); assert.match(inner.all.filter((n) => n.tag === 'button').map((n) => n.text.trim()).join('|'), new RegExp(`^${want}$`)); assert.equal(inner.all.filter((n) => n.tag === 'input').length, 1); assert.doesNotMatch(inner.text, /It is blue|x\.js/);
    more().open = true; more().events.toggle(); assert.match(more().text, /It is blue/); assert.match(more().text, /x\.js/);
  }
});

test('Stop stops the session that holds the task, after a second press, and no other', async () => {
  const claim = { ...hold().claim, session: 's-1' }; list([{ id: 'a', ...hold(), claim }]); const p = await page('a'), stop = () => p.press(unfold(p.get, 'a').all.find((n) => n.tag === 'button' && /^(Stop|Tap again)/.test(n.text)).text);
  await stop(); assert.equal(row('a').claim.session, 's-1'); S.write(file, 'update', 'tasks/a', { claim: { ...claim, session: 's-2' } }); await stop(); assert.equal(p.errors.length, 1, 'another session has it by now'); assert.equal(row('a').claim.session, 's-2');
  p.show(); await stop(); await stop(); assert.equal(row('a').claim, null); assert.equal(row('a').status, 'todo'); assert.equal(row('a').stopped.session, 's-2'); assert.throws(() => L.claimRow('app', 'a', { name: 'moss', session: 's-2' }), /the owner stopped you/);
});

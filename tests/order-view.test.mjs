import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { board } from '../test-support/board.mjs';
const iso = (ms) => new Date(ms).toISOString();
const settle = () => new Promise((done) => setImmediate(done));
const ids = (get) => get('list').all.filter((n) => n.dataset.id).map((n) => n.dataset.id);
const button = (box, text) => box.all.find((n) => n.tag === 'button' && n.text.trim().startsWith(text));

test('page: questions first, then search, then the tasks; the plan has its own view', async () => {
  const html = readFileSync(new URL('../server/page.html', import.meta.url), 'utf8'), at = (id) => html.indexOf(` id="${id}"`);
  const order = ['tool-asks', 'asks', 'search', 'filters', 'list', 'tools-view', 'flow-title', 'ai-plan', 'charts', 'agent-rules'].map(at);
  assert.ok(order.every((n) => n > 0)); assert.deepEqual(order, [...order].sort((a, b) => a - b));
  const { get, send } = await board(); send([{ id: 'a', status: 'todo' }]);
  assert.equal(get('list-view').hidden, false); assert.equal(get('tools-view').hidden, true);
  get('view-plan').events.click(); assert.equal(get('list-view').hidden, true); assert.equal(get('view-plan')['aria-pressed'], 'true');
  get('flow-stages').children[0].events.click(); get('flow-tasks').all.find((n) => n.tag === 'button').events.click();
  assert.equal(get('tools-view').hidden, true, 'opening a task from the plan shows the list'); assert.equal(get('list-view').hidden, false);
});

test('page: every count in the header opens exactly the tasks it counts', async () => {
  const { get, send } = await board(), min = 60000;
  send([{ id: 'open' }, { id: 'work', claim: { by: 'Kit', at: iso(99000), until: iso(9e6) } }, { id: 'silent', claim: { by: 'Iris', at: iso(100000 - 26 * min), until: iso(9e6) } },
    { id: 'wait', status: 'done', review: { state: 'waiting' } }, { id: 'done', status: 'done', review: { state: 'passed' } }, { id: 'gone', status: 'dropped' }, { id: 'ask', decision: { question: 'Which?' } }]);
  assert.match(get('counts').text, /2\s+of 6 done/);
  for (const [view, want] of Object.entries({ done: ['wait', 'done'], active: ['work'], silent: ['silent'], review: ['wait'], you: ['ask'] })) {
    const b = get('counts').children.find((n) => n.dataset.view === view); assert.equal(Number(b.children[0].textContent), want.length, view);
    get('search').value = 'something else'; b.events.click(); assert.equal(get('search').value, '');
    assert.deepEqual(ids(get).sort(), [...want].sort(), view); assert.equal(get('results').textContent, want.length + (want.length === 1 ? ' task' : ' tasks'));
    assert.ok(get('filters').children.some((n) => n.dataset.view === view && n['aria-pressed'] === 'true'), view);
  }
  assert.equal(get('filters').children.at(-1).dataset.view, 'history');
});

test('page: a silent agent\'s task moves to its own group, first, by itself', async () => {
  const { get, send, tick } = await board(), log = [];
  send([{ id: 'b', section: 'Next' }, { id: 'c', claim: { by: 'Ada', at: iso(99000), until: iso(9e6) } }, { id: 'a', section: 'Next', log, claim: { by: 'Kit', at: iso(100000 - 19.8 * 60000), until: iso(9e6) } }]);
  const names = () => get('list').all.filter((n) => n.tag === 'section').map((n) => n.all.find((c) => c.className === 'sec-name').textContent);
  assert.deepEqual(names(), ['At work', 'Ready']); tick(); assert.deepEqual(names(), ['No report', 'At work', 'Ready']);
  assert.match(get('list').text, /Kit.*no report for.*20 min/);
  assert.equal(get('list').all.find((n) => n.tag === 'section').dataset.name, undefined, 'nothing can be dropped into it');
});

test('page: one question at a time; an answer can be changed without losing it', async () => {
  const saved = [], { get, send, document } = await board(async (patch) => { saved.push(patch); });
  const one = { id: 'one', no: 1, title: 'Map', decision: { question: 'Round up?', options: ['Yes', 'No'], recommended: 'No', askedAt: 1000 } }, two = { id: 'two', no: 2, decision: { question: 'Which colour?', askedAt: 2000 } };
  send([two, one]); const asks = get('asks');
  assert.match(asks.text, /Round up\?/); assert.doesNotMatch(asks.text, /Which colour/);
  button(asks, '1 of 2').focus(); button(asks, '1 of 2').events.click(); assert.match(asks.text, /Which colour\?/);
  assert.match(document.activeElement.text, /2 of 2/, 'the keyboard keeps its place');
  button(asks, '2 of 2').events.click(); assert.match(asks.text, /Round up\?/);
  button(asks, 'Yes').events.click(); await settle();
  assert.equal(saved[0].decision.answer, 'Yes'); assert.equal(saved[0].$expect['decision.answer'], null);
  const answered = { ...one, decision: { ...one.decision, answer: 'Yes' } }; send([two, answered]);
  assert.match(asks.text, /You answered: Yes/); assert.match(asks.text, /001 is ready, but nobody is on it yet/); assert.ok(button(asks, 'Start')); assert.match(asks.text, /Which colour\?/, 'the next question is there at once');
  button(asks, 'Change answer').events.click(); assert.equal(saved.length, 1, 'nothing is cleared'); assert.match(asks.text, /still “Yes” until you send a new one/);
  button(asks, 'Keep').events.click(); assert.match(asks.text, /You answered: Yes/); assert.equal(saved.length, 1);
  button(asks, 'Change answer').events.click(); button(asks, 'No').events.click(); await settle();
  assert.equal(saved[1].decision.answer, 'No'); assert.equal(saved[1].$expect['decision.answer'], 'Yes');
  send([two, { ...one, decision: { ...one.decision, answer: 'No' } }]); button(asks, 'Close').events.click(); assert.doesNotMatch(asks.text, /You answered/);
  send([]); assert.equal(asks.hidden, true);
});

const ask = (id, question, more) => ({ id, title: id, decision: { question, options: ['Yes', 'No'], askedAt: 1000, ...more } });

test('page: the keyboard never lands on a choice of another question', async () => {
  const saved = [], { get, send, document } = await board(async (patch) => { saved.push(patch); }), asks = get('asks');
  const a = ask('a', 'Delete old data?'), b = ask('b', 'Publish now?', { askedAt: 2000 }); send([a, b]);
  button(asks, 'Yes').focus(); send([a, b]); assert.equal(document.activeElement, button(asks, 'Yes'), 'the same question: the place is kept');
  document.activeElement.events.click(); await settle(); send([ask('a', 'Delete old data?', { answer: 'Yes' }), b]);
  assert.match(asks.text, /Publish now/); assert.equal(document.activeElement.tag, 'h2'); assert.equal(saved.length, 1); assert.equal(saved[0].$expect['decision.question'], 'Delete old data?');
  button(asks, 'Yes').focus(); send([ask('b', 'Delete everything?')]); assert.equal(document.activeElement.tag, 'h2', 'a new question on the same task'); assert.match(document.activeElement.text, /Delete everything/);
});

test('page: a draft stays with its question, is kept when saving fails, and is not drawn over while it is typed', async () => {
  const { get, send, document } = await board(async () => { throw Object.assign(new Error('no'), { code: 'conflict' }); }), asks = get('asks'), field = () => asks.all.find((n) => n.tag === 'input');
  send([ask('a', 'Name?', { options: [] })]); field().focus(); field().value = 'Fjord'; field().events.input();
  const before = field(); send([ask('a', 'Name?', { options: [] })]); assert.equal(field(), before, 'nobody draws over the typing');
  asks.all.find((n) => n.tag === 'form').events.submit({ preventDefault() {} }); await settle(); assert.match(asks.text, /changed this task a moment ago/);
  get('search').focus(); send([ask('a', 'Name?', { options: [] })]); assert.equal(field().value, 'Fjord', 'still there after a failed save');
  send([ask('a', 'Password hint?', { options: [] })]); assert.equal(field().value, '', 'another question starts empty');
  send([ask('a', 'Name?', { options: [] })]); assert.equal(field().value, 'Fjord');
});

test('page: changing an answer starts at the old one, says when an agent has read it, and Escape leaves it', async () => {
  const saved = [], { get, send, document } = await board(async (patch) => { saved.push(patch); }), asks = get('asks');
  send([ask('a', 'Round up?')]); button(asks, 'Yes').events.click(); await settle();
  const done = ask('a', 'Round up?', { answer: 'Yes', handled: true }); send([done]); button(asks, 'Change answer').events.click();
  assert.equal(document.activeElement, button(asks, 'Yes')); assert.match(asks.text, /already read it/);
  asks.children[0].events.keydown({ key: 'Escape', target: {}, preventDefault() {}, stopPropagation() {} }); assert.match(asks.text, /You answered: Yes/); assert.equal(saved.length, 1); assert.equal(document.activeElement.tag, 'h2');
  button(asks, 'Change answer').events.click(); button(asks, 'Yes').events.click(); await settle(); assert.equal(saved.length, 1, 'the same answer again is not sent'); assert.match(asks.text, /You answered: Yes/);
  button(asks, 'Change answer').events.click(); button(asks, 'No').events.click(); await settle(); assert.equal(saved[1].decision.handled, false, 'the agent reads the new one');
  send([done]); button(asks, 'Change answer').events.click(); send([ask('a', 'Something new?', { answer: 'No' })]); assert.doesNotMatch(asks.text, /until you send a new one/, 'the change belonged to the old question');
});

test('page: systems show who is silent and who has the task; search and saved places open the list', async () => {
  const { get, send, summary, typed } = await board(async () => {}); summary({ systems: ['Linux', 'Windows'] });
  const row = (decision) => ({ id: 'a', title: 'A', decision, systems: { Linux: { status: 'in_progress', claim: { by: 'Kit', at: iso(100000 - 26 * 60000), until: iso(9e6) } }, Windows: { status: 'todo' } } });
  send([row(ask('a', 'Which?').decision)]); assert.match(get('systems').children[1].text, /1 with no report/); assert.doesNotMatch(get('systems').children[2].text, /no report/);
  button(get('asks'), 'Yes').events.click(); await settle(); send([row(ask('a', 'Which?', { answer: 'Yes' }).decision)]); assert.match(get('asks').text, /Kit has the task/); assert.equal(button(get('asks'), 'Start'), undefined);
  get('view-charts').events.click(); get('search').value = 'a'; get('search').events.input(); typed(); assert.equal(get('list-view').hidden, false);
  const kept = { 'todo-view:/demo': 'plan', 'uv-todo-filter': 'review' }, again = await board(async () => {}, { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } });
  again.send([{ id: 'x' }, { id: 'y', status: 'done', review: { state: 'waiting' } }]); assert.equal(again.get('tools-view').hidden, false); assert.deepEqual(ids(again.get), ['y']);
  again.get('view-list').events.click(); assert.equal(kept['todo-view:/demo'], 'list');
});

test('page: a new answer that is being typed survives a second Change answer; a tab counts silence by itself', async () => {
  const { get, send, summary, tick } = await board(async () => {}), asks = get('asks'), field = () => asks.all.find((n) => n.tag === 'input'); send([ask('a', 'Name?', { options: [] })]);
  field().value = 'Fjord'; field().events.input(); asks.all.find((n) => n.tag === 'form').events.submit({ preventDefault() {} }); await settle(); send([ask('a', 'Name?', { options: [], answer: 'Fjord' })]);
  button(asks, 'Change answer').events.click(); assert.equal(field().value, 'Fjord', 'starts from the old words'); field().value = 'Fjell'; field().events.input();
  button(get('list'), 'Change answer')?.events.click(); get('search').focus(); send([ask('a', 'Name?', { options: [], answer: 'Fjord' })]); assert.equal(field().value, 'Fjell');
  summary({ systems: ['Linux'] }); send([{ id: 's', systems: { Linux: { status: 'in_progress', claim: { by: 'Kit', at: iso(100000 - 19.8 * 60000), until: iso(9e6) } } } }]);
  assert.doesNotMatch(get('systems').text, /no report/); tick(); assert.match(get('systems').text, /1 with no report/);
});

test('page: Updated and Since yesterday count finishes and reviews, say when they start, and leave tidying out', async () => {
  const day = 864e5, kept = { 'todo-visit:/demo': '50000' }, { get, send } = await board(async () => {}, { getItem: (k) => kept[k] ?? null, setItem(k, v) { kept[k] = v; } });
  const old = iso(100000 - 5 * day), fresh = iso(90000), done = { status: 'done', updatedAt: fresh };
  send([{ id: 'finished', ...done, doneAt: fresh }, { id: 'reviewed', ...done, doneAt: old, review: { state: 'passed', at: fresh } }, { id: 'tidied', ...done, doneAt: old },
    { id: 'news', updatedAt: fresh }, { id: 'before', updatedAt: iso(20000) }, { id: 'mine', updatedAt: iso(80000), ownerAt: fresh }, { id: 'old', updatedAt: old },
    { id: 'pushed', ...done, doneAt: old, ownerAt: fresh, placedAt: fresh }, { id: 'news-pushed', updatedAt: iso(80000), ownerAt: fresh, placedAt: fresh }, { id: 'noted', ...done, doneAt: old, ownerAt: iso(80000) }]);
  const view = (name) => { get('filters').children.find((n) => n.dataset.view === name).events.click(); return ids(get).sort(); };
  assert.deepEqual(view('new'), ['finished', 'news', 'news-pushed', 'reviewed']); assert.match(get('results').textContent, /^4 tasks since \S/);
  assert.deepEqual(view('yesterday'), ['before', 'finished', 'mine', 'news', 'news-pushed', 'noted', 'reviewed']); assert.match(get('results').textContent, /^7 tasks since \S/);
  view('all'); assert.doesNotMatch(get('results').textContent, /since/);
});

test("page: news on a system's tab is that system's; a drop is yours; a move leaves the neighbours' own times alone", async () => {
  const day = 864e5, old = iso(100000 - 10 * day), fresh = iso(90000), kept = { 'todo-visit:/demo': '50000' }, sent = [];
  const { get, send, summary } = await board(async (jobs) => { sent.push(...jobs); }, { getItem: (k) => kept[k] ?? null, setItem(k, v) { kept[k] = v; } }), view = (name) => { get('filters').children.find((n) => n.dataset.view === name).events.click(); return ids(get).sort(); };
  summary({ systems: ['Linux', 'Windows'] });
  send([{ id: 'x', status: 'done', updatedAt: fresh, systems: { Linux: { status: 'done', doneAt: fresh }, Windows: { status: 'done', doneAt: old } } }, { id: 'gone', status: 'dropped', updatedAt: fresh, ownerAt: old, ownerAction: { what: 'dropped', at: old, seen: true } },
    { id: 'a', section: 'Next', order: 1, updatedAt: old }, { id: 'b', section: 'Next', order: 2, updatedAt: old, ownerAt: old }]);
  assert.deepEqual(view('new'), []); get('systems').children[1].events.click(); assert.deepEqual(view('new'), ['x']); assert.deepEqual(view('yesterday'), ['x']);
  get('systems').children[2].events.click(); assert.deepEqual(view('new'), []); assert.deepEqual(view('yesterday'), []); view('all');
  get('list').all.find((n) => n.dataset.id === 'a').all.find((n) => n.className === 'grip').events.keydown({ key: 'ArrowDown', preventDefault() {}, stopPropagation() {} });
  const of = (id) => sent.find((j) => j.path === 'tasks/' + id).body; assert.ok(of('a').ownerAt); assert.equal('ownerAt' in of('b'), false); assert.ok(of('b').placedAt);
});

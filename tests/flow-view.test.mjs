import { test } from 'node:test';
import assert from 'node:assert/strict';
import { board, unfold } from '../test-support/board.mjs';
import '../board/flowmap.js';

const map = (links, room = 1000) => globalThis.smiaFlow(Object.entries(links).map(([id, after]) => ({ id, after, h: 80 })), room);
const iso = (ms) => new Date(ms).toISOString(), hold = (by) => ({ by, at: iso(99000), until: iso(9e6) });
const nodes = (get) => get('list').all.filter((n) => /^node/.test(n.className ?? '')), ids = (get) => nodes(get).map((n) => n.dataset.id).sort().join(' ');
const button = (box, text) => box.all.find((n) => n.tag === 'button' && n.text.trim().startsWith(text));
// The points an arrow goes through, with its curves cut into small steps.
function points(d) {
  const out = []; let x = 0, y = 0; const line = d.slice(0, d.lastIndexOf('m')); // without the head
  for (const [, c, rest] of line.matchAll(/([MHVC])([^MHVC]*)/g)) {
    const n = rest.trim().split(/[\s,]+/).map(Number);
    if (c === 'M') [x, y] = n; else if (c === 'H') { for (let i = 1; i <= 20; i++) out.push([x + (n[0] - x) * i / 20, y]); x = n[0]; } else if (c === 'V') { for (let i = 1; i <= 20; i++) out.push([x, y + (n[0] - y) * i / 20]); y = n[0]; }
    else { for (let i = 1; i <= 20; i++) { const t = i / 20, u = 1 - t, at = (k) => u ** 3 * [x, y][k] + 3 * u * u * t * n[k] + 3 * u * t * t * n[2 + k] + t ** 3 * n[4 + k]; out.push([at(0), at(1)]); } [x, y] = n.slice(4); }
    out.push([x, y]);
  }
  return out;
}

test('flow: a task stands to the right of all it waits for; no box and no arrow goes over a box', () => {
  let seed = 7; const some = (n) => (seed = seed * 16807 % 2147483647) % n, links = {};
  for (let i = 0; i < 120; i++) links['t' + i] = i > 4 && i % 6 ? Array.from({ length: 1 + some(3) }, () => 't' + some(i)) : [];
  const m = map(links), boxes = [...m.at];
  for (const l of m.lines) {
    const a = m.at.get(l.from), b = m.at.get(l.to), path = points(l.d); assert.ok(a.col < b.col);
    assert.deepEqual([Number(/^M(\S+) /.exec(l.d)[1]), path.at(-1)[0]], [a.x + m.w, b.x], 'it meets both boxes'); assert.ok(path.at(-1)[1] > b.y && path.at(-1)[1] < b.y + b.h);
    for (const [id, o] of boxes) assert.ok(!path.some(([x, y]) => x > o.x + 1 && x < o.x + m.w - 1 && y > o.y + 1 && y < o.y + o.h - 1), `${l.from} to ${l.to} runs through ${id}`);
  }
  for (const [i, a] of boxes) for (const [j, b] of boxes) assert.ok(i === j || a.col !== b.col || a.y + a.h <= b.y || b.y + b.h <= a.y, `${i} on ${j}`);
  assert.equal(m.at.size + m.loose.length, 120); assert.deepEqual(m, map(links), 'the same tasks, the same map');
});

test('flow: rings, tasks that wait for themselves or for nothing that exists, one task and none', () => {
  const m = map({ a: ['c'], b: ['a'], c: ['b'], self: ['self'], lost: ['gone', '__proto__'], free: [] });
  assert.equal(m.lines.filter((l) => l.back).length, 2); assert.equal(m.lines.length, 4); assert.deepEqual(m.loose, ['lost', 'free']); assert.deepEqual([...m.at.keys()].sort(), ['a', 'b', 'c', 'self']);
  assert.deepEqual(map({ constructor: [], one: ['constructor'] }).lines.map((l) => [l.from, l.to]), [['constructor', 'one']]);
  assert.deepEqual(map({ one: [] }).loose, ['one']); assert.equal(map({}).lines.length, 0); assert.equal(Number.isFinite(map({}).height), true);
});

const tasks = [{ id: 'a', no: 1, title: 'Sign in', claim: hold('t017') }, { id: 'b', no: 2, title: '<b>Release</b>', blockedBy: ['001', 'old', 'gone'] }, { id: 'c', no: 3, title: 'Invoices' }, { id: 'old', no: 4, title: 'Finished', status: 'done' }, { id: 'ask', no: 5, title: 'Import', decision: { question: 'Which?' } }];

test('board: Flow shows every open task, says what it waits for, and opens one beside the map', async () => {
  const { get, send, document, office } = await board(); send(tasks); get('view-flow').events.click();
  assert.equal(ids(get), 'a ask b c'); const node = (id) => nodes(get).find((n) => n.dataset.id === id);
  assert.match(node('b').text, /Blocked.*#002.*<b>Release<\/b>.*After #001, #004 ✓, gone \(not here\)/); assert.match(node('a').text, /At work/); assert.match(node('a')['aria-label'], /agent t017/); assert.doesNotMatch(node('a').text, /t017/);
  button(get('list'), 'Show finished · 1').events.click(); assert.equal(ids(get), 'a ask b c old'); button(get('list'), 'Hide finished').events.click(); assert.equal(ids(get), 'a ask b c');
  node('c').events.click(); const sheet = () => get('list').all.find((n) => n.className === 'sheet'); assert.match(sheet().text, /Invoices/); assert.ok(sheet().all.some((n) => n.placeholder === 'A note for the agent on this task')); assert.equal(get('view-flow')['aria-pressed'], 'true');
  button(sheet(), 'Close').events.click(); assert.equal(sheet(), undefined); button(get('list'), 'What needs me?').events.click(); assert.match(sheet().text, /Import/);
  office().open('b'); assert.match(sheet().text, /<b>Release/); assert.equal(get('view-flow')['aria-pressed'], 'true', 'a task opened from the room does not leave the map');
});

test('board: search and filters hold in all three views, and each project keeps its own view', async () => {
  const kept = {}, store = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } }, { get, send, typed } = await board(async () => {}, store); send(tasks);
  const cards = () => [...new Set(get('list').all.filter((n) => n.dataset.id).map((n) => n.dataset.id))].sort().join(' ');
  for (const v of ['list', 'columns', 'flow']) {
    get('view-' + v).events.click(); assert.equal(kept['todo-view:/demo'], v); assert.equal(cards(), 'a ask b c', v);
    get('search').value = '#003'; get('search').events.input(); typed(); assert.equal(cards(), 'c', v); assert.equal(get('view-' + v)['aria-pressed'], 'true', 'a search stays in the view');
    get('search').value = ''; get('search').events.input(); typed(); get('filters').children.find((n) => n.dataset.view === 'active').events.click(); assert.equal(cards(), 'a', v); get('filter-now').events.click(); assert.equal(cards(), 'a ask b c', v);
  }
  const again = await board(async () => {}, store); again.send(tasks); assert.equal(ids(again.get), 'a ask b c');
});

test('board: Columns have the groups of the list, Start on a ready card, and move a task the same way', async () => {
  const sent = [], { get, send } = await board(async (jobs) => { sent.push(jobs); }); send([...tasks, { id: 'd', no: 6, title: 'Next one', section: 'Other', order: 2 }]);
  const groups = () => get('list').all.filter((n) => n.tag === 'section').map((n) => n.className + ': ' + n.all.filter((c) => c.dataset.id).map((c) => c.dataset.id).join(' ')); const list = groups(); get('view-columns').events.click(); assert.deepEqual(groups(), list);
  const card = (id) => get('list').all.find((n) => n.dataset.id === id && n.tag === 'details'); assert.ok(button(card('c'), 'Start')); assert.equal(button(card('a'), 'Start'), undefined);
  card('c').all.find((n) => n.className === 'grip').events.keydown({ key: 'ArrowDown', preventDefault() {}, stopPropagation() {} }); assert.ok(sent[0].some((j) => j.path === 'tasks/c'));
  const head = () => get('list').all.find((n) => n.tag === 'section' && /need-work/.test(n.className)); head().all.find((n) => n.tag === 'button').events.click(); assert.equal(head().all.find((n) => n.tag === 'button')['aria-expanded'], 'false'); assert.ok(!card('a'), 'a folded group hides its tasks');
});

test('board: columns that do not fit are strips, the least pressing first; a press opens one and another gives way', async () => {
  const store = new Map(), storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, v); } }; let { get, send } = await board(undefined, storage); get('list').clientWidth = 480 + 260; const held = { claim: { by: 'kit', at: new Date(99000).toISOString(), until: new Date(9e6).toISOString() }, status: 'in_progress' };
  send([{ id: 'q', no: 1, decision: { question: 'Which?', from: 'kit' } }, { id: 'w', no: 2, ...held }, { id: 'r', no: 3 }, { id: 'b', no: 4, blockedBy: ['r'] }, { id: 'l', no: 5, section: 'Later' }]); get('view-columns').events.click();
  const all = () => get('list').all.filter((n) => n.tag === 'section'), strips = () => all().filter((n) => / strip$/.test(n.className)).map((n) => n.className.split(' ')[0]).join(' '), press = (need) => all().find((n) => n.className.startsWith('need-' + need)).all.find((n) => n.tag === 'button').events.click();
  assert.equal(all().length, 5); assert.equal(strips(), 'need-blocked need-later'); assert.match(get('list').all.find((n) => n.className === 'columns strips').style.gridTemplateColumns, /^minmax\(170px, 460px\) .* 44px 44px$/);
  press('later'); assert.equal(strips(), 'need-ready need-blocked', 'what was asked for is open, and still everything fits'); press('later'); assert.equal(strips(), 'need-blocked need-later');
  press('later'); assert.equal(strips(), 'need-ready need-blocked'); const rows = [{ id: 'q', no: 1, decision: { question: 'Which?', from: 'kit' } }, { id: 'w', no: 2, ...held }, { id: 'r', no: 3 }, { id: 'b', no: 4, blockedBy: ['r'] }, { id: 'l', no: 5, section: 'Later' }];
  const again = async (width) => { ({ get, send } = await board(undefined, storage)); get('list').clientWidth = width; send(rows); get('view-columns').events.click(); }; await again(740); assert.equal(strips(), 'need-ready need-blocked', 'the one that was opened is still open after a reload');
  get('list').clientWidth = 632; press('later'); assert.match(strips(), /need-later$/, 'also in a narrow window, as Smia at 1280');
  press('wait'); assert.match(strips(), /^need-wait/); get('view-list').events.click(); const list = all().find((n) => n.className === 'need-wait'); assert.equal(list.all.find((n) => n.tag === 'button')['aria-expanded'], 'true', 'a folded column hides nothing in the list'); assert.ok(list.all.some((n) => n.dataset.id === 'q'));
  await again(330); press('wait'); press('later');
  get('list').clientWidth = 330; send([{ id: 'q', no: 1 }, { id: 'l', no: 5, section: 'Later' }]); assert.equal(strips(), '', 'a phone has none'); get('list').clientWidth = 1500; press('later'); assert.equal(all().length, 2);
});

test('board: a group of hundreds shows its first tasks and the rest on asking', async () => {
  const { get, send } = await board(); send(Array.from({ length: 400 }, (_, i) => ({ id: 'r' + i, no: i + 1, title: 'Row ' + i, order: i }))); const rows = () => get('list').all.filter((n) => n.dataset.id).length;
  assert.equal(rows(), 60); button(get('list'), 'Show 340 more').events.click(); assert.equal(rows(), 400); get('view-flow').events.click(); assert.equal(nodes(get).length, 400);
});

test('board: tells the window around it the counts of the whole project, and goes where that asks', async () => {
  const { get, window, send } = await board(); assert.equal(window.boardNow(), null); send(tasks);
  const now = () => JSON.parse(JSON.stringify(window.boardNow())); assert.deepEqual(now(), { view: 'list', filter: 'all', full: false, has: { charts: false, plan: false, systems: false }, counts: { all: 5, done: 1, active: 1, review: 0, you: 1, silent: 0 } });
  assert.equal(get('counts').children[0].text.trim().replace(/\s+/g, ' '), '1 of 5 done'); get('view-columns').events.click(); window.boardGo('charts'); assert.equal(now().view, 'charts'); assert.equal(get('tools-view').hidden, false);
  window.boardGo('active'); assert.deepEqual([now().view, now().filter], ['columns', 'active'], 'back to the way the tasks were shown'); window.boardGo('tasks'); assert.equal(now().filter, 'all');
});

test('board: dots run only from tasks at work or finished just now, and stop by themselves', async () => {
  const { get, send, tick } = await board(), dots = () => (get('list').all.find((n) => /^map-canvas/.test(n.className ?? ''))?.innerHTML.match(/class="move"/g) ?? []).length;
  send([{ id: 'a', no: 1, claim: hold('t1') }, { id: 'b', no: 2, blockedBy: ['a'] }, { id: 'c', no: 3 }, { id: 'd', no: 4, blockedBy: ['c'] }]); get('view-flow').events.click(); assert.equal(dots(), 1);
  assert.match(get('list').all.find((n) => /^map-canvas/.test(n.className ?? '')).className, /opening/); send([{ id: 'a', no: 1 }, { id: 'b', no: 2, blockedBy: ['a'] }]); assert.equal(dots(), 0, 'nobody at work, nothing moves'); assert.doesNotMatch(get('list').all.find((n) => /^map-canvas/.test(n.className ?? '')).className, /opening/, 'drawn in once');
  send([{ id: 'a', no: 1, status: 'done', doneAt: iso(90000) }, { id: 'b', no: 2, blockedBy: ['a'] }]); assert.equal(dots(), 1, 'the task just finished shows for a moment'); assert.equal('fresh' in nodes(get).find((n) => n.dataset.id === 'b').dataset, true);
  for (let i = 0; i < 5; i++) tick(); assert.equal(dots(), 0); assert.equal(ids(get), 'b');
});

test('board: full screen leaves the tasks alone, says how to get back, and Escape closes the open task first', async () => {
  const { get, send, events, window, document } = await board(); send(tasks); const press = () => events.keydown({ key: 'Escape', target: { tagName: 'DIV' }, preventDefault() {} }), is = () => window.boardNow().full;
  get('view-flow').events.click(); get('full-toggle').events.click(); assert.equal(is(), true); assert.match(get('full-words').textContent, /Back to the board/); nodes(get)[0].events.click(); press(); assert.equal(is(), true); assert.equal(get('list').all.find((n) => n.className === 'sheet'), undefined);
  press(); assert.equal(is(), false); assert.equal(get('view-flow')['aria-pressed'], 'true'); get('full-toggle').events.click(); window.boardGo('plan'); assert.equal(is(), false, 'the tools are pages of the board');
});

test('board: on its own the menu has the tools, those with nothing in them under Add; inside Smia it has none, and speaks of syncing only when it stopped', async () => {
  const alone = await board(); alone.send(tasks); const names = (at, box) => at.get(box).all.filter((n) => /^(view|go)-/.test(Object.entries(at.tools).find(([, b]) => b === n)?.[0] ?? '')).map((n) => Object.keys(at.tools).find((k) => at.tools[k] === n)).join(' ');
  alone.tools = Object.fromEntries(['view-charts', 'view-plan', 'go-systems', 'go-rules'].map((id) => [id, alone.get(id)]));
  alone.summary({}); assert.equal(names(alone, 'tools-new'), 'view-charts view-plan go-systems'); assert.equal(alone.get('tools-add').hidden, false);
  alone.summary({ systems: ['Linux'], charts: { a: { id: 'a', title: 'A', steps: [] } } }); assert.equal(names(alone, 'tools-new'), 'view-plan'); assert.equal(names(alone, 'tools-here'), 'view-charts go-systems'); assert.ok(!alone.get('menu-tools').hidden);
  const inside = await board(undefined, undefined, { parent: {} }); inside.send(tasks); inside.summary({}); for (const id of ['menu-tools', 'tries-info', 'menu-status']) assert.equal(inside.get(id).hidden, true, id);
  inside.window.todoSync = { online: true, last: 99000 }; inside.tick(); inside.window.todoSync.last = 129000; inside.tick(); assert.equal(inside.get('sync-bad').hidden, false); assert.match(inside.get('sync-bad').textContent, /no contact with Smia since/); inside.window.todoSync.rest = 189000; inside.tick(); assert.equal(inside.get('sync-bad').hidden, true, 'another page of Smia was open'); inside.window.todoSync.rest = 0; inside.window.todoSync.last = 220000; inside.tick(); assert.equal(inside.get('sync-bad').hidden, true); assert.equal(inside.get('sync-bad').textContent, '');
  const board3 = await board(undefined, undefined, { todoAlone: true }); board3.send(tasks); board3.window.todoSync = { online: true, last: 99000 }; board3.tick(); assert.equal(board3.get('sync-bad').hidden, false); assert.match(board3.get('sync-bad').textContent, /no contact with ToDoBoard since .* still running\?/, 'ToDoBoard without Smia says it too');
  assert.equal(board3.get('list').all.some((n) => n.className === 'changes'), false, 'and leads to no page of Smia');
});

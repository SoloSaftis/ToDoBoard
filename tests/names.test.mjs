import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../test-support/web-dom.mjs';
import { board, unfold } from '../test-support/board.mjs';

const at = (n) => new Date(1e12 + n * 60000).toISOString(), names = run(['names.js'], {}).smiaNames, log = (...ids) => ids.map((by, n) => ({ by, at: at(n), text: 'x' }));
const codes = (n) => Array.from({ length: n }, (_, i) => 't' + String(i).padStart(3, '0'));

test('names: short, plain and enough of them; the same agent has the same name whatever comes after it', () => {
  assert.ok(names.list.length >= 60); assert.equal(new Set(names.list.map((n) => n.toLowerCase())).size, names.list.length); assert.ok(names.list.every((n) => /^[A-Z][a-z]{1,7}$/.test(n)));
  const ids = codes(500), all = names([{ log: log(...ids) }]), given = ids.map(all); assert.equal(new Set(given).size, 500, 'nobody shares a name, also when every name is given out');
  for (const n of [1, 7, 60, 250]) { const early = names([{ log: log(...ids.slice(0, n)) }]); assert.deepEqual(ids.slice(0, n).map(early), given.slice(0, n)); }
  const other = names([{ log: log(...ids).reverse() }, { title: 'x' }]); assert.deepEqual(ids.map(other), given, 'the order the rows are read in means nothing');
});

test('names: a long log that lost its first lines changes no name, nor does a task that is finished', () => {
  const ids = codes(300), row = (id, n, more) => ({ log: [{ by: id, at: at(n), text: 'claimed' }], ...more });
  const before = names(ids.map((id, n) => row(id, n, { claim: { by: id, at: at(n) } })));
  const after = names(ids.map((id, n) => ({ log: [{ by: id, at: at(9000 + n), text: 'late' }], doneBy: id, doneAt: at(9001 + n), attempts: [{ by: id, from: at(n), to: at(9000) }] })));
  assert.deepEqual(ids.map(after), ids.map(before));
});

test('names: the owner stays You, a name stays itself, odd ids are ordinary words, bad rows do no harm', () => {
  const of = names([null, { log: 'x', attempts: [null], systems: { Linux: { claim: { by: 'on-linux', at: at(3) } }, Mac: null } }, { log: [...log('owner', 'you', 'Kit', '__proto__', 'constructor', '<b>'), null, { by: 7, at: 'never' }] }]);
  assert.equal(of('owner'), 'You'); assert.equal(of('you'), 'You'); assert.equal(of('Kit'), 'Kit');
  for (const id of ['__proto__', 'constructor', '<b>', 'on-linux', '7']) assert.match(of(id), /^[A-Z][a-z]+$/, id);
  assert.equal(of('never seen'), 'never seen');
});

const iso = (ms) => new Date(ms).toISOString(), hold = (by) => ({ by, at: iso(90000), until: iso(9e6) });
const view = (get, typed, words) => { get('search').value = words; get('search').events.input(); typed(); return get('list').all.filter((n) => n.dataset.id).map((n) => n.dataset.id).sort().join(' '); };

const settled = () => new Promise((done) => setImmediate(done));
test('board: one name everywhere an agent is shown, with the number of its task; the id stays in the data and the tooltips', async () => {
  const saved = [], { get, send, office, typed } = await board(async (patch) => { saved.push(patch); });
  send([{ id: 'a', no: 9, title: 'Map', claim: hold('codex-3'), log: [{ by: 'codex-3', at: iso(95000), text: 'Half way' }] }, { id: 'b', no: 19, title: 'Report', decision: { question: 'Round?', from: 't017', askedAt: iso(80000) } }, { id: 'c', no: 109, title: 'Icons', claim: hold('t029') }]);
  const [seat] = office().cast.filter((p) => p.id === 'a'), name = seat.shown; assert.match(name, /^[A-Z][a-z]+$/); assert.equal(seat.name, 'codex-3'); assert.equal(seat.no, '#009'); assert.match(seat.label, /codex-3/);
  assert.match(get('latest-list').text, /· #009/); assert.ok(get('latest-list').text.includes(name)); assert.match(get('latest-list').children[0].children[0].title, /codex-3/);
  const row = get('list').all.find((n) => n.dataset.id === 'a'); assert.ok(row.text.includes(name)); assert.ok(row.text.includes('#009')); assert.ok(row.all.some((n) => /codex-3/.test(n.title ?? '')));
  for (const box of ['list', 'latest-list', 'asks']) assert.doesNotMatch(get(box).text, /codex-3|t017|t029/, box);
  assert.match(get('asks').text, /[A-Z][a-z]+ asked/); assert.match(get('asks').text, /#019 · Report/);
  unfold(get, 'a').all.find((n) => n.tag === 'button' && n.textContent === 'Stop').events.click(); await settled(); row.all.find((n) => n.tag === 'button' && /Tap again/.test(n.textContent)).events.click();
  assert.equal(saved[0].stopped.by, 'codex-3'); assert.equal(saved[0].$expect['claim.by'], 'codex-3', 'what is saved holds the id');
  assert.equal(view(get, typed, name.toLowerCase()), 'a'); assert.equal(view(get, typed, 'codex-3'), 'a');
});

test('board: 9, 009 and #009 find task 9 and not every nine', async () => {
  const { get, send, typed } = await board(); send([{ id: 'a', no: 9, title: 'Map' }, { id: 'b', no: 19, title: 'Report', deadline: '2029-09-09' }, { id: 'c', no: 5, title: 'Room 009' }]);
  assert.equal(view(get, typed, '9'), 'a c'); assert.equal(view(get, typed, '009'), 'a c'); assert.equal(view(get, typed, '#009'), 'a'); assert.equal(view(get, typed, '19'), 'b');
});

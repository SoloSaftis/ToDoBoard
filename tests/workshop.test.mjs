import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { board } from '../test-support/board.mjs';

const read = (name) => readFileSync(new URL('../board/' + name, import.meta.url), 'utf8');
// Only the calendar and the seats: without a page there is nothing to draw on.
function workshop() {
  const window = {}; vm.runInNewContext(read('workshop.js'), { window, document: { getElementById: () => null }, Intl, Date, Math, JSON });
  return window.smiaWorkshop;
}
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h);

test('the season and the feasts come from the date alone, north and south', () => {
  const { sceneAt } = workshop(), on = (date, zone = 'Europe/Oslo') => { const s = sceneAt(date, false, zone); return s.feast || s.season; };
  for (const [date, want] of [[at(2027, 1, 20), 'Winter'], [at(2027, 4, 20), 'Spring'], [at(2027, 7, 10), 'Summer'], [at(2027, 10, 10), 'Autumn'], [at(2026, 11, 30), 'Autumn'], [at(2026, 12, 1), 'Christmas'], [at(2026, 12, 30), 'Christmas'],
    [at(2026, 12, 31), 'New Year'], [at(2027, 1, 1), 'New Year'], [at(2027, 1, 2), 'Christmas'], [at(2027, 1, 7), 'Winter'], [at(2027, 3, 28), 'Easter'], [at(2027, 3, 30), 'Spring'], [at(2027, 5, 17), '17 May'], [at(2027, 10, 31), 'Halloween']])
    assert.equal(on(date), want, date.toDateString());
  for (const zone of ['America/Buenos_Aires', 'America/Argentina/Ushuaia', 'Africa/Maputo', 'Africa/Lusaka', 'America/Asuncion', 'America/La_Paz', 'America/Fortaleza', 'Pacific/Chatham', 'Indian/Mauritius', 'Pacific/Auckland', 'Pacific/Niue']) assert.equal(on(at(2027, 1, 20), zone), 'Summer', zone);
  for (const zone of ['Europe/Oslo', 'America/New_York', 'Asia/Tokyo', 'Atlantic/Reykjavik', 'Nowhere/Known', '']) assert.equal(on(at(2027, 1, 20), zone), 'Winter', zone);
  assert.equal(on(at(2027, 7, 10), 'Australia/Sydney'), 'Winter'); assert.equal(on(at(2027, 1, 20), 'Australia/Sydney'), 'Summer');
  assert.equal(sceneAt(at(2026, 12, 31), false).newYear, 2027); assert.equal(sceneAt(at(2027, 1, 1), false).newYear, 2027, 'the new year is still this year on its first day');
  const plain = sceneAt(at(2026, 12, 24), true); assert.equal(plain.season, ''); assert.equal(plain.feast, ''); assert.ok(plain.phase, 'a plain room still has daylight');
});

test('everybody keeps their desk while all fit; when not, those who need the owner sit first', () => {
  const { seatsOf, colourOf, dressAll } = workshop(), a = (name, mode = 'work') => ({ name, mode }), names = (r) => Array.from(r.here, (x) => x.name);
  const few = [a('Ada'), a('Kit', 'quiet'), a('Pip', 'wait')]; assert.deepEqual(names(seatsOf(few, 6, 0)), ['Ada', 'Kit', 'Pip']); assert.deepEqual(names(seatsOf(few, 6, 0, true)), ['Pip', 'Kit', 'Ada'], 'a phone shows only the first desks');
  const many = [...'abcdef'].map((n) => a(n)).concat(few), first = seatsOf(many, 6, 0), last = seatsOf(many, 6, 9);
  assert.deepEqual(names(first).slice(0, 2), ['Pip', 'Kit']); assert.equal(first.pages, 2); assert.equal(last.page, 1, 'a page that is gone shows the last one'); assert.equal(last.here.length, 3);
  assert.equal(seatsOf([], 6, 0).here.length, 0);
  const six = ['Iris', 'Kit', 'Pip', 'Ada', 'Rowan', 'Juniper']; dressAll(six); assert.equal(new Set(six.map(colourOf)).size, 6, 'six agents, six colours');
  const kit = colourOf('Kit'), next = ['Kit', 'Nora', 'Otto', 'Tove', 'Liv', 'Emil']; dressAll(next); assert.equal(new Set(next.map(colourOf)).size, 6, 'those who left take no colour'); assert.equal(colourOf('Kit'), kit, 'whoever stays keeps theirs');
  for (const [a, b] of [['Ada', 'Iris'], ['Iris', 'Ada'], ['Kit', 'Otto'], ['Rowan', 'Liv']]) { const w = workshop(); w.dressAll([a]); w.dressAll([b]); const had = w.colourOf(b); w.dressAll([a, b].sort()); assert.equal(w.colourOf(b), had, `${b} stays as they were when ${a} comes back`); assert.notEqual(w.colourOf(a), had); }
});

test('the office shows who holds a task, in the same words as the rows, and leads to it', async () => {
  const { send, office, get, tick } = await board(), iso = (ms) => new Date(ms).toISOString(), hold = (by, min) => ({ by, at: iso(100000 - min * 60000), until: iso(9e6) });
  send([{ id: 'a', no: 1, title: 'Map', claim: hold('Kit', 19.8) }, { id: 'b', no: 2, title: 'Report', claim: hold('Pip', 1), decision: { question: 'Round?' } }, { id: 'c', no: 3, title: 'Alerts', claim: hold('Pip', 1) },
    { id: 'd', no: 4, title: 'Old', status: 'done', claim: hold('Ada', 1), doneBy: 'Ada', doneAt: iso(90000) }, { id: 'e', no: 5, claim: { by: 'Gone', at: iso(1), until: iso(2) } }]);
  const seats = () => Array.from(office().cast, (p) => [p.name, p.mode, p.id, p.more]);
  assert.deepEqual(seats(), [['Kit', 'work', 'a', 0], ['Pip', 'wait', 'b', 1]], 'nobody for a finished task or a claim that ran out');
  tick(); assert.deepEqual(seats()[0], ['Kit', 'quiet', 'a', 0], 'silence shows by itself'); assert.match(office().cast[0].label, /^Kit: no report for a while, #001 Map$/);
  assert.equal(get('list').all.find((n) => n.dataset.id === 'a').dataset.need, 'quiet');
  office().open('b', null); assert.equal(get('list').all.find((n) => n.dataset.id === 'b').open, true);
  send([{ id: 'd', no: 4, status: 'done', doneBy: 'Ada', doneAt: iso(90000) }]); assert.equal(office().cast.length, 0); assert.equal(office().idle, 'Nobody is at work. Ada finished #004 last.');
});

test('a claim that runs out empties the desk by itself, also for a task on one system', async () => {
  const { send, summary, office, tick } = await board(), iso = (ms) => new Date(ms).toISOString();
  summary({ systems: ['Mac', 'Linux'] });
  send([{ id: 'a', no: 1, title: 'Map', systems: { Mac: { status: 'in_progress', claim: { by: 'Kit', at: iso(99000), until: iso(120000) } }, Linux: { status: 'todo' } } }]);
  assert.deepEqual(Array.from(office().cast, (p) => p.name), ['Kit']); tick(); assert.equal(office().cast.length, 0);
});

test('the office is drawn by code alone, asks nothing of the network, and has no timer of its own while hidden', () => {
  const code = read('workshop.js') + read('workshop-art.js');
  assert.doesNotMatch(code, /fetch\(|new Image|drawImage|\.png|XMLHttpRequest|https?:|geolocation|requestAnimationFrame/); assert.equal(code.match(/setInterval/g).length, 1, 'only what turns under the mouse');
});

test('every room can be drawn on every feast, with four desks or ten, and as rows', () => {
  let drawn = 0; const ctx = new Proxy({}, { get: (o, k) => o[k] ?? (k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : k === 'measureText' ? () => ({ width: 1 }) : (...a) => { drawn++; assert.ok(a.every((x) => typeof x !== 'number' || Number.isFinite(x)), `${String(k)}(${a})`); }), set: (o, k, v) => { o[k] = v; return true; } });
  const canvas = () => ({ getContext: () => ctx, toDataURL: () => '' }), document = { getElementById: () => null, createElement: canvas }, window = {}, around = { window, document, Intl, Date, Math, JSON };
  vm.createContext(around); vm.runInContext(read('workshop.js'), around); vm.runInContext(read('workshop-art.js'), around);
  const cast = ['work', 'wait', 'quiet'].map((mode, i) => ({ i, mode })), { paint, paintHall, layoutOf } = window.smiaRoom;
  for (const date of [at(2026, 12, 24, 22), at(2027, 1, 1, 0), at(2027, 1, 20), at(2027, 3, 28), at(2027, 4, 20), at(2027, 5, 17), at(2027, 7, 5), at(2026, 10, 10, 17), at(2026, 10, 31, 19)]) for (const dark of [false, true]) {
    const scene = window.smiaWorkshop.sceneAt(date, false, 'Europe/Oslo');
    for (const [layout, desks] of [['sofa', 4], ['sofa', 5], ['sofa', 7], ['sofa', 10], ['desks', 6]]) { drawn = 0; paint(canvas(), { layout, desks, cast, scene, dark })(3); assert.ok(drawn > 500); }
    paintHall(canvas(), { cols: 18, rows: 2, cast, scene, dark });
  }
  for (let desks = 4; desks < 12; desks++) { const l = layoutOf('sofa', desks); assert.equal(l.w, 186 + 98 * desks); for (const x of [...l.pots, ...l.lamps, ...l.sun, ...l.tall, ...l.windows.flat()]) assert.ok(x > 0 && x < l.w, `${x} at ${desks}`); }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { board } from '../test-support/board.mjs';

const at = (s) => new Date(100000 - s * 1000).toISOString(), log = (s, by, text) => ({ at: at(s), by, text });

test('latest work: newest first across the tasks, two lines until more is asked for, and a line opens its task', async () => {
  const { get, send } = await board(), list = get('latest-list'), said = () => list.children.map((li) => li.all.find((n) => n.className === 'said').textContent);
  send([]); assert.equal(get('latest').hidden, true, 'nothing done, nothing shown');
  send([{ id: 'a', no: 1, title: 'Read', log: [log(50, 'Kit', 'claimed'), log(20, 'Kit', 'Reader works')] }, { id: 'b', no: 2, title: 'Write', status: 'done', log: [log(40, 'Pip', 'Half way'), log(10, 'Pip', 'done: saved'), null, { by: 'x' }, { at: 'never', text: 'no time' }] }]);
  assert.equal(get('latest').hidden, false); assert.deepEqual(said(), ['done: saved', 'Reader works']); assert.equal(get('latest-more').hidden, false);
  send([{ id: 'a', no: 1, title: 'Read', log: Array.from({ length: 60 }, (_, n) => log(n, 'Kit', 'step ' + n)) }]);
  assert.deepEqual(said(), ['step 0', 'step 1']); assert.equal(get('latest-more').hidden, false);
  get('latest-more').events.click(); assert.equal(said().length, 40); assert.equal(get('latest-more').textContent, 'Show less');
  get('latest-more').events.click(); assert.equal(said().length, 2);
  list.children[0].children[0].events.click(); assert.equal(get('list').all.find((n) => n.dataset.id === 'a').open, true);
});

test('the office stands first, then what was done last, then the list', () => {
  const page = fs.readFileSync(new URL('../server/page.html', import.meta.url), 'utf8'); assert.ok(page.indexOf('id="studio"') < page.indexOf('id="latest"') && page.indexOf('id="latest"') < page.indexOf('id="list"'));
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { board } from '../test-support/board.mjs';

test('task flow counts tasks once, excludes dropped work and updates an open stage', async () => {
  const { get, send, document } = await board();
  send([]);
  const stages = get('flow-stages').children, panel = get('flow-tasks');
  assert.equal(get('flow-progress').textContent, 'No tasks yet');
  assert.equal(panel.hidden, true);
  const rows = [
    { id: 'a', title: 'Prepare', status: 'todo', subtasks: [{ status: 'done' }, { status: 'done' }] },
    { id: 'b', title: 'Check', status: 'in_progress' },
    { id: 'c', title: 'Review', status: 'waiting' },
    { id: 'd', title: 'Ship', status: 'done' },
    { id: 'e', title: 'Unused', status: 'dropped' }
  ];
  send(rows);
  assert.equal(get('flow-progress').textContent, '1 of 4 tasks done · 25%');
  assert.deepEqual(stages.map(n => n.children[1].text), ['1', '1', '1', '1']);
  const waiting = stages[2];
  waiting.events.click();
  assert.equal(waiting['aria-expanded'], 'true');
  assert.equal(waiting['aria-controls'], 'flow-tasks');
  assert.equal(panel.hidden, false);
  const link = () => panel.all.find(n => n.tag === 'button');
  assert.equal(link().text, 'c · Review');
  link().focus();
  send(rows);
  assert.equal(document.activeElement, link());
  send(rows.map(row => row.id === 'c' ? { ...row, status: 'done' } : row));
  assert.equal(document.activeElement, waiting);
  assert.match(panel.text, /No tasks in this stage/);
  assert.equal(get('flow-progress').textContent, '2 of 4 tasks done · 50%');
  assert.equal(stages[3].children[2].children[0].style.width, '50%');
  waiting.events.click();
  assert.equal(panel.hidden, true);
});

test('flow drill-down opens the selected task on the correct board tab', async () => {
  const { get, send } = await board();
  send([{ id: 'a', no: 1, title: 'Current' }, { id: 'b', no: 2, title: 'Past', status: 'done' }]);
  for (const [stage, id] of [[3, 'b'], [0, 'a']]) {
    get('flow-stages').children[stage].events.click();
    get('flow-tasks').all.find(n => n.tag === 'button').events.click();
    assert.equal(get('list').all.find(n => n.dataset.id === id).open, true);
    assert.equal(get('filters').children.at(-1)['aria-pressed'], String(id === 'b'));
  }
});

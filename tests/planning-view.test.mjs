import { test } from 'node:test';
import assert from 'node:assert/strict';
import { board, unfold } from '../test-support/board.mjs';

test('Inbox saves owner planning, resets defaults and preserves the next draft', async () => {
  const writes = [];
  const { get, send } = await board(async row => { writes.push(row); });
  send([]);
  const fields = { title: 'Review startup', note: '', priority: 'soon', kind: 'task', owner: 'claude',
    deadline: '2031-05-22', pace: 'fast', effort: 'high' };
  for (const [key, value] of Object.entries(fields)) get('add-' + key).value = value;
  const submit = () => get('add-form').events.submit({ preventDefault() {} });
  submit();
  await Promise.resolve();
  assert.equal(writes[0].planningBy, 'owner');
  for (const [key, value] of Object.entries(fields)) assert.equal(writes[0][key], value);
  assert.equal(get('add-deadline').value, '');
  assert.equal(get('add-pace').value, 'normal');
  assert.equal(get('add-effort').value, 'auto');
  get('add-title').value = 'Another task';
  submit();
  get('add-pace').value = 'relaxed';
  await Promise.resolve();
  assert.equal(get('add-pace').value, 'relaxed');
  assert.equal(get('add-title').value, 'Another task');
});

test('Planning controls edit one field at a time and can clear a deadline', async () => {
  const writes = [];
  const { get, send } = await board(async patch => { writes.push(patch); });
  send([{ id: 'abc', title: 'Review', deadline: '2030-07-01', pace: 'fast', effort: 'low' }]);
  unfold(get, 'abc'); const field = key => get('list').all.find(n => n.id === key + '-abc');
  for (const [key, initial, value] of [['deadline', '2030-07-01', ''], ['pace', 'fast', 'relaxed'], ['effort', 'low', 'auto']]) {
    const input = field(key);
    assert.equal(input.value, initial);
    input.value = value;
    input.events.change();
    const patch = writes.at(-1);
    assert.equal(patch[key], value);
    assert.equal(patch.planningBy, 'owner');
    assert.equal(patch.$expect.$open, true);
    assert.deepEqual(Object.keys(patch).sort(), ['$expect', key, 'ownerAt', 'planningBy'].sort());
  }
});

test('Open rows show overdue dates, nonstandard pace and effective effort', async () => {
  const { get, send } = await board();
  send([{ id: 'abc', title: 'Review firmware', deadline: '1969-01-01', pace: 'fast', effort: 'auto' }]);
  const badges = () => get('list').all.filter(n => n.className?.includes('pill')).map(n => n.textContent);
  assert.ok(badges().includes('Overdue 1969-01-01'));
  assert.ok(badges().includes('fast pace'));
  assert.ok(badges().includes('high effort'));
  send([{ id: 'abc', title: 'Review firmware', deadline: '2030-07-01', pace: 'normal', effort: 'low' }]);
  assert.ok(badges().includes('Due 2030-07-01'));
  assert.ok(badges().includes('low effort'));
  assert.ok(!badges().some(label => /pace|Overdue/.test(label)));
  send([{ id: 'abc', title: 'Review', deadline: '2030-02-31' }]);
  assert.ok(!badges().some(label => /Due|Overdue/.test(label)));
});

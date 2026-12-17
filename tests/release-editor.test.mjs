import { test } from 'node:test';
import assert from 'node:assert/strict';
import { board } from '../test-support/board.mjs';

const tasks = [{ id: 'one', no: 1, title: 'Start' }, { id: 'two', no: 2, title: 'Finish' }];
const plan = { name: 'First', deadline: '2030-06-15T15:30', steps: [
  { name: 'Build', date: '2030-06-11', tasks: ['one'] },
  { name: 'Check', date: '2030-06-15', tasks: ['two'] }
] };

async function editor(existing, save) {
  const writes = [];
  const { get, send, summary } = await board(save || (async patch => writes.push(JSON.parse(JSON.stringify(patch)))));
  send(tasks);
  summary(existing);
  const click = id => get(id).events.click();
  const submit = () => get('release-editor').events.submit({ preventDefault() {} });
  const row = i => get('release-steps').children[i].all.filter(el => el.tag === 'input');
  click('edit-release');
  return { get, summary, send, writes, click, submit, row };
}

test('create a release with a local deadline and resolved task numbers', async () => {
  const { get, writes, click, submit, row } = await editor(null);
  get('release-name').value = plan.name;
  get('release-deadline').value = plan.deadline;
  get('release-deadline').events.input();
  assert.equal(row(0)[1].value, '2030-06-15');
  click('release-add');
  assert.equal(row(0)[1].readOnly, false);
  assert.equal(row(1)[1].readOnly, true);
  row(0)[0].value = 'Build';
  row(0)[1].value = '2030-06-11';
  row(0)[2].value = '001';
  row(1)[0].value = 'Check';
  row(1)[2].value = 'two';
  await submit();
  assert.deepEqual(writes, [{ release: plan }]);
  assert.equal(get('release-editor').hidden, true);
});

test('invalid plans never save, while pasted IDs and same-day steps are accepted', async () => {
  const { get, writes, submit, row, click } = await editor({ release: plan });
  for (const value of ['', 'unknown', '002', 'one, 001']) {
    row(0)[2].value = value;
    await submit();
  }
  row(0)[2].value = '1';
  for (const date of ['2030-06-16', '2030-02-31']) {
    row(0)[1].value = date;
    await submit();
  }
  assert.equal(writes.length, 0);
  row(0)[1].value = '2030-06-15';
  await submit();
  assert.equal(writes[0].release.steps[0].date, '2030-06-15');
  click('edit-release');
  for (let i = 0; i < 9; i++) click('release-add');
  assert.equal(get('release-steps').children.length, 8);
  assert.equal(get('release-add').disabled, true);
});

test('snapshot refresh and failed writes retain drafts, and removal requires confirmation', async () => {
  let fail = true;
  const writes = [];
  const { get, send, summary, click, submit, row } = await editor({ release: plan }, async patch => {
    if (fail) throw new Error('offline');
    writes.push(patch.release);
  });
  row(0)[2].value = '001';
  click('edit-release');
  send(tasks);
  summary({ release: plan, now: 'Working' });
  click('edit-release');
  await submit();
  assert.equal(row(0)[2].value, '001');
  assert.equal(get('release-editor').hidden, false);
  fail = false;
  summary({ release: { ...plan, name: 'Changed elsewhere' } });
  await submit();
  assert.match(get('release-message').text, /changed/);
  click('release-cancel');
  click('edit-release');
  click('release-remove');
  assert.deepEqual(writes, []);
  await click('release-remove');
  assert.deepEqual(writes, [null]);
});

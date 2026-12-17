import test from 'node:test';
import assert from 'node:assert/strict';
import { writeInto } from '../server/store.mjs';
import { rowList, cardOf, briefsFor } from '../server/lists.mjs';

const summary = 'meta/summary';
const board = () => ({ docs: {
  'tasks/a': { no: 1, title: 'Build', files: ['a'] },
  'tasks/b': { no: 2, title: 'Review', files: ['b'], deadline: '2028-02-20' },
  'tasks/c': { no: 3, title: 'Publish', files: ['c'], deadline: '2028-03-01' },
  'tasks/d': { no: 4, title: 'Archived', status: 'done' },
  'tasks/e': { no: 5, title: 'Unscheduled' }
} });
const plan = () => ({
  name: 'February', deadline: '2028-02-29T23:59',
  steps: [{ name: 'Build', date: '2028-02-27', tasks: ['a', 'b'] },
    { name: 'Ship', date: '2028-02-29', tasks: ['c', 'd'] }]
});

test('release stages tighten open deadlines only and flow into cards and worker briefs', () => {
  const data = board(), original = structuredClone(data.docs);
  writeInto(data, 'set', summary, { release: plan() });
  const rows = rowList(data);
  assert.deepEqual(rows.map(r => r.deadline), ['2028-02-27', '2028-02-20', '2028-02-29', undefined, undefined]);
  assert.deepEqual(rows.map(r => r.releaseStage), ['Build', 'Build', 'Ship', undefined, undefined]);
  assert.match(cardOf(rows[2], rows), /Release step: Ship/);
  const prompts = briefsFor(rows).map(item => item.prompt);
  assert.ok(prompts.some(text => text.includes('Release step: Ship') && text.includes('2028-02-29')));
  assert.ok(prompts.some(text => text.includes('Release step: Build') && text.includes('2028-02-20')));
  writeInto(data, 'update', summary, { release: null });
  assert.deepEqual(rowList(data), rowList({ docs: original }));
  for (const [id, task] of Object.entries(original)) assert.deepEqual(data.docs[id], task);
});

test('store validates complete release replacements and prevents append bypass', () => {
  const data = board(), release = plan();
  release.steps[0].date = release.steps[1].date;
  writeInto(data, 'set', summary, { release });
  const saved = structuredClone(data);
  for (const patch of [
    {}, false, [], { ...plan(), name: ' ' }, { ...plan(), name: 'x'.repeat(81) },
    ...['2028-02-29', '2028-02-29T24:00', '2028-02-29T00:60', '2028-02-29T08:00Z',
      '2027-02-29T00:00', '2028-03-01T00:00'].map(deadline => ({ ...plan(), deadline })),
    { ...plan(), steps: [] }, { ...plan(), steps: Array(9).fill(plan().steps[1]) },
    ...[{ name: 'x'.repeat(61) }, { date: '2028-03-01' }, { date: '2028-02-30' },
      { tasks: [] }, { tasks: ['missing'] }, { tasks: ['a', 'a'] }, { tasks: ['d'] },
      { tasks: [1] }, { tasks: [''] }, { tasks: 'a' }].map(change => ({
      ...plan(), steps: [{ ...plan().steps[0], ...change }, plan().steps[1]]
    }))
  ]) {
    for (const op of ['set', 'update']) assert.throws(() => writeInto(data, op, summary, { release: patch }));
  }
  assert.throws(() => writeInto(data, 'update', summary, { $append: { release: [plan()] } }));
  assert.deepEqual(data, saved);
});

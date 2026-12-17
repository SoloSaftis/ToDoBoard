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

test('release follows evidence, waits for missing tasks and links through to History', async () => {
  const { get, send, summary } = await board();
  const rows = [{ id:'build', title:'Build', status:'done' }, { id:'check', title:'Check', status:'waiting' }];
  const release = { name:'Alpha', deadline:'2030-01-03T18:00', steps:[
    {name:'Package',date:'2030-01-01',tasks:['build']},
    {name:'Walkthrough',date:'2030-01-03',tasks:['check']}
  ] };
  send(rows);
  summary({ release });
  const stages = get('flow-stages'), detail = get('release-detail');
  assert.equal(get('flow-title').textContent,'Alpha');
  assert.match(detail.textContent,/Walkthrough · Waiting.*2030.*18:00.*left/);
  assert.equal(stages.children[1]['aria-current'],'step');
  assert.equal(get('flow-progress').textContent,'1 of 2 steps done');
  stages.children[0].events.click();
  get('flow-tasks').all.find(n=>n.tag==='button').events.click();
  assert.equal(get('list').all.find(n=>n.dataset.id==='build').open,true);
  send(rows.slice(0,1));
  assert.match(detail.textContent,/Check links/);
  send([rows[0],{...rows[1],status:'dropped'}]);
  assert.match(detail.textContent,/Check links/);
  send([rows[0],{...rows[1],status:'done'}]);
  assert.match(detail.textContent,/All steps complete/);
  get('switch-flow').events.click();
  assert.equal(stages.children.length,4);
  get('switch-flow').events.click();
  assert.equal(stages.children.length,2);
  summary({release:null});
  assert.equal(get('flow-title').textContent,'Task flow');
  assert.equal(detail.hidden,true);
});

test('release cutoff includes the local hour and refreshes while the board stays open', async () => {
  const { get, send, summary, tick } = await board();
  const d = new Date(120000);
  const deadline = new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
  send([{ id:'work', status:'todo' }]);
  summary({release:{name:'Next',deadline,steps:[{name:'Test',date:deadline.slice(0,10),tasks:['work']}]}});
  assert.match(get('release-detail').textContent,/1m left/);
  tick();
  assert.match(get('release-detail').textContent,/Overdue.*Deadline passed/);
});

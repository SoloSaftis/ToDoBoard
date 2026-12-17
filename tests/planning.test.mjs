import test from 'node:test';
import assert from 'node:assert/strict';
import { readyRows, briefsFor } from '../server/lists.mjs';
import { checkSessionRow } from '../server/fields.mjs';
import { checkPlan, effortFor, validDate } from '../server/planning.mjs';
import { readFileSync } from 'node:fs';

test('schedule keeps dependencies, claims and owner ordering ahead of deadline pressure', () => {
  const at = new Date(2028, 1, 29, 23, 59).getTime();
  const due = '2028-02-29', late = '2028-02-28';
  const tasks = [
    { id:'later', pace:'relaxed' }, { id:'plain' }, { id:'fast', pace:'fast' },
    { id:'soon', deadline:'2028-03-01' }, { id:'urgent', priority:'urgent' },
    { id:'today', deadline:due }, { id:'late', deadline:late },
    { id:'blocked', deadline:late, blockedBy:['plain'] }, { id:'waiting', deadline:late, status:'waiting' },
    { id:'other', deadline:late, claim:{ by:'else', until:new Date(at+10000).toISOString() } },
    { id:'next', doNext:true }, { id:'mine', claim:{ by:'me', until:new Date(at+10000).toISOString() } }
  ];
  assert.deepEqual(readyRows(tasks, 'me', at).map(r=>r.id),
    ['mine','next','late','today','urgent','fast','soon','plain','later']);
});

test('effort routes work by scope with explicit overrides and identical browser rules', () => {
  const page = readFileSync(new URL('../server/page.html', import.meta.url), 'utf8');
  assert.ok(page.replace(/^  /gm, '').includes(effortFor.toString()));
  const tasks = [
    { no:1, title:'Fix typo', files:['a'] },
    { no:2, title:'Firmware recovery', files:['b'] },
    { no:3, title:'Add page', files:['c'] },
    { no:4, title:'Readme', effort:'high', files:['d'] }
  ];
  assert.deepEqual(briefsFor(tasks).map(b=>b.effort), ['low','high','medium','high']);
  assert.deepEqual(readyRows(tasks, 'test', Date.now(), 'high').map(r=>r.no), [2,4]);
  assert.throws(()=>readyRows(tasks,'test',Date.now(),'unknown'));
  assert.equal(effortFor({title:'Rename',files:['a','b','c','d']}),'high');
});

test('calendar validation and owner schedule protection', () => {
  for (const date of ['2027-02-29','2028-13-01','2028-02-30','0000-01-01','2028-1-1',null,7]) {
    assert.equal(validDate(date), false);
    assert.throws(()=>checkPlan({deadline:date}));
  }
  for (const patch of [{deadline:'2028-02-29'},{deadline:''},{pace:'fast'},{effort:'medium'}]) {
    checkPlan(patch);
    checkSessionRow(null,patch);
    assert.throws(()=>checkSessionRow({planningBy:'owner'},patch));
    assert.throws(()=>checkSessionRow({source:'owner'},patch));
  }
});

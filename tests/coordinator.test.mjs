import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coordinator-'));
const registry = path.join(dir, 'projects.json');
process.env.TODO_REGISTRY = registry; process.env.TODO_SMIA = path.join(dir, 'smia'); process.env.TODO_FREE_MEMORY = '64e9'; process.env.TODO_AGENT_MEMORY = '1e9';
const keys = ['auto','queue','watch','run','stop','idle','limits','drop','missing','automatic','words','quiet','tries'];
const file = k => path.join(dir, k+'.json');
fs.writeFileSync(registry, JSON.stringify({ projects: keys.map(key => ({key, file:file(key)})) }));
const L = await import('../server/lists.mjs');
const S = await import('../server/store.mjs');
const worker = session => ({name:session, session});
const add = (key,id,data={}) => L.addRow(key,id,{title:id,files:[id],...data});
const claim = (key,name) => L.assignReady(key,worker(name))?.row.id;
const row = (key,id) => L.getDoc(key,id);
const patch = (key,id,data) => S.write(file(key),'update','tasks/'+id,data);
const evidence = 'Verified all acceptance tests locally.';
test.after(()=>fs.rmSync(dir,{recursive:true,force:true}));

test('dispatch respects file conflicts, owner decisions, priorities and capacity', () => {
  const k='auto';
  add(k,'owner',{owner:'owner'});
  add(k,'first',{files:['src/lib']});
  add(k,'conflict',{files:['./SRC\\LIB/a']});
  add(k,'blocked',{blockedBy:['first']});
  add(k,'available');
  add(k,'unknown',{files:[]});
  S.write(file(k),'set','meta/summary',{dispatchPaused:true,dispatchLimit:2});
  const before=fs.readFileSync(file(k),'utf8');
  assert.equal(claim(k,'one'),undefined);
  assert.equal(fs.readFileSync(file(k),'utf8'),before);
  S.write(file(k),'update','meta/summary',{dispatchPaused:false});
  assert.equal(claim(k,'one'),'first');
  assert.equal(claim(k,'one'),undefined);
  assert.equal(claim(k,'two'),'available');
  add(k,'extra');
  assert.equal(claim(k,'three'),undefined);
  L.finishRow(k,'first',worker('one'),{evidence});
  assert.equal(claim(k,'three'),'conflict');
  assert.throws(()=>patch(k,'conflict',{startRequested:true,$expect:{$unclaimed:true}}),S.Conflict);
});

test('Start promotes eligible work, cannot bypass blockers, and Stop prevents re-assignment',()=>{
  const k='queue';
  add(k,'waiting',{status:'waiting'});
  add(k,'question');
  L.askRow(k,'question','agent',{question:'Which build?',blocking:true});
  add(k,'normal');
  add(k,'prefer');
  for(const id of ['waiting','question','prefer'])patch(k,id,{startRequested:true});
  assert.equal(claim(k,'one'),'prefer');
  assert.ok(!row(k,'prefer').startRequested);
  patch(k,'prefer',{claim:null,status:'todo',stopped:{session:'one'}});
  assert.equal(claim(k,'two'),'normal');
  assert.equal(claim(k,'three'),undefined);
  patch(k,'question',{decision:{answer:'Local'}});
  assert.equal(claim(k,'three'),'question');
  patch(k,'prefer',{startRequested:true});
  assert.equal(claim(k,'one'),undefined);
  assert.equal(claim(k,'four'),'prefer');
});

test('MCP wait picks up a later task and releases the claim on disconnect', async t=>{
  const key='watch';
  const proc=spawn(process.execPath,['mcp/server.mjs'],{cwd:root,env:{...process.env,TODO_PROJECT:key}});
  t.after(()=>proc.kill());
  const lines=createInterface({input:proc.stdout});
  const send=(id,args)=>proc.stdin.write(JSON.stringify({jsonrpc:'2.0',id,method:'tools/call',params:{name:'todo_wait',arguments:args}})+'\n');
  send(1,{seconds:0});
  assert.match((await once(lines,'line'))[0],/Idle/);
  send(2,{seconds:4,agent:'ivy'});
  await sleep(100);
  add(key,'later');
  assert.match((await once(lines,'line'))[0],/Assigned to ivy/);
  assert.equal(row(key,'later').claim.by,'ivy');
  proc.stdin.end();await once(proc,'exit');
  assert.equal(row(key,'later').claim,null);
});

async function until(predicate) {
  for(let n=0;n<100;n++){ if(predicate())return;await sleep(80); }
  assert.fail('Timed out waiting for coordinator');
}
function start(key,code){
  return spawn(process.execPath,['bin/coordinator.mjs',key,'2',process.execPath,'-e',code],{cwd:root});
}

test('running coordinator launches a worker for later work and parks invalid evidence', async t=>{
  const k='run';
  const proc=start(k,`let data='';process.stdin.on('data',c=>data+=c);process.stdin.on('end',()=>{
    const job=JSON.parse(data);
    console.log(JSON.stringify({status:'done',evidence:job.task==='001'?'worker verified '+job.task+' on '+job.project:'no'}));
  });`);
  t.after(()=>proc.kill());
  await sleep(200);
  add(k,'one',{title:'A task with "quotes" and $(untrusted)'});
  add(k,'two',{blockedBy:['one']});
  await until(()=>row(k,'two').status==='waiting');
  assert.equal(row(k,'one').status,'done');
  assert.equal(row(k,'two').claim,null);
  assert.equal(row(k,'two').evidence,undefined);
  proc.kill();await once(proc,'exit');
});

test('owner Stop prevents a late completion and immediate relaunch',async t=>{
  const k='stop';
  add(k,'one');
  const proc=start(k,"setTimeout(()=>console.log(JSON.stringify({status:'done',evidence:'Should never be accepted'})),3000)");
  t.after(()=>proc.kill());
  await until(()=>row(k,'one').claim);
  patch(k,'one',{status:'todo',claim:null,stopped:{session:row(k,'one').claim.session}});
  await sleep(2200);
  assert.equal(row(k,'one').status,'todo');
  assert.equal(row(k,'one').claim,null);
  proc.kill();await once(proc,'exit');
});

test('board limits above four apply, and unknown paths wait for exclusive access',()=>{
  const k='limits';
  S.write(file(k),'set','meta/summary',{dispatchLimit:6});
  assert.throws(()=>S.write(file(k),'update','meta/summary',{dispatchLimit:101}));S.write(file(k),'update','meta/summary',{dispatchLimit:100});S.write(file(k),'update','meta/summary',{dispatchLimit:6});
  for(let i=0;i<7;i++) add(k,'path'+i);
  for(let i=0;i<6;i++) assert.equal(claim(k,'agent'+i),'path'+i);
  assert.equal(claim(k,'agent6'),undefined);
  add('idle','unknown',{files:[]});
  add('idle','known');
  assert.equal(claim('idle','a'),'unknown');
  assert.equal(claim('idle','b'),undefined);
});

test('a missing program stops the pool without consuming the queue',async t=>{
  add('missing','one'); add('missing','two');
  const proc=spawn(process.execPath,['bin/coordinator.mjs','missing','1',path.join(dir,'missing-worker')],{cwd:root});
  t.after(()=>proc.kill());
  assert.equal((await once(proc,'exit'))[0],1);
  for(const name of ['one','two']){
    assert.equal(row('missing',name).status,'todo');
    assert.ok(!row('missing',name).claim);
  }
});

test('dropping a running task stops the process before it writes its result',async t=>{
  const k='drop', marker=path.join(dir,'should-not-exist');
  add(k,'one');
  const proc=start(k,"setTimeout(()=>require('node:fs').writeFileSync("+JSON.stringify(marker)+",'ran'),2200)");
  t.after(()=>proc.kill());
  await until(()=>row(k,'one').claim);
  patch(k,'one',{status:'dropped'});
  await sleep(2700);
  assert.equal(fs.existsSync(marker),false);
  proc.kill();await once(proc,'exit');
});

test('explicit Start mode leaves ordinary work idle and honors pause, conflicts and Stop', () => {
  const project = 'start-only';
  const reg = JSON.parse(fs.readFileSync(registry));
  reg.projects.push({key:project,file:file(project)});
  fs.writeFileSync(registry, JSON.stringify(reg));
  add(project,'ordinary',{doNext:true});
  add(project,'queued',{files:['src']});
  add(project,'overlap',{files:['src/sub']});
  const dispatch = name => L.assignReady(project,worker(name),{startOnly:true})?.row.id;
  assert.equal(dispatch('one'),undefined);
  patch(project,'queued',{startRequested:true});
  S.write(file(project),'set','meta/summary',{dispatchPaused:true});
  assert.equal(dispatch('one'),undefined);
  S.write(file(project),'update','meta/summary',{dispatchPaused:false});
  assert.equal(dispatch('one'),'queued');
  assert.equal(row(project,'queued').startRequested,undefined);
  patch(project,'overlap',{startRequested:true});
  assert.equal(dispatch('two'),undefined);
  patch(project,'queued',{claim:null,status:'todo',stopped:{session:'one'}});
  assert.equal(dispatch('two'),'overlap');
  assert.equal(dispatch('three'),undefined);
  patch(project,'ordinary',{startRequested:true});
  patch(project,'ordinary',{status:'dropped'});
  patch(project,'ordinary',{status:'todo'});
  assert.equal(dispatch('three'),undefined);
});

test('managed automatic worker reports its mode and takes ordinary work once',async t=>{
  const key='automatic';
  add(key,'ordinary');
  const proc=spawn(process.execPath,['bin/coordinator.mjs','--codex-auto',key,'2',process.execPath,'-e',
    'process.stdin.resume();process.send("checking fixture");process.stdin.on("end",()=>console.log(JSON.stringify({status:"done",evidence:"Verified the fixture successfully."})))'],
    {cwd:root,env:{...process.env,TODO_CODEX_STATE:dir}});
  t.after(()=>proc.kill());
  await until(()=>row(key,'ordinary').status==='done');
  assert.equal(fs.readFileSync(path.join(dir,'heartbeat'),'utf8'),'auto '+proc.pid+' 2');
  assert.equal(row(key,'ordinary').log.filter(l=>l.by==='codex-1'&&l.text==='checking fixture').length,1);
  proc.kill(); await once(proc,'exit');
});

/// A worker that writes down each card it gets, then hands in; the first run waits until the test lets it go.
const handsIn=(name)=>`const fs=require('fs');let data='';process.stdin.on('data',c=>data+=c);process.stdin.on('end',()=>{
  fs.appendFileSync(${JSON.stringify(path.join(dir,name+'.cards'))},JSON.stringify(JSON.parse(data).card)+'\\n');
  const go=()=>fs.existsSync(${JSON.stringify(path.join(dir,name+'.go'))})?console.log(JSON.stringify({status:'done',evidence:'worker ran the tests, 5 pass'})):setTimeout(go,30);go();
});`;
const cards=(name)=>{try{return fs.readFileSync(path.join(dir,name+'.cards'),'utf8').trim().split('\n').map(x=>JSON.parse(x));}catch{return [];}};
const letGo=(name)=>fs.writeFileSync(path.join(dir,name+'.go'),'');
/// What the page writes when the owner says something on a task an agent has.
const ownerWrites=(k,id,text)=>{const at=new Date().toISOString();patch(k,id,{comments:[{by:'owner',at,text}],handedBack:{at,what:'back',text,taken:true,read:false}});};

test('the owner writes while the background worker works: not finished, back in Ready with the words first',async t=>{
  const k='words'; add(k,'other',{files:['other'],owner:'owner'}); add(k,'one',{note:'first wish'});
  const proc=start(k,handsIn(k)); t.after(()=>proc.kill());
  await until(()=>cards(k).length===1); assert.doesNotMatch(cards(k)[0],/make it blue/);
  S.write(file(k),'set','meta/summary',{dispatchPaused:true}); // so that the board stands still to be looked at
  ownerWrites(k,'one','make it blue'); letGo(k); await until(()=>!row(k,'one').claim);
  const r=row(k,'one'); assert.equal(r.status,'todo'); assert.equal(r.evidence,undefined); assert.equal(r.review,undefined); assert.equal(r.doneAt??null,null);
  assert.match(r.log.at(-1).text,/worker ran the tests, 5 pass.*the owner wrote something meanwhile/,'what the worker did is kept');
  add(k,'urgent',{priority:'urgent'}); const {rows}=L.rowsOf(k,{name:'next'}); assert.equal(L.readyRows(rows,{name:'next'})[0].id,'one','before anything else that is ready');
  assert.match(L.cardOf(rows.find(x=>x.id==='one'),rows),/^The owner wrote[^\n]*make it blue/);
  patch(k,'urgent',{status:'dropped'}); S.write(file(k),'update','meta/summary',{dispatchPaused:false});
  await until(()=>row(k,'one').status==='done'); assert.match(cards(k)[1],/The owner wrote[^\n]*make it blue/); assert.equal(cards(k).length,2,'the words are read once, and the next result counts');
  proc.kill();await once(proc,'exit');
});

test('no new words: the background worker finishes as before, also when the owner wrote before it started',async t=>{
  const k='quiet'; add(k,'plain'); add(k,'read',{comments:[{by:'owner',at:new Date().toISOString(),text:'keep it short'}]}); letGo(k);
  const proc=start(k,handsIn(k)); t.after(()=>proc.kill());
  await until(()=>row(k,'plain').status==='done'&&row(k,'read').status==='done');
  assert.equal(row(k,'plain').evidence,'worker ran the tests, 5 pass'); assert.equal(cards(k).length,2); assert.ok(cards(k).some(c=>/keep it short/.test(c)));
  proc.kill();await once(proc,'exit');
});

test('the owner writes during the last try: it goes back to Ready, and no question is put in the way',async t=>{
  const k='tries',at=new Date().toISOString(); add(k,'one',{attempts:Array.from({length:5},()=>({by:'x',from:at,to:at,outcome:'partial',why:'half'}))});
  const proc=start(k,handsIn(k)); t.after(()=>proc.kill());
  await until(()=>cards(k).length===1); S.write(file(k),'set','meta/summary',{dispatchPaused:true}); ownerWrites(k,'one','try the other way'); letGo(k);
  await until(()=>!row(k,'one').claim); await sleep(300); assert.equal(row(k,'one').status,'todo'); assert.equal(row(k,'one').decision,undefined);
  proc.kill();await once(proc,'exit');
});

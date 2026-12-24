import test from 'node:test';
import assert from 'node:assert/strict';
import { unit } from '../bin/codex-service.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const config = {key:'sample', repo:'/home/u/project space', state:'/home/u/state', data:'/home/u/project space/.todo',
  codex:'/usr/bin/codex',auth:'/home/u/.codex/auth.json'};
test('login unit is Start only and isolates writes from the checkout', () => {
  const text = unit(config);
  assert.match(text, /"--start-only" "sample" "8"/);
  assert.match(text, /WantedBy=default.target/);
  assert.match(text, /ProtectSystem=strict/);
  assert.match(text, /BindReadOnlyPaths=.*"\/home\/u\/project space"/);
  assert.doesNotMatch(text, /BindPaths=.*"\/home\/u\/project space"/);
  assert.throws(()=>unit({...config,data:'/home/u'}));
  assert.throws(()=>unit({...config,key:'../unsafe'}));
  assert.throws(()=>unit({...config,repo:'/tmp/project\nExecStart=oops'}));
});

test('worker snapshots committed sources and hands edits back as a reviewable patch', {skip:process.platform!=='linux'}, t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'worker-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const repo=path.join(dir,'test project'), state=path.join(dir,'runs'), fake=path.join(dir,'fake');
  fs.mkdirSync(repo); fs.mkdirSync(state);
  const git=(...args)=>execFileSync('git',['-C',repo,...args]);
  git('init','-q');
  const file=path.join(repo,'example.txt');
  fs.writeFileSync(file,'committed\n');
  git('add','example.txt');
  git('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','base');
  fs.writeFileSync(file,'private edits\n');
  fs.writeFileSync(fake,`#!/usr/bin/env node
const fs=require('node:fs');
const prompt=fs.readFileSync(0,'utf8');
if(fs.readFileSync('example.txt','utf8')!=='committed\\n'||!process.argv.includes('default_permissions="board"')||!process.argv.includes('permissions.board.network.enabled=false')) process.exit(2);
if(prompt.includes('change file')) fs.writeFileSync('example.txt','updated\\n');
fs.writeFileSync(process.argv[process.argv.indexOf('--output-last-message')+1], JSON.stringify({status:'done',report:'Checked contents of example.txt.'}));
`,{mode:0o700});
  const program=fileURLToPath(new URL('../bin/codex-worker.mjs',import.meta.url));
  function run(card) {
    return JSON.parse(execFileSync(process.execPath,[program,'sample',repo,state,fake],{
      input:JSON.stringify({project:'sample',task:'123',card}),encoding:'utf8'}));
  }
  assert.equal(run('inspect only').status,'done');
  const result=run('change file');
  assert.equal(result.status,'waiting');
  const patch=path.join(state,result.note.split(' ')[0],'changes.patch');
  assert.match(fs.readFileSync(patch,'utf8'),/\+updated/);
  assert.equal(fs.readFileSync(file,'utf8'),'private edits\n');
});

test('automatic login mode requires opt-in and caps the pool at two', () => {
  assert.match(unit({...config,personal:'/home/u/smia'}), /BindPaths=.* "-\/home\/u\/smia\/room"\n/);
  assert.match(unit({...config,automatic:true}), /"--codex-auto" "sample" "2"/);
  assert.doesNotMatch(unit(config), /--codex-auto/);
});

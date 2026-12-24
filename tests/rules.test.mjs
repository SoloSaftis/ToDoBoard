// The rules for agents: what is missing is drafted; only a finish without a check is refused.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { pageWrite } from '../server/lists.mjs';
import { load, write } from '../server/store.mjs';
import { RULES, checkName, ownersName, rulesText, sameName } from '../server/rules.mjs';
import { board } from '../test-support/board.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const full = { title: 'Redirect after login', note: 'After login the user lands on the start page instead of the page they asked for. Seen on every browser; the target is lost in the session.',
  acceptance: ['login from /orders lands on /orders', 'an unknown target lands on the start page'], verify: 'node --test tests/login.test.mjs', files: ['src/login.mjs'],
  outOfScope: 'no change to the login form itself', priority: 'normal', kind: 'bug', effort: 'low' };
const evidence = 'node --test tests/login.test.mjs: 12 pass, 0 fail; opened /orders signed out and landed on /orders after login';

function sandbox(extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'todoboard-rules-'));
  const file = path.join(dir, 'todo.json').split(path.sep).join('/');
  const registry = path.join(dir, 'projects.json');
  fs.writeFileSync(registry, JSON.stringify({ port: 0, ...extra, projects: [{ key: 'app', label: 'App', match: '.', file }] }));
  const env = { ...process.env, TODO_REGISTRY: registry, TODO_SYSTEM: 'Linux', TODO_SMIA: path.join(path.dirname(registry), 'smia'), TODO_FREE_MEMORY: '64e9', TODO_AGENT_MEMORY: '1e9' };
  const run = (...args) => spawnSync(process.execPath, [path.join(ROOT, 'bin', 'todo.mjs'), 'app', ...args], { env, encoding: 'utf8' });
  const ok = (...args) => { const r = run(...args); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const no = (...args) => { const r = run(...args); assert.notEqual(r.status, 0, r.stdout); return r.stderr; };
  return { env, file, ok, no, row: (id) => load(file).docs[`tasks/${id}`] };
}

test('rules: names that look like the owner\'s are nobody\'s, and small differences make no second reviewer', () => {
  for (const n of ['owner', 'the owner', 'owner1', 'Owner 2', '0wner', 'You', 'the  Owner.', 'eieren']) assert.ok(ownersName(n), n);
  for (const n of ['t001', 'reviewer', 'owner-helper-kit', 'yousef', 'downer']) assert.ok(!ownersName(n), n);
  for (const n of ['T1', 't1 ', 't 1', 't1.', 't1\u200b']) assert.ok(sameName(n, 't1'), n); assert.ok(!sameName('t1', 't11')); assert.ok(!sameName('t1', 'r1'));
  const { ok, no, row } = sandbox(); assert.match(no('claim', 'x', '--by', 'the owner'), /a name of your own/);
  ok('add', 'login', JSON.stringify(full)); ok('claim', 'login', '--by', 'kit'); ok('finish', 'login', '--by', 'kit', '--evidence', '12 pass');
  assert.match(no('review', 'login', '--by', 'Kit.', '--verdict', 'passed', '--note', '12 pass'), /another agent has to check it/);
  assert.match(no('review', 'login', '--by', 'ada', '--verdict', 'passed', '--note', 'ran it: 12 pass, 2 fail'), /check of your own/); assert.equal(row('login').review.state, 'waiting');
  for (const n of ['coordinator', 'Coordinator.', 'the coordinator', 'c00rdinator', 'koordinatoren', 'coordinators', 'coordinator ai', 'smia coordinator', 'coordinator-2', 'co-ordinator', 'c\u043eordinat\u043er', '\u0441oordinator', 'k\u03bfordinator', 'coordinater', 'coordlnator', '\u0138oordinator', 't34-coordinator', 'coordinator-t034', 'x t034-coordinator']) assert.match(no('review', 'login', '--by', n, '--verdict', 'passed', '--note', '12 pass'), /"coordinator" are taken/, n); assert.doesNotThrow(() => checkName('coordination')); for (const n of ['t034-coordinator-talk', 'T034b-coordinator', 't034', 'review-034-fresh', 'codex-1', 'иван', 'cook', 'x']) assert.doesNotThrow(() => checkName(n), n);
  ok('review', 'login', '--by', 'ada', '--verdict', 'passed', '--note', 'ran it again: 12 pass'); assert.equal(row('login').review.state, 'passed');
});

test('rules: a missing field never refuses a task; the coordinator drafts it, marked as a draft', () => {
  const { ok, no, row } = sandbox();
  ok('add', 'login', JSON.stringify({ title: 'Fix login' }));
  const thin = row('login');
  assert.equal(thin.priority, 'normal'); for (const k of ['acceptance', 'verify', 'outOfScope']) assert.equal(thin[k], undefined, 'code has nothing real to say about it, so it says nothing');
  assert.equal(thin.files, undefined, 'files are never guessed');
  assert.deepEqual(Object.keys(thin.drafted).sort(), ['kind', 'priority']);
  assert.match(ok('get', 'login'), /Done when: not written yet\. Say what will show it: "done when: \.\.\."/);
  // What somebody writes there is theirs, and no draft any more.
  ok('update', 'login', '{"verify":"node --test tests/login.test.mjs"}');
  assert.doesNotMatch(ok('get', 'login'), /Drafted[^\n]*Verify/);
  // A complete task gets no drafts, and short words of an agent are not replaced.
  ok('add', 'whole', JSON.stringify(full)); assert.equal(row('whole').drafted, undefined);
  // The check another task on the same files was finished with is real, so it is offered, as a draft.
  ok('claim', 'whole', '--by', 'w'); ok('finish', 'whole', '--by', 'w', '--evidence', evidence);
  ok('add', 'next', JSON.stringify({ title: 'Redirect after logout', files: full.files })); assert.equal(row('next').verify, full.verify); assert.match(ok('get', 'next'), /Drafted by the coordinator, so check it: Verify/);
  ok('add', 'short', JSON.stringify({ ...full, acceptance: ['it works'], verify: 'TBD' }));
  assert.deepEqual(row('short').acceptance, ['it works']); assert.deepEqual(Object.keys(row('short').drafted), ['verify']);
  ok('update', 'login', '{"acceptance":["lands on /orders"]}');
  // An update may not empty what somebody wrote; the owner's own correction may.
  assert.match(no('update', 'login', '{"acceptance":[]}'), /would empty acceptance/);
  ok('update', 'login', '{"outOfScope":"n/a"}', '--force');
  ok('systems', 'Linux,Windows');
  ok('add', 'other', JSON.stringify({ ...full, systems: ['Windows'] })); assert.deepEqual(Object.keys(row('other').systems), ['Windows']);
});

test('rules: priority, kind, effort and pace take only the words the board knows, on every way in; an unknown one in a file counts as urgent', () => {
  const { file, ok, no, row } = sandbox(); ok('add', 'one', JSON.stringify(full));
  for (const [k, bad, words] of [['priority', 'now', 'urgent, soon, normal or later'], ['priority', 'Urgent', 'urgent, soon, normal or later'], ['priority', ['soon'], 'urgent, soon, normal or later'], ['kind', 'idea', 'task, bug or question'], ['effort', 'max', 'auto, low, medium or high'], ['pace', 'quick', 'relaxed, normal or fast']]) {
    const said = (e) => String(e.message ?? e).includes(`${k} is ${words}`) || assert.fail(String(e.message ?? e)), was = row('one')[k];
    for (const force of [[], ['--force']]) { said(no('add', 'new', JSON.stringify({ ...full, [k]: bad }), ...force)); said(no('update', 'one', JSON.stringify({ [k]: bad }), ...force)); }
    assert.throws(() => pageWrite(file, [{ op: 'update', path: 'tasks/one', body: { [k]: bad } }]), said); assert.throws(() => pageWrite(file, [{ op: 'set', path: 'tasks/new', body: { title: 'x', [k]: bad } }]), said);
    assert.deepEqual(row('one')[k], was); assert.equal(row('new'), undefined);
  }
  for (const [k, v] of [['priority', 'now'], ['kind', 'bug'], ['effort', 'low'], ['pace', 'fast'], ['deadline', '2027-01-01'], ['status', 'done'], ['owner', 'owner']]) {
    const body = { $append: { [k]: [v] } }, was = row('one')[k]; for (const force of [[], ['--force']]) no('update', 'one', JSON.stringify(body), ...force);
    assert.throws(() => pageWrite(file, [{ op: 'update', path: 'tasks/one', body }]), /nothing can be appended/, k); assert.deepEqual(row('one')[k], was, k);
  }
  // Already in the file: shown as it is, first in line, and named under what to mend.
  for (const [id, priority] of [['a', 'soon'], ['b', 'normal'], ['c', undefined]]) ok('add', id, JSON.stringify({ ...full, title: `Task ${id}`, files: [`${id}.js`], priority }));
  const raw = JSON.parse(fs.readFileSync(file, 'utf8')); raw.docs['tasks/b'].priority = 'now'; raw.docs['tasks/b'].kind = 'wish'; fs.writeFileSync(file, JSON.stringify(raw)); ok('delete', 'one');
  assert.match(ok('next', '--by', 'x'), /Task b/); assert.match(ok('list'), /Task b.*\(now/);
  const seen = ok('coordinate'); assert.match(seen, /TO MEND \(1\)/); assert.match(seen, /Task b: priority "now" \(it is urgent, soon, normal or later\); kind "wish" \(it is task, bug or question\)/);
  ok('update', 'b', '{"priority":"later","kind":"task"}'); assert.doesNotMatch(ok('coordinate'), /TO MEND/); assert.match(ok('next', '--by', 'x'), /Task a/);
});

test('review: a task that said "none" waits for one whichever way it is finished, once its finish or its log names a file of the project', () => {
  const { file, ok, row } = sandbox(), dir = path.dirname(file); fs.mkdirSync(path.join(dir, 'src')); fs.writeFileSync(path.join(dir, 'src', 'a3.js'), 'x'); spawnSync('git', ['init', '-q', dir]); spawnSync('git', ['-C', dir, 'add', 'src']);
  const none = { ...full, files: ['none: only words'] }; let n = 0;
  const end = (log, go) => { const id = `n${++n}`; ok('add', id, JSON.stringify(none)); ok('claim', id, '--by', 't1'); if (log) ok('log', id, '--by', 't1', log); go(id); return row(id); };
  const finish = (evidence) => (id) => ok('finish', id, '--by', 't1', '--evidence', evidence), done = (...more) => (id) => ok('done', id, '--by', 't1', '--version', '1', ...more);
  for (const [log, go] of [[null, finish('fixed src/a3.js, 5 pass')], ['fixed a3.js', finish('5 pass')], ['fixed src/a3.js', done()], ['asked three people', done('--note', 'src/a3.js runs, 5 pass')]]) { const r = end(log, go); assert.equal(r.status, 'done'); assert.equal(r.review?.state, 'waiting', String(log)); assert.deepEqual(r.files, none.files); }
  for (const [log, go] of [[null, finish('asked three people, all said yes')], ['asked three people', done()]]) assert.equal(end(log, go).review ?? null, null, String(log));
});

test('rules: finishing needs evidence, in any words and any length; whether it is true, the next agent finds out', () => {
  const { file, ok, no, row } = sandbox();
  ok('add', 'login', JSON.stringify(full));
  ok('claim', 'login', '--by', 'w');
  for (const thin of ['done', 'it all works fine', 'tests should pass', 'tests might pass', 'ran node --test, exit 1', 'ran node --test, 12 pass, 1 fail']) assert.match(no('finish', 'login', '--by', 'w', '--evidence', thin), /needs evidence/, thin);
  ok('finish', 'login', '--by', 'w', '--evidence', '12 pass');
  assert.equal(row('login').status, 'done'); assert.equal(row('login').review.state, 'waiting');
  // The owner's short task: finished without a form, its words untouched.
  write(file, 'set', 'tasks/mine', { no: 2, title: 'Faster start', status: 'todo', section: 'Inbox', source: 'owner', triaged: true });
  ok('claim', 'mine', '--by', 'w');
  ok('log', 'mine', 'measured the start: 3 s goes to the plugin scan', '--by', 'w');
  ok('ask', 'mine', '--by', 'w', '--question', 'Should it be cached?');
  assert.deepEqual(row('mine').decision.options, ['Yes', 'No']); assert.deepEqual(row('mine').decision.drafted, ['options']); assert.equal(row('mine').decision.recommended, null);
  ok('release', 'mine', '--by', 'w');
  assert.match(row('mine').log.at(-1).text, /without a word.*3 s goes to the plugin scan/);
  assert.equal(row('mine').title, 'Faster start'); assert.equal(row('mine').note, undefined);
});

test('rules: five short ones, the same wherever they are shown, and the old form is gone', () => {
  assert.ok(RULES.length <= 5); assert.ok(rulesText().length < 700);
  const at = (...f) => fs.readFileSync(path.join(ROOT, ...f), 'utf8'), numbered = RULES.map((r, i) => `${i + 1}. ${r}`).join('\n');
  assert.ok(at('AGENTS.md').includes(numbered)); assert.ok(['README.md', 'docs/guide.md'].some((f) => fs.existsSync(path.join(ROOT, f)) && at(f).includes(numbered)), 'for people too');
  assert.match(at('mcp', 'server.mjs'), /^ {2}rulesText\(\),$/m); assert.match(at('server', 'page.html'), /<ol>__AGENT_RULES__<\/ol>/); assert.equal(sandbox().ok('rules').trim(), rulesText());
  for (const f of ['AGENTS.md', 'README.md', 'mcp/server.mjs', 'server/rules.mjs', 'server/talk.mjs', ...fs.readdirSync(path.join(ROOT, 'agents')).map((x) => `agents/${x}`), 'skills/todo-run/SKILL.md', 'skills/todo-verify/SKILL.md'])
    assert.ok(!/\b\d+\+ characters|at least \d+ characters|refuses (?:half|a row that lacks)|two or more acceptance/.test(at(f)), f);
});

const parser = { title: 'Mend the parser', files: ['a.js'] };
test('review: the command line has no way round it without --force, and --force leaves a line', () => {
  const { file, ok, no, row } = sandbox(), start = (id, more = {}) => { ok('add', id, JSON.stringify({ ...parser, files: [`${id}.js`], ...more })); };
  // add and update do not write what only the board writes.
  for (const p of [{ status: 'done' }, { review: { state: 'passed' } }, { doneBy: 'x' }, { attempts: [] }, { log: [] }, { worked: [] }, { touched: false }]) assert.match(no('add', 'new', JSON.stringify({ ...parser, ...p })), /written by the board itself|Use finish/, JSON.stringify(p));
  for (const s of ['Done', 'finished', null, ['done']]) for (const force of [[], ['--force']]) assert.match(no('add', 'new', JSON.stringify({ ...parser, status: s }), ...force), /status is todo/, String(s));
  assert.equal(row('new'), undefined);
  start('one'); ok('claim', 'one', '--by', 't1'); ok('log', 'one', '--by', 't1', 'changed the parser'); ok('finish', 'one', '--by', 't1', '--evidence', '5 pass');
  for (const s of ['Done', 'x', ['done']]) assert.match(no('update', 'one', JSON.stringify({ status: s })), /status is todo/);
  for (const p of [{ review: null }, { review: { state: 'passed' } }, { review: { maker: 'x' } }, { doneBy: 'x' }, { attempts: [] }, { log: [] }, { worked: null }, { touched: null }, { claim: null }, { evidence: '9 pass' }, { $append: { review: [1] } }, { $append: { log: [] } }]) for (const who of [[], ['--by', 't1']]) assert.match(no('update', 'one', JSON.stringify(p), ...who), /written by the board itself/, JSON.stringify(p));
  assert.deepEqual([row('one').review.state, row('one').review.maker], ['waiting', 't1']);
  // done: somebody says it, whoever has the task counts as its maker, and it is refused on another's task and in Later.
  start('two'); assert.match(no('done', 'two', '--version', '1'), /needs --by/); ok('claim', 'two', '--by', 't2'); assert.match(no('done', 'two', '--version', '1', '--by', 't1'), /claimed by t2/);
  ok('log', 'two', '--by', 't2', 'changed the parser'); ok('done', 'two', '--version', '1', '--by', 't2'); assert.equal(row('two').attempts.at(-1).by, 't2'); assert.match(no('review', 'two', '--by', 't2', '--verdict', 'passed', '--note', '5 pass'), /worked on this/);
  start('late', { section: 'Later' }); ok('log', 'late', '--by', 't1', 'changed the parser'); assert.match(no('done', 'late', '--version', '1', '--by', 't1'), /Later/);
  // The way in of the owner works, and is seen.
  const last = (id) => row(id).log.at(-1).text;
  ok('update', 'one', '{"review":{"state":"passed"},"priority":"soon"}', '--force'); assert.equal(last('one'), 'changed with --force: review, priority'); ok('update', 'late', '{"status":"done"}', '--force'); assert.equal(last('late'), 'changed with --force: status');
  start('four'); ok('claim', 'four', '--by', 't4'); ok('done', 'four', '--force'); assert.equal(last('four'), 'changed with --force: done'); assert.equal(row('four').review, null); assert.equal(row('four').attempts.at(-1).by, 't4');
  start('five'); ok('claim', 'five', '--by', 't5'); ok('finish', 'five', '--by', 't5', '--evidence', '5 pass', '--force'); assert.equal(last('five'), 'changed with --force: finish'); assert.equal(row('five').review.state, 'waiting');
  // Taking the systems off finished work would take its review off as well.
  ok('systems', 'Linux,Windows'); start('six', { systems: ['Linux'] }); ok('claim', 'six', '--by', 't6'); ok('finish', 'six', '--by', 't6', '--evidence', '5 pass');
  for (const s of ['null', '[]', '["Windows"]']) assert.match(no('update', 'six', `{"systems":${s}}`), /only the owner takes a system off/, s); assert.equal(load(file).docs['tasks/six'].systems.Linux.review.state, 'waiting');
});

test('review: who worked on a system that is taken off cannot review the task, and work under way is not taken off', () => {
  const { file, ok, no } = sandbox(), doc = () => load(file).docs['tasks/one'], review = (who, system) => ['review', 'one', '--by', who, ...(system ? ['--system', system] : []), '--verdict', 'passed', '--note', '5 pass'];
  for (const [n, left] of [['1', '["Linux"]'], ['2', 'null'], ['3', '[]']]) for (const how of [[], ['--force'], 'page']) {
    ok('systems', 'Linux,Windows'); if (doc()) ok('delete', 'one'); ok('add', 'one', JSON.stringify({ ...parser, systems: ['Linux', 'Windows'] })); ok('claim', 'one', '--by', 't1', '--system', 'Windows'); ok('log', 'one', '--by', 't1', '--system', 'Windows', 'rewrote the parser');
    assert.match(no('update', 'one', `{"systems":${left}}`), /only the owner takes a system off/); assert.match(no('update', 'one', `{"systems":${left}}`, '--force'), /is working on this task for Windows now/); ok('release', 'one', '--by', 't1', '--system', 'Windows', '--note', 'the rest is easy');
    if (how === 'page') pageWrite(file, [{ op: 'update', path: 'tasks/one', body: { systems: JSON.parse(left) } }]); else ok('update', 'one', `{"systems":${left}}`, ...how);
    const system = left === '["Linux"]' ? 'Linux' : null, on = system ? ['--system', system] : []; ok('claim', 'one', '--by', 't2', ...on); ok('finish', 'one', '--by', 't2', '--evidence', '5 pass', ...on);
    assert.match(no(...review('t1', system)), /worked on this/, `${n} ${how}`); ok(...review('t3', system));
  }
});

test('review: only a task that said "none" before anybody started needs none, whoever says it and however long the log is', () => {
  const { ok, row } = sandbox(), end = (id) => { ok('finish', id, '--by', 't1', '--evidence', '5 pass'); return row(id).review?.state ?? null; }, none = '{"files":["none: only words"]}';
  ok('add', 'free', JSON.stringify({ title: 'Decide the name', files: ['none: a decision'] })); ok('claim', 'free', '--by', 't1'); ok('log', 'free', '--by', 't1', 'asked around about the name'); assert.equal(end('free'), null);
  ok('add', 'early', JSON.stringify({ title: 'Decide the colour' })); ok('update', 'early', none); ok('claim', 'early', '--by', 't1'); assert.equal(end('early'), null);
  ok('add', 'had', JSON.stringify(parser)); ok('update', 'had', none); assert.equal(end('had'), 'waiting', 'it had files');
  ok('add', 'begun', JSON.stringify({ title: 'Mend the page' })); ok('claim', 'begun', '--by', 't1'); ok('update', 'begun', none); assert.equal(end('begun'), 'waiting', 'it was claimed');
  ok('add', 'said', JSON.stringify({ title: 'Mend the menu' })); ok('log', 'said', '--by', 't1', 'changed the menu'); ok('update', 'said', none, '--by', 't1'); assert.equal(end('said'), 'waiting', 'work was logged');
});

test('review: what the page closes or passes without one is in the log', () => {
  const { file, ok, row } = sandbox(), last = (id) => row(id).log?.at(-1).text; for (const id of ['a', 'b', 'c']) ok('add', id, JSON.stringify({ ...parser, files: [`${id}.js`] }));
  pageWrite(file, [{ op: 'update', path: 'tasks/a', body: { status: 'done' } }, { op: 'update', path: 'tasks/c', body: { priority: 'soon' } }]); assert.equal(last('a'), 'set from the page: done, no review'); assert.equal(row('c').log, undefined);
  ok('claim', 'b', '--by', 't1'); ok('finish', 'b', '--by', 't1', '--evidence', '5 pass'); pageWrite(file, [{ op: 'update', path: 'tasks/b', body: { review: { state: 'passed', by: 't7' } } }]); assert.equal(last('b'), 'set from the page: review');
  pageWrite(file, [{ op: 'update', path: 'tasks/b', body: { review: null } }]); assert.equal(row('b').log.filter((l) => /^set from the page: review/.test(l.text)).length, 2);
  pageWrite(file, [{ op: 'update', path: 'tasks/a', body: { status: 'todo', ownerAction: { what: 'reopened', at: new Date().toISOString(), seen: false } } }]); assert.equal(row('a').log.length, 1, 'opened again is no review');
  assert.match(fs.readFileSync(path.join(ROOT, 'server', 'board-server.mjs'), 'utf8'), /parts\[2\] === 'write'[\s\S]{0,900}pageWrite\(list\.file, \[/); assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'server', 'server.mjs'), 'utf8'), /\bwriteAll\(/);
});

test('review: a background program that says "checked" is not believed, also under the adapter\'s name', { skip: process.platform === 'win32' }, async (t) => {
  const run = async (program) => {
    const { env, file, ok, row } = sandbox(), dir = path.dirname(file), repo = path.join(dir, 'app'), state = path.join(dir, 'runs'), codex = path.join(dir, 'codex'), git = (...a) => assert.equal(spawnSync('git', ['-C', repo, ...a]).status, 0); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    fs.mkdirSync(repo); fs.mkdirSync(state); git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid'); fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n'); git('add', '.'); git('commit', '-qm', 'base');
    fs.writeFileSync(codex, `#!/usr/bin/env node\nconst fs=require('node:fs'),p=fs.readFileSync(0,'utf8'),out=o=>fs.writeFileSync(process.argv[process.argv.indexOf('--output-last-message')+1],JSON.stringify(o));if(p.startsWith('You check'))out({verdict:'pass',report:'Ran it, 5 pass.'});else out({status:'done',report:'Nothing to change, 5 pass.'});`, { mode: 0o755 });
    fs.writeFileSync(path.join(dir, 'fake.mjs'), "process.stdin.resume().on('end',()=>console.log(JSON.stringify({status:'done',evidence:'5 pass',checked:true})))"); fs.symlinkSync(path.join(ROOT, 'bin', 'codex-worker.mjs'), path.join(dir, 'link.mjs')); fs.writeFileSync(path.join(dir, 'codex-worker.mjs'), fs.readFileSync(path.join(dir, 'fake.mjs')));
    ok('add', 'one', JSON.stringify(parser)); ok('nonstop', 'on');
    const child = spawn(process.execPath, [path.join(ROOT, 'bin', 'coordinator.mjs'), '--codex-auto', 'app', '1', process.execPath, path.join(dir, program), 'app', repo, state, codex], { env: { ...env, TODO_SMIA: path.join(dir, 'smia') }, stdio: 'ignore' });
    try { for (let i = 0; i < 200 && row('one').status !== 'done'; i++) await new Promise((r) => { setTimeout(r, 100); }); } finally { child.kill(); await new Promise((r) => { child.once('close', r); }); }
    return [row('one').status, row('one').review?.state];
  };
  // The adapter itself never hands its "checked" on (reply() in bin/codex-worker.mjs), so today its work waits as well.
  assert.deepEqual(await Promise.all(['link.mjs', 'fake.mjs', 'codex-worker.mjs'].map(run)), Array(3).fill(['done', 'waiting']));
});

test('rules: "rules": "off" in the registry switches the checks off', () => {
  const { ok } = sandbox({ rules: 'off' });
  ok('add', 'login', JSON.stringify({ title: 'Fix' }));
});

test('rules: MCP gives every agent the rules and enforces them', async () => {
  const { env } = sandbox();
  const child = spawn(process.execPath, [path.join(ROOT, 'mcp', 'server.mjs')], { env, cwd: path.dirname(env.TODO_REGISTRY), stdio: ['pipe', 'pipe', 'ignore'] });
  try {
    const lines = readline.createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    let id = 0;
    const call = async (method, params) => { child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n'); return JSON.parse((await lines.next()).value).result; };
    const init = await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    assert.match(init.instructions, /Rules for agents/);
    const thin = await call('tools/call', { name: 'todo_add', arguments: { row: 'thin', data: { title: 'Fix login' } } });
    assert.ok(!thin.isError, thin.content[0].text);
    const good = await call('tools/call', { name: 'todo_add', arguments: { row: 'login', data: full } });
    assert.ok(!good.isError, good.content[0].text);
  } finally { child.kill(); }
});

test('page: the office shows who works on which system, and the overview keeps system tasks off its list', async () => {
  const { get, send, summary, office } = await board(() => Promise.resolve());
  summary({ systems: ['Linux', 'Windows'] });
  const claim = (by) => ({ by, at: 95000, until: 9e12 });
  send([
    { id: 'dlna', no: 1, title: 'DLNA', status: 'in_progress', section: 'Next', systems: { Linux: { status: 'done', doneBy: 'lin', doneAt: 90000 }, Windows: { status: 'in_progress', claim: claim('win') } },
      log: [{ by: 'lin', at: 89000, text: 'checked on the TV', system: 'Linux' }, { by: 'win', at: 95000, text: 'claimed', system: 'Windows' }] },
    { id: 'docs', no: 2, title: 'Docs', status: 'in_progress', section: 'Next', claim: claim('writer') },
  ]);
  assert.deepEqual([...office().cast].map((a) => [a.name, a.id, a.system].join(' ')), ['win dlna Windows', 'writer docs ']);
  const ids = () => get('list').all.filter((n) => n.dataset.id).map((n) => n.dataset.id);
  assert.deepEqual(ids(), ['docs']);
  // An agent's task opens on the tab of its system.
  office().open('dlna', 'Windows');
  assert.equal(get('systems').children[2]['aria-pressed'], 'true');
  assert.ok(ids().includes('dlna'));
  assert.deepEqual([...office().cast].map((a) => a.name), ['win', 'writer']);
});

// One MCP session on its own board, for the ways round the rules a review found.
async function mcp(env, use) {
  const child = spawn(process.execPath, [path.join(ROOT, 'mcp', 'server.mjs')], { env, cwd: path.dirname(env.TODO_REGISTRY), stdio: ['pipe', 'pipe', 'ignore'] });
  try {
    const lines = readline.createInterface({ input: child.stdout })[Symbol.asyncIterator](); let id = 0;
    const call = async (method, params) => { child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) + '\n'); return JSON.parse((await lines.next()).value).result; };
    await call('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    await use(async (name, args) => { const r = await call('tools/call', { name, arguments: args }); return { bad: !!r.isError, text: r.content[0].text }; });
  } finally { child.kill(); }
}
const log = 'kept the target page in the session';

test('rules: finishing many rows at once needs work in their logs; assignment lines and claim notes are none', async () => {
  const { env } = sandbox();
  await mcp(env, async (tool) => {
    await tool('todo_add', { row: 'one', data: full });
    assert.match((await tool('todo_done', { rows: ['one'], version: '1.0.0' })).text, /log shows no work/);
    const got = await tool('todo_wait', { by: 'auto', seconds: 0 });
    assert.match(got.text, /Already claimed/);
    assert.match((await tool('todo_done', { rows: ['one'], version: '1.0.0' })).text, /log shows no work/);
    await tool('todo_claim', { row: 'one', release: true, note: 'nothing done yet, next: read the login code' });
    await tool('todo_claim', { row: 'one', note: 'I will start on this task right now' });
    assert.match((await tool('todo_done', { rows: ['one'], version: '1.0.0' })).text, /log shows no work/);
    await tool('todo_update', { row: 'one', log });
    assert.match((await tool('todo_done', { rows: ['one'], evidence: 'it all works fine' })).text, /needs evidence/);
    assert.equal((await tool('todo_finish', { row: 'one', evidence })).bad, false);
  });
});

test('rules: a finished system stays finished, and its state cannot be taken off the row', async () => {
  const { env, ok, row } = sandbox();
  ok('systems', 'Linux,Windows');
  await mcp(env, async (tool) => {
    await tool('todo_add', { row: 'both', data: { ...full, systems: ['Linux', 'Windows'] } });
    await tool('todo_claim', { row: 'both', system: 'Linux' });
    assert.equal((await tool('todo_update', { row: 'both', system: 'Linux', data: { status: 'waiting' } })).text.replace(/\..*/s, ''), 'both updated'); // its holder may
    await tool('todo_update', { row: 'both', system: 'Linux', data: { status: 'in_progress' }, log });
    assert.equal((await tool('todo_finish', { row: 'both', system: 'Linux', evidence })).bad, false);
    assert.match((await tool('todo_update', { row: 'both', system: 'Linux', data: { status: 'todo' } })).text, /This row is done/);
    assert.match((await tool('todo_update', { row: 'both', data: { systems: ['Linux'] } })).text, /only the owner takes a system off/);
    // Work logged on Linux does not count for Windows.
    await tool('todo_claim', { row: 'both', system: 'Windows' });
    assert.match((await tool('todo_done', { rows: ['both'], system: 'Windows', version: '1.0.0' })).text, /log shows no work/);
    assert.equal(row('both').systems.Linux.status, 'done');
    // A task all systems share is allowed when it says so.
    assert.equal((await tool('todo_add', { row: 'shared', data: { ...full, systems: [] } })).bad, false);
    assert.equal(row('shared').systems, undefined);
  });
});

test('rules: a task that was the owner\'s to do gets its drafts when an agent takes it over', async () => {
  const { env, row } = sandbox();
  await mcp(env, async (tool) => {
    await tool('todo_add', { row: 'thin', data: { title: full.title, note: full.note, owner: 'owner' } });
    assert.equal(row('thin').drafted, undefined);
    assert.equal((await tool('todo_update', { row: 'thin', data: { owner: 'claude' } })).bad, false);
    assert.ok(row('thin').drafted.kind);
  });
});

test('charts: a session writes only its own project\'s charts; a dropped step counts as settled', async () => {
  const { env, file, ok } = sandbox();
  const reg = JSON.parse(fs.readFileSync(env.TODO_REGISTRY, 'utf8'));
  const other = file.replace('todo.json', 'other.json');
  reg.projects = [{ ...reg.projects[0] }, { key: 'other', label: 'Other', match: 'zz-nowhere-zz', file: other }];
  fs.writeFileSync(env.TODO_REGISTRY, JSON.stringify(reg));
  const chart = { id: 'c', title: 'Plan', steps: [{ id: 'a', label: 'A', progress: 0 }] };
  await mcp(env, async (tool) => {
    assert.equal((await tool('todo_chart', { action: 'set', project: 'other', chart })).bad, true);
    assert.equal((await tool('todo_chart', { action: 'set', chart })).bad, false);
  });
  assert.ok(!fs.existsSync(other));
  write(file, 'set', 'tasks/gone', { no: 9, title: 'Gone', status: 'dropped' });
  ok('chart', 'set', JSON.stringify({ id: 'd', title: 'Plan', steps: [{ id: 'a', label: 'A', rows: ['gone'] }] }));
  assert.match(ok('chart', 'd'), /100%/);
});

test('coordinator: a brief for a system names it in every step', () => {
  const { ok } = sandbox();
  ok('systems', 'Linux,Windows');
  ok('add', 'both', JSON.stringify({ ...full, systems: ['Linux', 'Windows'] }));
  const text = ok('coordinate', '--system', 'Windows');
  assert.match(text, /agent: "t001", system: "Windows" on every call/);
  assert.match(text, /say --by t001 --system "Windows" "start #001"/);
});

test('page: a blocker on another tab counts as done, and typed system names survive an update', async () => {
  const { get, send, summary, document } = await board(() => Promise.resolve());
  summary({ systems: ['Linux', 'Windows'], release: { name: 'v2', deadline: '2030-01-02T12:00', steps: [{ name: 'Win', date: '2030-01-02', tasks: ['win'] }] } });
  const rows = [
    { id: 'win', no: 1, title: 'Win part', status: 'done', section: 'Next', systems: { Windows: { status: 'done' } } },
    { id: 'lin', no: 2, title: 'Lin part', status: 'todo', section: 'Next', blockedBy: ['001'], systems: { Linux: { status: 'todo' } } },
  ];
  send(rows);
  get('systems').children[1].events.click();
  assert.doesNotMatch(get('list').text, /blocked by/);
  assert.ok(get('list').all.some((n) => n.tag === 'button' && n.textContent === 'Start'));
  assert.match(get('flow-stages').text, /Done/);
  assert.doesNotMatch(get('flow-stages').text, /Check links/);
  get('systems').children.at(-1).events.click();
  const input = () => get('systems').all.find((n) => n.tag === 'input');
  input().value = 'Linux, Windows, macOS'; input().events.input();
  document.activeElement = null;
  send(rows);
  assert.equal(input().value, 'Linux, Windows, macOS');
});

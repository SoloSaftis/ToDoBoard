import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { endAttempt, nextTry, outcomesOf, reopenAttempt, resting, statsOf } from '../server/attempts.mjs';
import { Awake } from '../server/awake.mjs';
process.env.TODO_SMIA ??= fs.mkdtempSync(path.join(os.tmpdir(), 'tb-smia-')); // never this computer's own Smia settings: they hold what is installed here

const at = (min) => new Date(Date.UTC(2026, 0, 1, 0, min)).toISOString();
const tried = (...outcomes) => outcomes.map((outcome, i) => ({ by: 'w', from: at(i * 10), to: at(i * 10 + 5), outcome }));

test('tries: no answer, wrong and right are told apart, and minutes count per right answer', () => {
  const doc = { claim: { by: 'w', at: at(0) } }; endAttempt(doc, at(7), 'none', 'time was up');
  assert.deepEqual([doc.attempts[0].outcome, doc.attempts[0].why], ['none', 'time was up']);
  const s = statsOf([{ attempts: tried('none', 'wrong', 'right') }]);
  assert.deepEqual([s.right, s.none, s.wrong, s.minutes, s.lost, s.perRight], [1, 1, 1, 15, 10, 15]);
  const again = { attempts: [...tried('right'), { ...tried('right')[0], from: at(70), to: at(75) }] }; again.attempts.pop(); reopenAttempt(again); again.attempts.push({ by: 'w', from: at(70), to: at(75), outcome: 'right' });
  assert.deepEqual(outcomesOf(again).map((a) => a.outcome), ['wrong', 'right']);
  assert.match(nextTry({ attempts: again.attempts.slice(0, 1), comments: [{ by: 'owner', at: at(66), text: 'Reopened: it does not work.' }] }).advice, /reopened/);
  assert.equal(outcomesOf({ attempts: tried('right'), evidenceCheck: { all: { ok: false, at: at(60), weak: [] } } })[0].outcome, 'unproven');
});
test('tries: three failed ones stop the task until the owner says something; faults rest it', () => {
  assert.equal(nextTry({ attempts: tried('none', 'none') }).stop, false);
  assert.equal(nextTry({ attempts: tried('none', 'none', 'wrong') }).stop, true);
  assert.equal(nextTry({ attempts: tried('none', 'none', 'wrong'), decision: { answeredAt: at(99) } }), null);
  assert.equal(nextTry({ attempts: tried(...Array(9).fill('fault')) }), null); // an outage is no task's fault
  assert.equal(resting({ attempts: tried('fault', 'fault', 'fault') }, Date.parse(at(30))), true);
  assert.equal(resting({ attempts: tried('fault', 'fault', 'fault') }, Date.parse(at(90))), false);
});
test('awake: held while on, let go when off, and a missing program is no error', { skip: process.platform === 'win32' }, async () => {
  const a = new Awake(['cat']); a.set(true); assert.equal(a.held, true); a.set(false); assert.equal(a.held, false);
  const none = new Awake(['no-such-program-here']); none.set(true); await new Promise((r) => { setTimeout(r, 200); }); assert.equal(none.held, false);
});

test('the board: pause stops new work, non-stop is the owner\'s, context reaches the agent and edits never overwrite', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-run-')), file = path.join(dir, '.todo', 'todo.json');
  fs.mkdirSync(path.dirname(file)); fs.mkdirSync(path.join(dir, 'me'));
  process.env.TODO_REGISTRY = path.join(dir, 'projects.json'); process.env.TODO_PERSONAL = path.join(dir, 'me');
  fs.writeFileSync(process.env.TODO_REGISTRY, JSON.stringify({ projects: [{ key: 'app', label: 'App', match: dir, file }] }));
  const board = (meta) => fs.writeFileSync(file, JSON.stringify({ docs: { 'meta/summary': meta, 'tasks/a': { no: 1, title: 'One', status: 'todo', section: 'Now', sectionOrder: 1, order: 1, acceptance: ['it is there'], verify: 'look', files: ['a'], effort: 'low' } } }));
  const { keepGoing, updateRow, assignReady, claimRow, workWaits } = await import('../server/lists.mjs'), { write } = await import('../server/store.mjs'), { changeContext, contextFor, contextText, withContext } = await import('../server/context.mjs');
  try {
    board({ title: 'T' }); assert.match(keepGoing('app').reason, /001 "One"/);
    board({ title: 'T', dispatchPaused: true, nonStop: true }); assert.equal(keepGoing('app'), null);

    assert.throws(() => updateRow('app', 'a', { status: 'in_progress' }, { by: { name: 'x', session: 's' }, strict: true }), /paused/i);
    // Only the page decides on tools, and a new header does not lose the decision.
    const deny = { demo: { verdict: 'ask', status: 'refused', decidedBy: 'owner' } };
    board({ title: 'T', tools: deny });
    assert.throws(() => updateRow('app', 'meta/summary', { tools: { demo: { status: 'allowed' } } }), /owner/);
    write(file, 'set', 'meta/summary', { title: 'New' }); assert.deepEqual(JSON.parse(fs.readFileSync(file)).docs['meta/summary'].tools, deny);
    assert.throws(() => write(file, 'delete', 'meta/summary'));
    // A task for other systems than this computer's is left alone, and work for this one goes on.
    const other = process.platform === 'win32' ? ['Linux', 'macOS'] : ['Windows', 'Haiku'];
    board({ title: 'T', nonStop: true, systems: other });
    updateRow('app', 'a', { systems: other }); assert.equal(workWaits('app'), false); assert.equal(assignReady('app', { name: 'w1', session: 's1' }), null);
    // Reopening counts the last try as wrong, on the page's own write.
    board({ title: 'T' }); claimRow('app', 'a', { name: 'w1', session: 's1' });
    updateRow('app', 'a', { attempts: tried('right'), claim: null, status: 'done' }); write(file, 'update', 'tasks/a', { status: 'todo', ownerAction: { what: 'reopened', at: at(9) } });
    assert.equal(JSON.parse(fs.readFileSync(file)).docs['tasks/a'].attempts[0].outcome, 'wrong');

    assert.equal(withContext('app', 'card'), 'card');
    const { id } = changeContext('app', { scope: 'project', title: 'Rules & words', text: 'A film is a title.' });
    changeContext('app', { scope: 'personal', title: 'Style', text: 'Plain words.' });
    assert.equal(id, 'rules-words');
    assert.equal(fs.readFileSync(path.join(dir, '.todo/context/rules-words.md'), 'utf8'), '# Rules & words\n\nA film is a title.\n');
    assert.match(withContext('app', 'card'), /Plain words\.[^]*A film is a title\.[^]*card$/);
    const { SYSTEM_PROMPT } = await import('../server/localai.mjs'), known = contextFor('app').small.text; assert.ok(known.startsWith(SYSTEM_PROMPT)); assert.match(known, /A film is a title/); // the coordinator AI knows it too
    const entry = () => contextFor('app').places[1].entries.find((e) => e.id === id), seen = entry().stamp;
    changeContext('app', { scope: 'project', id, seen, on: false });
    assert.doesNotMatch(contextText('app'), /film/); assert.equal(entry().on, false);
    fs.writeFileSync(path.join(dir, '.todo/context/off/rules-words.md'), '# Rules\n\nChanged in an editor.\n');
    assert.throws(() => changeContext('app', { scope: 'project', id, seen, text: 'old window' }), (e) => e.conflict === true);
    fs.symlinkSync(process.env.TODO_REGISTRY, path.join(dir, '.todo/context/link.md'));
    assert.equal(contextFor('app').places[1].entries.length, 1);
    fs.writeFileSync(path.join(dir, '.todo/context/big.md'), 'x'.repeat(90000)); // too big to list, still not to be overwritten
    assert.equal(changeContext('app', { scope: 'project', title: 'Big', text: 'small' }).id, 'big-2');
    assert.equal(changeContext('app', { scope: 'project', title: 'Link', text: 'x' }).id, 'link-2');
    for (const bad of [{ scope: 'other', title: 'x' }, { scope: 'project', id: '../../todo', seen: 'x' }, { scope: 'project', title: ' ' }]) assert.throws(() => changeContext('app', bad));
    changeContext('app', { scope: 'project', id, seen: entry().stamp, remove: true });
    assert.equal(fs.readdirSync(path.join(dir, '.todo/context/removed')).length, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('context: whole notes are chosen, the important first, then those that fit the task; what was given is kept to look at', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-pick-')), file = path.join(dir, '.todo/todo.json'), old = [process.env.TODO_SMIA, process.env.TODO_PERSONAL]; fs.mkdirSync(path.dirname(file)); fs.writeFileSync(file, '{"docs":{}}'); process.env.TODO_REGISTRY ??= path.join(dir, 'projects.json'); const { REGISTRY } = await import('../server/store.mjs'); assert.ok(REGISTRY.startsWith(os.tmpdir() + path.sep)); fs.mkdirSync(path.dirname(REGISTRY), { recursive: true }); fs.writeFileSync(REGISTRY, JSON.stringify({ projects: [{ key: 'pick', label: 'P', match: dir, file }] })); process.env.TODO_SMIA = path.join(dir, 'smia'); process.env.TODO_PERSONAL = path.join(dir, 'me');
  try {
    const { changeContext, contextFor, contextParts, coordinatorText, withContext } = await import('../server/context.mjs'), fill = (w) => `${w} `.repeat(Math.floor(5000 / (w.length + 1))), add = (title, text, first) => changeContext('pick', { scope: 'project', title, text, first }).id; add('Alpha', fill('apple')); add('Beta', fill('banana')); add('Gamma', fill('cherry')); const z = add('Zulu', 'Never delete anything.', true);
    const a = contextParts('pick', 'a task about cherry cake'); assert.ok(a.text.length <= 12000); assert.ok(a.notes.includes('Zulu') && a.notes.includes('Gamma')); assert.equal(a.left.length, 1); assert.match(a.text, /no room for: (Alpha|Beta)/); assert.doesNotMatch(a.text, /cut here/); assert.match(coordinatorText('pick'), /Never delete anything/); const e = contextFor('pick').places[1].entries.find((x) => x.id === z); assert.deepEqual([e.first, e.text], [true, 'Never delete anything.']);
    changeContext('pick', { scope: 'project', id: z, seen: e.stamp, text: 'Never.' }); assert.equal(contextFor('pick').places[1].entries.find((x) => x.id === z).first, true); const card = withContext('pick', 'banana bread', { to: 'worker', task: '001 Bread' }), [g] = contextFor('pick').given; assert.equal(g.text, card); assert.deepEqual([g.to, g.about, g.left.length], ['worker', '001 Bread', 1]); assert.ok(g.notes.includes('Beta')); changeContext('pick', { scope: 'given' }); assert.equal(contextFor('pick').given.length, 0);
  } finally { for (const [i, k] of ['TODO_SMIA', 'TODO_PERSONAL'].entries()) if (old[i] === undefined) delete process.env[k]; else process.env[k] = old[i]; fs.rmSync(dir, { recursive: true, force: true }); }
});

test('non-stop worker: checked work lands on its own branch, failed work is kept for the next try, the checkout stays', { skip: process.platform !== 'linux' }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-non-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const repo = path.join(dir, 'app'), state = path.join(dir, 'runs'), fake = path.join(dir, 'codex'), file = path.join(repo, 'a.txt');
  fs.mkdirSync(repo); fs.mkdirSync(state);
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim(), own = (...a) => execFileSync('git', ['--git-dir', path.join(state, 'work.git'), ...a], { encoding: 'utf8' }).trim();
  git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid'); fs.writeFileSync(file, 'one\n'); git('add', '.'); git('commit', '-qm', 'base');
  const head = git('rev-parse', 'HEAD');
  fs.writeFileSync(fake, `#!/usr/bin/env node
const fs=require('node:fs'),p=fs.readFileSync(0,'utf8'),out=o=>fs.writeFileSync(process.argv[process.argv.indexOf('--output-last-message')+1],JSON.stringify(o));
if(p.startsWith('You check')){if(p.includes('MEDDLE'))fs.appendFileSync('a.txt','x');if(p.includes('made.bin')){out({verdict:'fail',report:'not handed in: made.bin'});process.exit(0)}if(p.includes('wrote the file and looked'))process.exit(9);const ok=!p.includes('BAD');out({verdict:ok?'pass':'fail',report:ok?'all points seen in the files':'point one is missing'});}
else{if(p.includes('CRASH'))process.exit(3);if(p.includes('IGNORED')){fs.writeFileSync('.gitignore','*.bin\\n');fs.writeFileSync('made.bin','x')}const had=fs.existsSync('b.txt')?fs.readFileSync('b.txt','utf8'):'';fs.writeFileSync(p.includes('OTHER')?'c.txt':'b.txt',had+'new\\n');out({status:'done',report:'wrote the file and looked at it'});}
`, { mode: 0o700 });
  const run = (task, card, again = false) => JSON.parse(execFileSync(process.execPath, [fileURLToPath(new URL('../bin/codex-worker.mjs', import.meta.url)), 'app', repo, state, fake], { input: JSON.stringify({ project: 'app', task, title: 'Task ' + task, card, nonStop: true, again, effort: 'low' }), encoding: 'utf8' }));
  assert.equal(run('001', 'good').status, 'done');
  assert.equal(own('show', 'nonstop:b.txt'), 'new');
  const bad = run('002', 'BAD OTHER'); assert.deepEqual([bad.status, bad.outcome], ['unfinished', 'wrong']);
  assert.throws(() => own('show', 'nonstop:c.txt'));
  assert.match(own('show', 'refs/tries/002:c.txt'), /new/);
  const crash = run('003', 'CRASH'); assert.deepEqual([crash.outcome, crash.fault], ['none', true]);
  assert.equal(run('002', 'OTHER', true).status, 'done');
  assert.match(own('show', 'nonstop:c.txt'), /new/);
  assert.throws(() => own('rev-parse', '--verify', '-q', 'refs/tries/002'));
  // A check that changes the work does not count, and ignored files are named to it.
  const meddled = run('005', 'MEDDLE'); assert.deepEqual([meddled.status, meddled.outcome], ['unfinished', 'partial']); assert.match(meddled.note, /changed files itself/);
  const left = run('006', 'IGNORED'); assert.equal(left.status, 'unfinished'); assert.match(left.note, /not handed in: made\.bin/);
  // The owner's newer commit joins the collected work.
  fs.writeFileSync(file, 'two\n'); git('commit', '-qam', 'owner'); assert.equal(run('004', 'OTHER').status, 'done'); assert.equal(own('show', 'nonstop:a.txt'), 'two');
  assert.equal(git('rev-parse', 'HEAD~1'), head); assert.equal(git('status', '--porcelain'), ''); assert.equal(git('branch', '--list', 'nonstop'), '');
});

test('non-stop worker: stopped work is not collected', { skip: process.platform !== 'linux' }, async (t) => {
  const { spawn } = await import('node:child_process'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-stop-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const repo = path.join(dir, 'app'), state = path.join(dir, 'runs'), fake = path.join(dir, 'codex'), git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8' }).trim(); fs.mkdirSync(repo); fs.mkdirSync(state);
  git('init', '-q'); git('config', 'user.name', 'Test'); git('config', 'user.email', 'test@example.invalid'); fs.writeFileSync(path.join(repo, 'a.txt'), 'one\n'); git('add', '.'); git('commit', '-qm', 'base');
  fs.writeFileSync(fake, `#!/usr/bin/env node\nconst fs=require('node:fs'),p=fs.readFileSync(0,'utf8'),out=o=>fs.writeFileSync(process.argv[process.argv.indexOf('--output-last-message')+1],JSON.stringify(o));if(p.startsWith('You check'))out({verdict:'pass',report:'all points seen in the files'});else{fs.writeFileSync('b.txt','new');out({status:'done',report:'wrote the file and looked at it'})}`, { mode: 0o700 });
  const run = (task, answer) => new Promise((resolve) => { const c = spawn(process.execPath, [fileURLToPath(new URL('../bin/codex-worker.mjs', import.meta.url)), 'app', repo, state, fake], { stdio: ['pipe', 'pipe', 'inherit', 'ipc'] }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.on('message', (m) => { if (m?.ask === 'add') c.send(answer); }); c.on('close', () => resolve(JSON.parse(out))); c.stdin.end(JSON.stringify({ project: 'app', task, title: 'T', card: 'x', nonStop: true, effort: 'low' })); });
  const no = await run('001', 'no'); assert.equal(no.status, 'unfinished'); assert.match(no.note, /stopped or given/); assert.throws(() => execFileSync('git', ['--git-dir', path.join(state, 'work.git'), 'show', 'nonstop:b.txt'], { stdio: 'ignore' }));
  assert.equal((await run('002', 'yes')).status, 'done');
});

test('coordinator: open steps close with the task, a board-wide problem blames no task and is shown, an outage asks nothing', { skip: process.platform === 'win32' }, async (t) => {
  const { spawn } = await import('node:child_process');
  const one = async (reply, until) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-co-')), file = path.join(dir, 'todo.json'), worker = path.join(dir, 'w.mjs'), reg = path.join(dir, 'projects.json');
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const row = (no) => ({ no, title: 'T' + no, status: 'todo', section: 'Now', sectionOrder: 1, order: no, files: ['f' + no], acceptance: ['x'], subtasks: [{ title: 'step', status: 'todo' }] });
    fs.writeFileSync(file, JSON.stringify({ docs: { 'meta/summary': { title: 'T', nonStop: true }, 'tasks/a': row(1), 'tasks/b': row(2) } }));
    fs.writeFileSync(reg, JSON.stringify({ projects: [{ key: 'app', label: 'App', match: dir, file }] }));
    fs.writeFileSync(worker, `process.stdin.resume().on('end',()=>console.log(${JSON.stringify(JSON.stringify(reply))}))`);
    const child = spawn(process.execPath, [fileURLToPath(new URL('../bin/coordinator.mjs', import.meta.url)), 'app', '1', process.execPath, worker], { env: { ...process.env, TODO_REGISTRY: reg, TODO_SMIA: path.join(dir, 'smia'), TODO_FREE_MEMORY: '64e9', TODO_AGENT_MEMORY: '1e9' }, stdio: 'ignore' });
    const docs = () => JSON.parse(fs.readFileSync(file, 'utf8')).docs;
    try { for (let i = 0; i < 100 && !until(docs()); i++) await new Promise((r) => { setTimeout(r, 100); }); } finally { child.kill(); await new Promise((r) => { child.once('close', r); }); }
    return docs();
  };
  const [done, clash, outage] = await Promise.all([
    one({ status: 'done', evidence: 'node --test: 3 pass, 0 fail; looked at the result' }, (d) => d['tasks/b'].status === 'done'),
    one({ status: 'unfinished', board: true, note: 'The branch nonstop clashes with your newest commit.' }, (d) => d['meta/summary'].workNote && !d['tasks/a'].claim),
    one({ status: 'unfinished', fault: true, note: 'Codex stopped before it answered.' }, (d) => d['meta/summary'].workNote),
  ]);
  assert.deepEqual([done['tasks/a'].status, done['tasks/a'].subtasks[0].status, done['tasks/a'].attempts.length], ['done', 'done', 1]);
  assert.match(clash['meta/summary'].workNote.text, /clashes/); assert.deepEqual([clash['tasks/a'].status, clash['tasks/b'].status, clash['tasks/b'].attempts], ['todo', 'todo', undefined]);
  assert.match(outage['meta/summary'].workNote.text, /keeps failing/); assert.equal(outage['tasks/a'].decision, undefined);
});

test('two failed tries: somebody plans again before the third, and one new plan is enough', () => {
  const day = (h) => new Date(Date.UTC(2026, 0, 1, h)).toISOString();
  const tries = (...o) => o.map((outcome, i) => ({ outcome, from: day(i), to: day(i + 1) }));
  assert.equal(nextTry({ attempts: tries('wrong') }).replan, false);
  assert.equal(nextTry({ attempts: tries('wrong', 'wrong') }).replan, true);
  assert.equal(nextTry({ attempts: tries('wrong', 'wrong'), log: [{ at: day(1), text: 'New plan: too early' }] }).replan, true);
  assert.equal(nextTry({ attempts: tries('wrong', 'wrong'), log: [{ at: day(5), text: 'New plan: another way in' }] }).replan, false);
  // A plan made after the last failure holds through a try that got part of the way.
  const plan = { at: day(2), text: 'New plan: another way in' };
  assert.equal(nextTry({ attempts: tries('wrong', 'wrong', 'partial'), log: [plan] }).replan, false);
  assert.match(nextTry({ attempts: tries('wrong', 'wrong'), log: [plan] }).advice, /Follow the New plan/);
  assert.match(nextTry({ attempts: tries('wrong', 'wrong', 'partial'), log: [plan] }).advice, /Go on from there/);
  assert.match(nextTry({ attempts: tries('wrong', 'wrong', 'partial'), log: [{ ...plan, at: day(9) }] }).advice, /Follow the New plan/);
  // The log is shared by a row's systems: a plan for Linux is not one for Windows.
  const two = (system) => nextTry({ system, attempts: tries('wrong', 'wrong'), log: [{ ...plan, system: 'Linux' }] }).replan;
  assert.equal(two('Linux'), false); assert.equal(two('Windows'), true);
  assert.equal(nextTry({ attempts: tries('wrong', 'wrong', 'wrong') }).replan, false); // the owner decides now
});

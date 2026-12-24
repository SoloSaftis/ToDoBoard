import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import http from 'node:http'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROLES, evidenceJob, evidenceResult, fillResult, fillJob, jobsFor, likelyFiles, planJob, planResult, steadyPlan, stillWanted } from '../server/localai.mjs';
import { write } from '../server/store.mjs';
const ROOT = path.join(import.meta.dirname, '..');
const thin = { id: 'thin', no: 1, title: 'Casting loses the title', status: 'todo', section: 'Next', order: 1 };
const FILES = ['src/cast/dlna.js', 'src/login.js', 'docs/casting.md'];

test('local AI: only real files, only what the task lacks', () => {
  assert.equal(likelyFiles({ title: 'dlna casting loses title' }, FILES).includes('src/login.js'), false);
  const got = fillResult({ note: 'x'.repeat(90), acceptance: ['the title is shown on the TV', 'the title is shown on the TV', 'short'], verify: 'cast a film', files: ['src/cast/dlna.js', '/etc/passwd'], outOfScope: 'no redesign', kind: 'bug', effort: 'low', question: '' }, { ...thin, verify: 'the owner wrote this', effort: 'auto' }, FILES);
  assert.deepEqual(got.files, ['src/cast/dlna.js']); assert.deepEqual(got.acceptance, ['the title is shown on the TV']);
  assert.equal(got.verify, undefined); assert.equal(got.effort, 'low'); assert.equal(got.question, undefined);
});
test('local AI: a plan always holds every ready task once; missing proof counts as weak', () => {
  const rows = [{ id: 'a', no: 1, title: 'A' }, { id: 'b', no: 2, title: 'B' }], job = planJob(rows, '');
  assert.deepEqual(planResult({ steps: [{ task: '2', agent: 'todo-worker', why: 'w' }, { task: '2', agent: 'todo-worker', why: '' }, { task: '9', agent: 'todo-worker', why: '' }] }, job).map((s) => s.id), ['b', 'a']);
  assert.equal(evidenceResult([{ proven: 'shown' }], { acceptance: ['one', 'two'] }).ok, false);
  assert.equal(evidenceJob({ acceptance: 'one text, as older rows have it', evidence: 'x' }, '').asks.length, 1);
});
test('local AI: suggests on the board, changes no task and thinks once', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-ai-')), file = path.join(dir, 'todo.json'), reg = path.join(dir, 'projects.json');
  const done = { no: 2, title: 'Volume', status: 'done', doneAt: new Date().toISOString(), acceptance: ['volume is kept'], evidence: 'looks good to me' };
  fs.writeFileSync(file, JSON.stringify({ docs: { 'meta/summary': { title: 'T', aiSince: '2026-01-01T00:00:00.000Z' }, 'tasks/thin': { ...thin, id: undefined }, 'tasks/done': done } }));
  fs.writeFileSync(reg, JSON.stringify({ projects: [{ key: 'app', label: 'App', match: dir, file }] }));
  let asked = 0;
  const model = http.createServer((q, s) => { if (!q.url.endsWith('/chat/completions')) { s.statusCode = 404; return s.end(); } let b = ''; q.on('data', (d) => b += d).on('end', () => {
    asked++; const p = JSON.parse(b).response_format.json_schema.schema.properties;
    const a = p.steps ? { steps: [{ task: '1', agent: 'todo-scout', why: 'cause unknown' }] } : p.need ? { why: 'cast', need: 'none' } : p.proven ? { quote: 'looks good to me', proven: 'not shown' }
      : { note: 'n'.repeat(90), acceptance: ['the title is shown on the TV', 'the title stays after a pause'], verify: 'cast a film', files: [], outOfScope: 'no redesign', kind: 'bug', effort: 'medium', question: '' };
    s.setHeader('content-type', 'application/json'); s.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(a) } }] })); }); });
  await new Promise((r) => model.listen(0, '127.0.0.1', r));
  const env = { ...process.env, TODO_REGISTRY: reg, TODO_AI_URL: `http://127.0.0.1:${model.address().port}` };
  const run = (e = env) => new Promise((r) => { let err = ''; const c = spawn(process.execPath, [path.join(ROOT, 'bin/local-coordinator.mjs'), 'app', '--once'], { env: e }); c.stderr.on('data', (d) => err += d); c.on('close', (code) => r({ code, err })); });
  try {
    const first = await run(); assert.equal(first.err, ''); assert.equal(asked, 4);
    const docs = JSON.parse(fs.readFileSync(file, 'utf8')).docs;
    assert.equal(docs['tasks/thin'].status, 'todo'); assert.equal(docs['tasks/thin'].acceptance, undefined); assert.equal(docs['tasks/thin'].suggestion.kind, 'bug');
    assert.equal(docs['tasks/done'].status, 'done'); assert.equal(docs['tasks/done'].evidenceCheck.all.ok, false);
    assert.equal(docs['meta/summary'].plans.all.steps[0].agent, 'todo-scout');
    await run(); assert.equal(asked, 4); // nothing changed, so nothing to think about
    assert.equal((await run({ ...env, TODO_AI_URL: 'http://example.com:80' })).code, 2);
    // A board it sees for the first time: work finished before that is left alone.
    fs.writeFileSync(file, JSON.stringify({ docs: { 'meta/summary': { title: 'T' }, 'tasks/done': done } }));
    await run(); assert.equal(asked, 4);
  } finally { model.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('local AI: answers outside the choices are dropped; rows sharing a number stay apart; old plans go', () => {
  const bad = fillResult({ note: '', acceptance: [], verify: '', files: [], outOfScope: '', kind: { x: 1 }, effort: 'x'.repeat(1e6), question: '' }, thin, FILES);
  assert.deepEqual(bad, {});
  const rows = [{ id: 'a', no: 3, title: 'A' }, { id: 'b', no: 3, label: '003b', title: 'B', suggestion: { files: ['src/b.js'] } }], job = planJob(rows, '');
  assert.match(job.prompt, /src\/b\.js/);
  const steps = planResult({ steps: [{ task: '003b', agent: 'constructor', why: '' }, { task: '003b', agent: 'todo-worker', why: 'for b' }] }, job);
  assert.equal(steps[0].id, 'b'); assert.ok(steps.every((s) => Object.hasOwn(ROLES, s.agent)));
  assert.deepEqual(jobsFor({ docs: { 'meta/summary': { systems: ['Linux'], plans: { all: { steps: [{ id: 'a' }] } } } } }, [], () => []), [{ kind: 'clear', system: '' }]);
  const asked = fillJob(thin, FILES);
  assert.equal(stillWanted(asked, { docs: { 'tasks/thin': { ...thin } } }), true);
  assert.equal(stillWanted(asked, { docs: { 'tasks/thin': { ...thin, title: 'Something else now' } } }), false);
});

test('Use this: refused when a field was filled in meanwhile; systems keep a running claim', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-ai-')), file = path.join(dir, 'todo.json');
  const claim = { by: 's', session: 's', at: new Date().toISOString(), until: new Date(Date.now() + 6e5).toISOString() };
  fs.writeFileSync(file, JSON.stringify({ docs: { 'meta/summary': { systems: ['Linux', 'Windows'] }, 'tasks/a': { ...thin, acceptance: [], suggestion: { stamp: 'x' } }, 'tasks/b': { ...thin, no: 2, status: 'in_progress', claim } } }));
  const use = { acceptance: ['suggested check'], $expect: { $open: true, 'suggestion.stamp': 'x', acceptance: [] } };
  write(file, 'update', 'tasks/a', { acceptance: ['the agent wrote this'] });
  assert.throws(() => write(file, 'update', 'tasks/a', use), /changed since it was read/);
  write(file, 'update', 'tasks/a', { acceptance: [] }); write(file, 'update', 'tasks/a', use);
  const b = write(file, 'update', 'tasks/b', { systems: ['Linux', 'Windows'] });
  assert.equal(Object.values(b.systems).filter((s) => s.claim?.by === 's' && s.status === 'in_progress').length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('local AI: the model is restarted after a crash and never outlives the coordinator', { skip: process.platform === 'win32' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-ai-')), file = path.join(dir, 'todo.json'), reg = path.join(dir, 'projects.json'), fake = path.join(dir, 'llama-server'), pids = path.join(dir, 'pids');
  // Crashes on its second question the first time it runs, ignores a polite stop, and answers everything else.
  fs.writeFileSync(fake, `#!${process.execPath}
const fs = require('fs'), http = require('http'); process.on('SIGTERM', () => {}); const first = !fs.existsSync(${JSON.stringify(pids)}); fs.appendFileSync(${JSON.stringify(pids)}, process.pid + '\\n'); let n = 0;
http.createServer((q, s) => { if (q.url === '/health') return s.end('{}'); if (!q.url.endsWith('/chat/completions')) { s.statusCode = 404; return s.end(); } let b = ''; q.on('data', (d) => b += d).on('end', () => { if (first && ++n === 2) process.exit(1);
  const p = JSON.parse(b).response_format.json_schema.schema.properties; const a = p.steps ? { steps: [] } : { note: 'n'.repeat(90), acceptance: ['the title is shown on TV'], verify: 'v', files: [], outOfScope: 'o', kind: 'bug', effort: 'low', question: '' };
  s.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(a) } }] })); }); }).listen(Number(process.argv[process.argv.indexOf('--port') + 1]), '127.0.0.1');
`.replaceAll('\\\\n', '\\n'), { mode: 0o755 });
  fs.writeFileSync(file, JSON.stringify({ docs: { 'meta/summary': {}, ...Object.fromEntries([1, 2, 3].map((n) => [`tasks/t${n}`, { no: n, title: `Task number ${n}`, status: 'todo' }])) } }));
  fs.writeFileSync(reg, JSON.stringify({ projects: [{ key: 'app', label: 'App', match: dir, file }] }));
  const env = { ...process.env, TODO_REGISTRY: reg, TODO_AI_SERVER: fake, TODO_AI_MODEL: 'm.gguf', TODO_AI_URL: '', TODO_SMIA: path.join(dir, 'smia') };
  const alive = () => fs.readFileSync(pids, 'utf8').split('\n').filter(Boolean).filter((p) => { try { process.kill(Number(p), 0); return true; } catch { return false; } });
  const until = async (ok) => { for (let i = 0; i < 120; i++) { if (ok()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
  const child = spawn(process.execPath, [path.join(ROOT, 'bin/local-coordinator.mjs'), 'app'], { env, stdio: 'ignore' });
  try {
    const filled = () => Object.entries(JSON.parse(fs.readFileSync(file, 'utf8')).docs).filter(([k, d]) => k.startsWith('tasks/') && d.suggestion).length;
    assert.ok(await until(() => filled() === 3), 'every task got its suggestion after the crash');
    assert.equal(alive().length, 1);
    child.kill('SIGKILL');
    assert.ok(await until(() => alive().length === 0), 'the model stopped with the coordinator');
  } finally { child.kill('SIGKILL'); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('local AI: a request never is bigger than the model has room for, new notes make new advice, and the owner sees what it was told', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-fit-')), file = path.join(dir, 'todo.json'), reg = path.join(dir, 'projects.json'), notes = path.join(dir, 'context'), ROOM = 6000; fs.mkdirSync(notes); const got = [];
  fs.writeFileSync(file, JSON.stringify({ docs: { 'meta/summary': { title: 'T' }, 'tasks/thin': { ...thin, id: undefined } } })); fs.writeFileSync(reg, JSON.stringify({ projects: [{ key: 'app', label: 'App', match: dir, file }] })); fs.writeFileSync(path.join(notes, 'a.md'), `# Long\n\n${'word '.repeat(450)}\n`);
  const size = (m) => m.reduce((n, x) => n + x.content.length, 0), model = http.createServer((q, s) => { let b = ''; q.on('data', (d) => b += d).on('end', () => { const out = (o) => s.end(JSON.stringify(o)); if (q.url === '/props') return out({ default_generation_settings: { n_ctx: ROOM } }); const p = JSON.parse(b); if (q.url === '/apply-template') return out({ prompt: 'x'.repeat(size(p.messages)) }); if (q.url === '/tokenize') return out({ tokens: Array(p.content.length).fill(1) });
    got.push(p); if (p.stream) return s.end(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Yes.' } }] })}\n`); const w = p.response_format.json_schema.schema.properties; out({ choices: [{ message: { content: JSON.stringify(w.steps ? { steps: [] } : w.need ? { why: 'x', need: 'none' } : { note: 'n'.repeat(90), acceptance: ['the title is shown on the TV'], verify: 'cast a film', files: [], outOfScope: 'none', kind: 'bug', effort: 'medium', question: '' }) } }] }); }); });
  await new Promise((r) => model.listen(0, '127.0.0.1', r)); const env = { ...process.env, TODO_REGISTRY: reg, TODO_SMIA: path.join(dir, 'smia'), TODO_PERSONAL: path.join(dir, 'me'), TODO_AI_URL: `http://127.0.0.1:${model.address().port}` };
  const run = (args, input) => new Promise((r) => { let out = ''; const c = spawn(process.execPath, [path.join(ROOT, 'bin/local-coordinator.mjs'), ...args], { env }); c.stdout.on('data', (d) => out += d); c.on('close', () => r(out)); c.stdin.end(input ?? ''); });
  try {
    await run(['app', '--once']); assert.ok(got.length >= 1); for (const p of got) assert.ok(size(p.messages) + p.max_tokens <= ROOM, `${size(p.messages)}`); const n = got.length; await run(['app', '--once']); assert.equal(got.length, n);
    fs.writeFileSync(path.join(notes, 'b.md'), '# Titles\n\nTitles come from the file.\n'); await run(['app', '--once']); assert.ok(got.length > n); // another note: thought through again
    const { given } = await import('../server/handed.mjs'), before = process.env.TODO_SMIA; process.env.TODO_SMIA = env.TODO_SMIA; const list = given(file); if (before === undefined) delete process.env.TODO_SMIA; else process.env.TODO_SMIA = before; assert.equal(list[0].to, 'Coordinator AI'); assert.ok(got.some((p) => list[0].text === p.messages.map((m) => m.content).join('\n\n---\n')));
    got.length = 0; const talk = Array.from({ length: 9 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `${i} ${'x'.repeat(900)}` })); assert.match(await run(['--chat'], JSON.stringify({ about: 'b'.repeat(500), messages: talk })), /Yes/); assert.ok(size(got[0].messages) + 1500 <= ROOM); assert.match(got[0].messages.at(-1).content, /^8 /); assert.equal(got[0].messages[1].role, 'user');
    assert.match(await run(['--chat'], JSON.stringify({ about: '', messages: [{ role: 'user', content: 'y'.repeat(9000) }] })), /too long/); assert.equal(got.length, 1);
  } finally { model.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the plan is asked in two orders: a steady choice stays, a choice by place is no clear answer', async () => {
  const rows = ['c', 'a', 'b', 'd'].map((id) => ({ id, title: `Task ${id}`, label: id })), shown = [], names = (s) => s.map((x) => x.id).join('');
  const model = (choose) => async (q) => { const refs = [...q.prompt.matchAll(/<task>\n(\w):/g)].map((m) => m[1]); shown.push(refs.join('')); return { steps: choose(refs).map((task) => ({ task, agent: 'todo-worker', why: 'w' })) }; };
  const meant = (refs) => [...refs].sort((x, y) => 'bdac'.indexOf(x) - 'bdac'.indexOf(y));
  for (const list of [rows, [...rows].reverse()]) { const r = await steadyPlan(planJob(list, ''), model(meant)); assert.equal(names(r.steps), 'bdac'); assert.equal(r.unclear, false); }
  assert.deepEqual(shown, ['abcd', 'dcba', 'abcd', 'dcba'], 'however the board lists them, the questions are the same');
  // It just repeats what it was given: the board's own order stays, and it says so.
  const place = await steadyPlan(planJob(rows, ''), model((refs) => refs)); assert.equal(names(place.steps), 'cabd'); assert.equal(place.unclear, true);
  // Sure about the first, by place about the rest.
  const half = await steadyPlan(planJob(rows, ''), model((refs) => ['d', ...refs.filter((x) => x !== 'd')])); assert.equal(names(half.steps), 'dcab'); assert.equal(half.unclear, false);
  shown.length = 0; await steadyPlan(planJob(rows.slice(0, 1), ''), model(meant)); assert.equal(shown.length, 1, 'one task needs one question');
});

test('no clear answer is saved for the page, also when a rule only picks an agent; a rule about order settles it', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-ai-')), file = path.join(dir, 'todo.json'), reg = path.join(dir, 'projects.json'); let does = 'agent';
  const full = (no, title) => ({ no, title, status: 'todo', note: 'n'.repeat(90), acceptance: ['it works after a restart'], verify: 'node --test', files: ['a.js'], outOfScope: 'none', kind: 'bug', effort: 'low' });
  const model = http.createServer((q, s) => { if (!q.url.endsWith('/chat/completions')) { s.statusCode = 404; return s.end(); } let b = ''; q.on('data', (d) => b += d).on('end', () => {
    const body = JSON.parse(b), p = body.response_format.json_schema.schema.properties, text = body.messages.at(-1).content;
    const a = p.steps ? { steps: [...text.matchAll(/<task>\n(\w+):/g)].map((m) => ({ task: m[1], agent: 'todo-worker', why: 'most urgent' })) } : p.does ? { does, tasks: 'sound', then: '', agent: does === 'agent' ? 'todo-scout' : 'none' } : p.yes ? { why: 'w', yes: /Title: (Sound|Volume)/.test(text) && (does === 'agent' || /Title: Volume/.test(text)) } : p.need ? { why: 'w', need: 'none' } : p.note ? { note: 'n'.repeat(90), acceptance: ['it works after a restart'], verify: 'v', files: [], outOfScope: 'o', kind: 'bug', effort: 'low', question: '' } : { fits: 'no' };
    s.setHeader('content-type', 'application/json'); s.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(a) } }] })); }); });
  await new Promise((r) => model.listen(0, '127.0.0.1', r));
  const smia = path.join(dir, 'smia'), env = { ...process.env, TODO_REGISTRY: reg, TODO_SMIA: smia, XDG_CONFIG_HOME: path.join(dir, 'config'), TODO_AI_URL: `http://127.0.0.1:${model.address().port}` };
  const run = async () => {
    fs.writeFileSync(file, JSON.stringify({ docs: { 'meta/summary': { title: 'T' }, 'tasks/a': full(1, 'Sound'), 'tasks/b': full(2, 'Volume') } })); fs.writeFileSync(reg, JSON.stringify({ projects: [{ key: 'app', label: 'App', match: dir, file }] }));
    const node = (args) => new Promise((r) => { let err = ''; const c = spawn(process.execPath, args, { env }); c.stderr.on('data', (d) => err += d); c.on('close', (code) => r({ code, err })); });
    const set = await node(['--input-type=module', '-e', `const c = await import(${JSON.stringify(new URL('../server/context.mjs', import.meta.url).href)}); c.changeCoordinator({ action: 'rules', text: 'The rule.', seen: c.coordinatorFor().rules.stamp });`]); assert.equal(set.err, '');
    const done = await node([path.join(ROOT, 'bin/local-coordinator.mjs'), 'app', '--once']); assert.equal(done.err, ''); return JSON.parse(fs.readFileSync(file, 'utf8')).docs['meta/summary'].plans.all; };
  try {
    const agent = await run(); assert.equal(agent.unclear, true); assert.deepEqual(agent.steps.map((s) => [s.id, s.agent, s.why]), [['a', 'todo-scout', 'your rule: The rule.'], ['b', 'todo-scout', 'your rule: The rule.']]);
    does = 'first'; const order = await run(); assert.equal(order.steps[0].id, 'b'); assert.equal(order.unclear, undefined);
    does = 'other'; const none = await run(); assert.equal(none.unclear, true); assert.deepEqual(none.steps.map((s) => s.why), ['', '']);
  } finally { model.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

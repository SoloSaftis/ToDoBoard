// The rules for agents: half-filled tasks, thin evidence and vague questions are refused.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { load, write } from '../server/store.mjs';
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
  const env = { ...process.env, TODO_REGISTRY: registry, TODO_SYSTEM: 'Linux' };
  const run = (...args) => spawnSync(process.execPath, [path.join(ROOT, 'bin', 'todo.mjs'), 'app', ...args], { env, encoding: 'utf8' });
  const ok = (...args) => { const r = run(...args); assert.equal(r.status, 0, r.stderr); return r.stdout; };
  const no = (...args) => { const r = run(...args); assert.notEqual(r.status, 0, r.stdout); return r.stderr; };
  return { env, file, ok, no, row: (id) => load(file).docs[`tasks/${id}`] };
}

test('rules: a new task must be complete, and every gap is named at once', () => {
  const { ok, no, row } = sandbox();
  const thin = no('add', 'login', JSON.stringify({ title: 'Fix login' }));
  for (const field of ['title', 'note', 'acceptance', 'verify', 'files', 'outOfScope', 'priority', 'kind', 'effort']) assert.match(thin, new RegExp(`- ${field}:`));
  assert.equal(row('login'), undefined);
  assert.match(no('add', 'login', JSON.stringify({ ...full, verify: 'TBD' })), /- verify:/);
  assert.match(no('add', 'login', JSON.stringify({ ...full, acceptance: ['it works as it should', 'it works as it should'] })), /- acceptance:/);
  ok('add', 'login', JSON.stringify(full));
  // An update may not thin a task out again; the owner's own correction may.
  assert.match(no('update', 'login', '{"acceptance":[]}'), /- acceptance:/);
  ok('update', 'login', '{"outOfScope":"n/a"}', '--force');
  ok('systems', 'Linux,Windows');
  assert.match(no('add', 'other', JSON.stringify(full)), /- systems: which of Linux, Windows/);
  ok('add', 'other', JSON.stringify({ ...full, systems: ['Windows'] }));
});

test('rules: finishing needs a filled-in task, a work log and real evidence', () => {
  const { file, ok, no, row } = sandbox();
  ok('add', 'login', JSON.stringify(full));
  ok('claim', 'login', '--by', 'w');
  assert.match(no('finish', 'login', '--by', 'w', '--evidence', evidence), /log shows no work/);
  ok('log', 'login', 'kept the target in the session, added two tests', '--by', 'w');
  assert.match(no('finish', 'login', '--by', 'w', '--evidence', 'tests pass, all good'), /Evidence is too thin/);
  ok('finish', 'login', '--by', 'w', '--evidence', evidence);
  assert.equal(row('login').status, 'done');
  // The owner's short task can be started, and says what is missing; it is finished once filled in.
  write(file, 'set', 'tasks/mine', { no: 2, title: 'Faster start', status: 'todo', section: 'Inbox', source: 'owner', triaged: true });
  ok('claim', 'mine', '--by', 'w');
  assert.match(ok('get', 'mine'), /Not filled in yet .*: acceptance, verify, files/);
  ok('log', 'mine', 'measured the start: 3 s goes to the plugin scan', '--by', 'w');
  assert.match(no('finish', 'mine', '--by', 'w', '--evidence', evidence), /not filled in/);
  assert.match(no('done', 'mine', '--version', '1.0.0'), /not filled in/);
  assert.match(no('release', 'mine', '--by', 'w', '--note', 'later'), /where it stands/);
  assert.match(no('ask', 'mine', '--by', 'w', '--question', 'Cache it?', '--options', 'Yes|No'), /- recommended:/);
  ok('ask', 'mine', '--by', 'w', '--question', 'Cache it?', '--options', 'Yes|No', '--recommended', 'Yes', '--why', 'the scan is the same on every start');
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
    const bad = await call('tools/call', { name: 'todo_add', arguments: { row: 'login', data: { title: 'Fix login' } } });
    assert.equal(bad.isError, true); assert.match(bad.content[0].text, /half-filled/);
    const good = await call('tools/call', { name: 'todo_add', arguments: { row: 'login', data: full } });
    assert.ok(!good.isError, good.content[0].text);
  } finally { child.kill(); }
});

test('page: agents are listed under the system they work on, and the overview keeps system tasks off its list', async () => {
  const { get, send, summary } = await board(() => Promise.resolve());
  summary({ systems: ['Linux', 'Windows'] });
  const claim = (by) => ({ by, at: 95000, until: 9e12 });
  send([
    { id: 'dlna', no: 1, title: 'DLNA', status: 'in_progress', section: 'Next', systems: { Linux: { status: 'done', doneBy: 'lin', doneAt: 90000 }, Windows: { status: 'in_progress', claim: claim('win') } },
      log: [{ by: 'lin', at: 89000, text: 'checked on the TV', system: 'Linux' }, { by: 'win', at: 95000, text: 'claimed', system: 'Windows' }] },
    { id: 'docs', no: 2, title: 'Docs', status: 'in_progress', section: 'Next', claim: claim('writer') },
  ]);
  const shape = () => get('agent-list').children[0].children.map((n) => (n.className === 'agent-system' ? `# ${n.textContent}` : n.children[0].textContent));
  assert.deepEqual(shape(), ['# Linux', 'lin', '# Windows', 'win', '# All systems', 'writer']);
  assert.equal(get('agent-count').children.map((n) => n.textContent).join(', '), '2 active, 1 idle, 0 stopped');
  const ids = () => get('list').all.filter((n) => n.dataset.id).map((n) => n.dataset.id);
  assert.deepEqual(ids(), ['docs']);
  // An agent's task opens on the tab of its system.
  get('agent-list').all.find((n) => n.tag === 'button' && /DLNA/.test(n.textContent) && n.dataset.jump.includes('Windows')).events.click();
  assert.equal(get('systems').children[2]['aria-pressed'], 'true');
  assert.ok(ids().includes('dlna'));
  assert.deepEqual(shape(), ['# Windows', 'win', '# All systems', 'writer']);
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

test('rules: todo_done, assignment lines and claim notes are no way round a work log', async () => {
  const { env } = sandbox();
  await mcp(env, async (tool) => {
    await tool('todo_add', { row: 'one', data: full });
    assert.match((await tool('todo_done', { rows: ['one'], version: '1.0.0' })).text, /log shows no work/);
    const got = await tool('todo_wait', { by: 'auto', seconds: 0 });
    assert.match(got.text, /Already claimed/);
    assert.match((await tool('todo_finish', { row: 'one', evidence })).text, /log shows no work/);
    await tool('todo_claim', { row: 'one', release: true, note: 'nothing done yet, next: read the login code' });
    await tool('todo_claim', { row: 'one', note: 'I will start on this task right now' });
    assert.match((await tool('todo_finish', { row: 'one', evidence })).text, /log shows no work/);
    await tool('todo_update', { row: 'one', log });
    assert.match((await tool('todo_done', { rows: ['one'], evidence: 'it all works fine' })).text, /too thin/);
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
    assert.match((await tool('todo_finish', { row: 'both', system: 'Windows', evidence })).text, /log shows no work/);
    assert.equal(row('both').systems.Linux.status, 'done');
    // A task all systems share is allowed when it says so.
    assert.equal((await tool('todo_add', { row: 'shared', data: { ...full, systems: [] } })).bad, false);
    assert.equal(row('shared').systems, undefined);
  });
});

test('rules: a task slipped in as the owner\'s has to be filled in before an agent takes it over', async () => {
  const { env } = sandbox();
  await mcp(env, async (tool) => {
    assert.equal((await tool('todo_add', { row: 'thin', data: { title: full.title, note: full.note, priority: 'normal', kind: 'task', owner: 'owner' } })).bad, false);
    assert.match((await tool('todo_update', { row: 'thin', data: { owner: 'claude' } })).text, /half-filled/);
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
  assert.match(text, /claim 001 --by t001 --system "Windows"/);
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

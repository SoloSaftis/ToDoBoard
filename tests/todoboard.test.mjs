// Tests for the store, the command-line tool and the page server. Each test uses its own
// temporary registry and list file. Run: node --test tests/
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { freePort } from '../test-support/port.mjs';
import { load, merge, nextNumber, write } from '../server/store.mjs';
import { moreTools } from '../mcp/more-tools.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin', 'todo.mjs');
const SERVER = path.join(ROOT, 'server', 'server.mjs');

function sandbox(port = 0) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'todoboard-'));
  const file = path.join(dir, 'project', 'todo.json').split(path.sep).join('/');
  const registry = path.join(dir, 'projects.json');
  fs.writeFileSync(registry, JSON.stringify({ port, rules: 'off', projects: [
    { key: 'alpha', label: 'Alpha To-Do', match: 'alpha', file },
    { key: 'beta', label: 'Beta To-Do', match: 'beta', url: 'https://example.test/beta' },
  ] }));
  const env = { ...process.env, TODO_REGISTRY: registry, TODO_SMIA: path.join(dir, 'smia') }; // never this computer's own Smia settings
  const cli = (...args) => execFileSync(process.execPath, [CLI, ...args], { env, encoding: 'utf8' }).trim();
  const fail = (...args) => spawnSync(process.execPath, [CLI, ...args], { env, encoding: 'utf8' });
  return { dir, file, registry, env, cli, fail };
}

test('CLI search combines literal words and agent history without changing the board', () => {
  const { file, cli, fail } = sandbox();
  write(file, 'set', 'tasks/radio', { no: 7, title: 'Wi-Fi 7', section: 'Now', status: 'todo',
    comments: [{ text: 'Rød [antenna]' }], log: [{ by: 'Fjord1', text: 'Calibration' }],
    claim: { session: 'secret-token' }, subtasks: [{ title: 'Verify' }] });
  const before = fs.readFileSync(file);
  assert.match(cli('alpha', 'search', 'FJORD1', 'rød 007 [antenna] verify', '--section', 'Now'), /^007 todo/);
  for (const q of ['secret-token', '.*', 'radio missing']) {
    assert.equal(cli('alpha', 'search', q), 'No matching tasks.');
  }
  assert.equal(cli('alpha', 'search', 'radio', '--section', 'Later'), 'No matching tasks.');
  for (const q of ['  ', 'a'.repeat(257)]) assert.notEqual(fail('alpha', 'search', q).status, 0);
  assert.deepEqual(fs.readFileSync(file), before);
});

test('CLI selects only the requested effort and rejects impossible dates', () => {
  const { cli, fail } = sandbox();
  cli('alpha','add','small', JSON.stringify({title:'Fix typo'}));
  cli('alpha','add','large', JSON.stringify({title:'Boot recovery', deadline:'2030-04-30'}));
  assert.match(cli('alpha','next','--by','worker','--effort','high','--claim'), /^002 in_progress/);
  assert.equal(cli('alpha','next','--by','worker','--effort','medium'), 'Nothing is ready.');
  assert.notEqual(fail('alpha','update','small','{"deadline":"2030-04-31"}').status, 0);
});

test('merge: nested objects merge, arrays and scalars replace', () => {
  const doc = { a: { x: 1, y: 2 }, list: [1, 2], n: 1 };
  merge(doc, { a: { y: 3 }, list: [9], n: 2 });
  assert.deepEqual(doc, { a: { x: 1, y: 3 }, list: [9], n: 2 });
});

test('write: set, update, delete; update needs the document; bad paths are refused', () => {
  const { file } = sandbox();
  write(file, 'set', 'tasks/one', { title: 'One', no: 4 });
  write(file, 'update', 'tasks/one', { status: 'done' });
  assert.deepEqual(load(file).docs['tasks/one'], { title: 'One', no: 4, status: 'done' });
  assert.equal(nextNumber(load(file)), 5);
  assert.throws(() => write(file, 'update', 'tasks/missing', { a: 1 }));
  assert.throws(() => write(file, 'set', '../escape', { a: 1 }));
  assert.throws(() => write(file, 'set', 'other/thing', { a: 1 }));
  assert.throws(() => write(file, 'set', 'tasks/one', [1]));
  write(file, 'delete', 'tasks/one');
  assert.equal(load(file).docs['tasks/one'], undefined);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['todo.json']);
});

test('tool: add numbers rows and stamps times; update merges; inbox reports the owner', () => {
  const { cli, file } = sandbox();
  assert.match(cli('alpha', 'add', 'first', JSON.stringify({ title: 'First', section: 'Now', status: 'todo' })), /^001 first added$/);
  assert.match(cli('alpha', 'add', 'second', JSON.stringify({ title: 'Second', section: 'Inbox', status: 'todo', source: 'owner', triaged: false })), /^002/);
  cli('alpha', 'update', 'first', JSON.stringify({ decision: { question: 'A or B?', options: ['A', 'B'], answer: 'B' }, doNext: true }));
  const first = load(file).docs['tasks/first'];
  assert.ok(first.createdAt && first.updatedAt >= first.createdAt);
  const inbox = cli('alpha', 'inbox');
  assert.match(inbox, /NEW {6}002 second: Second/);
  assert.match(inbox, /ANSWER {3}001 first: "B"/);
  assert.match(inbox, /DO NEXT {2}001 first/);
  assert.match(cli('alpha', 'list', '--section', 'Now'), /^001 todo/);
});

test('inbox: owner actions, typed answers with their asker, kinds and labelled numbers', () => {
  const { cli } = sandbox();
  cli('alpha', 'add', 'drop', JSON.stringify({ title: 'Drop me', section: 'Now', status: 'dropped', ownerAction: { what: 'dropped', at: '2026-11-22T12:00:00Z', seen: false } }));
  cli('alpha', 'add', 'ask', JSON.stringify({ title: 'Ask me', section: 'Now', status: 'waiting', decision: { question: 'Start now?', options: [], from: 't163-fix', answer: 'Yes, but after 041 merges' } }));
  cli('alpha', 'add', 'q', JSON.stringify({ title: 'Why?', section: 'Inbox', status: 'todo', source: 'owner', triaged: false, kind: 'question', owner: 'owner' }));
  cli('alpha', 'add', 'b', JSON.stringify({ title: 'Lettered', no: 2, label: '002b', section: 'Now', status: 'done', doNext: true }), '--force');
  const inbox = cli('alpha', 'inbox');
  assert.match(inbox, /DROPPED  001 drop: Drop me \(now dropped\)/);
  assert.match(inbox, /ANSWER {3}002 ask: "Yes, but after 041 merges" to "Start now\?" \(asked by t163-fix\)/);
  assert.match(inbox, /NEW {6}003 q: Why\? \(normal; question, owner does it\)/);
  assert.doesNotMatch(inbox, /DO NEXT .*Lettered/); // a closed row is never "do next"
  assert.match(cli('alpha', 'list', '--all'), /^002b done/m);
  assert.doesNotMatch(cli('alpha', 'list'), /^002b/m); // finished rows are left out by default
  cli('alpha', 'update', 'drop', JSON.stringify({ ownerAction: { seen: true } }));
  assert.doesNotMatch(cli('alpha', 'inbox'), /DROPPED/);
});

test('page: search, questions panel, own-words answers, owner actions and moving between sections', () => {
  const page = fs.readFileSync(path.join(ROOT, 'server', 'page.html'), 'utf8');
  for (const marker of ['id="search"', 'id="asks"', 'Changed since your last visit', 'function answerForm', 'Not needed', 'Bring it back',
    'Open again', 'Looks good', 'Send back', '"sec-"', 'ArrowUp', 'no news for', 'id="add-kind"', 'id="add-owner"']) {
    assert.ok(page.includes(marker), `page is missing ${marker}`);
  }
  // Offline: no external scripts, styles or fonts.
  assert.doesNotMatch(page, /<script[^>]+src=|<link[^>]+href="https?:/);
  // The page script must at least parse.
  const script = page.slice(page.indexOf('<script>') + 8, page.lastIndexOf('</script>'));
  assert.doesNotThrow(() => new Function(script));
});

test('tool: the agent commands; done only through finish with evidence; flags in any order', () => {
  const { cli, fail } = sandbox();
  cli('alpha', 'add', 'a', JSON.stringify({ title: 'A', acceptance: ['it works'], verify: 'node --test' }));
  assert.match(cli('alpha', 'next', '--by', 's1', '--claim'), /^001 in_progress .*claimed: s1[\s\S]*Done when:\r?\n {2}- it works\r?\nVerify: node --test/);
  assert.equal(fail('alpha', 'claim', '001', '--by', 's2').status, 1);
  assert.equal(cli('alpha', 'log', '001', '--by', 's1', 'half way there'), '001 logged');
  assert.equal(cli('alpha', 'log', '--by', 's1', '001', 'flags first works too'), '001 logged');
  assert.equal(fail('alpha', 'update', '001', '{"status":"done"}').status, 1);
  assert.equal(fail('alpha', 'finish', '001', '--by', 's1', '--evidence', 'ok').status, 1);
  assert.match(cli('alpha', 'ask', '001', '--by', 's1', '--question', 'Now?', '--options', 'yes|no', '--recommended', 'yes'), /question is on the owner's page/);
  cli('alpha', 'update', '001', '{"decision":{"answer":"yes"}}');
  assert.equal(cli('alpha', 'finish', '001', '--by', 's1', '--evidence', 'node --test: 9 pass, 0 fail'), '001 done. It waits for somebody else to run the check.');
  assert.match(cli('alpha', 'get', '001'), /Evidence: node --test: 9 pass, 0 fail/);
  assert.equal(JSON.parse(cli('alpha', 'get', '001', '--json')).log.length, 5);
  cli('alpha', 'add', 'b', JSON.stringify({ title: 'B' }));
  assert.equal(cli('alpha', 'update', 'b', '{"status":"done"}', '--force'), 'b updated');
});

test('tool: projects lists by folder; register adds a project with its own file', () => {
  const { cli, fail, dir, registry } = sandbox(47999);
  assert.deepEqual(JSON.parse(cli('projects', '--json', '--cwd', 'C:/Projects/alpha/src')).map((p) => p.key), ['alpha']);
  assert.equal(JSON.parse(cli('projects', '--json', '--cwd', 'C:/elsewhere')).length, 2);
  const own = path.join(dir, 'gamma-project', 'todo.json');
  assert.match(cli('register', 'gamma', '--label', 'Gamma To-Do', '--match', 'gamma', '--file', own), /gamma registered: http:\/\/127\.0\.0\.1:47999\/gamma/);
  assert.ok(fs.existsSync(own));
  assert.equal(JSON.parse(fs.readFileSync(registry, 'utf8')).projects.length, 3);
  assert.equal(fail('register', 'Bad Key', '--label', 'x', '--match', 'x', '--file', own).status, 1);
  assert.equal(fail('register', 'delta', '--label', 'x', '--match', 'x', '--file', 'relative/todo.json').status, 1);
  assert.equal(fail('beta', 'list').status, 1); // an online-only list has no local file
});

test('server: serves the page and state, accepts its own writes, refuses foreign ones', async () => {
  const port = await freePort();
  const { env, file } = sandbox(port);
  write(file, 'set', 'tasks/one', { title: 'One', no: 1, section: 'Now', status: 'todo' });
  const child = spawn(process.execPath, [SERVER], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  try {
    await new Promise((resolve, reject) => { child.stdout.once('data', resolve); child.once('exit', () => reject(new Error('server exited'))); });
    const base = `http://127.0.0.1:${port}`;
    const page = await fetch(`${base}/alpha`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /Alpha To-Do/);
    assert.equal(page.headers.get('cache-control'), 'no-store');

    const state = await (await fetch(`${base}/api/alpha/state`)).json();
    assert.equal(state.docs['tasks/one'].title, 'One');
    assert.equal((await fetch(`${base}/api/alpha/state?since=${encodeURIComponent(state.version)}`)).status, 204);

    const post = (headers, body) => fetch(`${base}/api/alpha/write`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const good = { 'x-todo': '1', origin: base };
    assert.equal((await post(good, { op: 'update', path: 'tasks/one', data: { status: 'done' } })).status, 200);
    assert.equal(load(file).docs['tasks/one'].status, 'done');
    // Another website, a missing marker, a bad path and an unknown list are all refused.
    assert.equal((await post({ 'x-todo': '1', origin: 'https://evil.example' }, { op: 'delete', path: 'tasks/one' })).status, 403);
    assert.equal((await post({ origin: base }, { op: 'delete', path: 'tasks/one' })).status, 403);
    assert.equal((await post(good, { op: 'set', path: '../x', data: {} })).status, 400);
    assert.equal((await fetch(`${base}/api/beta/state`)).status, 400);
    assert.equal(load(file).docs['tasks/one'].status, 'done');

    // A second copy on the same port exits by itself.
    const second = spawnSync(process.execPath, [SERVER], { env, encoding: 'utf8' });
    assert.equal(second.status, 0);
    assert.match(second.stdout, /already running/);
  } finally {
    child.kill();
  }
});

test('MCP server: lists its tools, works on its own project and refuses another', async () => {
  const { env, dir, cli } = sandbox(47998);
  cli('alpha', 'add', 'first', JSON.stringify({ title: 'First', section: 'Now', sectionOrder: 1, order: 1, status: 'todo' }));
  const own = path.join(dir, 'gamma-project', 'todo.json');
  cli('register', 'gamma', '--label', 'Gamma To-Do', '--match', 'gamma', '--file', own);
  const child = spawn(process.execPath, [path.join(ROOT, 'mcp', 'server.mjs')], { env: { ...env, TODO_CWD: 'C:/Projects/alpha/src' }, stdio: ['pipe', 'pipe', 'inherit'] });
  try {
    const lines = [];
    let buffer = '';
    const waiters = [];
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      let at;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const message = JSON.parse(buffer.slice(0, at)); buffer = buffer.slice(at + 1);
        const waiter = waiters.shift(); if (waiter) waiter(message); else lines.push(message);
      }
    });
    let id = 0;
    const call = (method, params) => new Promise((resolve) => {
      id += 1; waiters.push(resolve);
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    });
    const tool = async (name, args) => (await call('tools/call', { name, arguments: args })).result;

    const init = await call('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    assert.equal(init.result.serverInfo.name, 'todoboard');
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    const names = (await call('tools/list', {})).result.tools.map((t) => t.name);
    const board = ['todo_say', 'todo_inbox', 'todo_wait', 'todo_next', 'todo_list', 'todo_search', 'todo_get', 'todo_claim', 'todo_finish', 'todo_review', 'todo_ask', 'todo_add', 'todo_update', 'todo_chart', 'todo_ack', 'todo_done', 'todo_coordinate', 'todo_guide', 'todo_wiki', 'todo_context', 'todo_tools', 'todo_projects'];
    assert.deepEqual(names, [...board, ...moreTools({}).map((t) => t.name)]); // a window around the board may add its own
    assert.ok(!names.some((name) => /delete/.test(name)));

    assert.match((await tool('todo_list', {})).content[0].text, /^001 todo/m);
    assert.match((await tool('todo_add', { row: 'second', data: { title: 'Second', section: 'Now', sectionOrder: 1, order: 2, status: 'todo' } })).content[0].text, /^002 second added to Now$/);
    assert.equal((await tool('todo_update', { row: 'second', data: { status: 'done' } })).isError, true); // done goes through todo_finish
    assert.match((await tool('todo_finish', { row: '002', evidence: 'checked by the test suite: all green' })).content[0].text, /^002 done./);
    assert.equal(JSON.parse((await tool('todo_get', { row: 'second', format: 'json' })).content[0].text).status, 'done');
    assert.match((await tool('todo_inbox', {})).content[0].text, /^Nothing new from the owner\.\r?\nBoard: /);

    assert.equal((await tool('todo_next', { effort: 'high', claim: true })).content[0].text.startsWith('Nothing is ready'), true);
    assert.match((await tool('todo_next', { effort: 'medium' })).content[0].text, /Agent effort: medium/);
    const search = args => tool('todo_search', args);
    assert.equal((await search({ query: 'second' })).content[0].text, 'No matching tasks.');
    assert.match((await search({ query: 'SECOND green', all: true })).content[0].text, /^002 done/);
    for (const args of [{}, { query: ' ' }, { query: 'second', all: 'false' }, { query: 'second', project: 'gamma' }]) {
      assert.equal((await search(args)).isError, true);
    }
    const foreign = await tool('todo_update', { project: 'gamma', row: 'meta/summary', data: { now: 'hijacked' } });
    assert.equal(foreign.isError, true);
    assert.match(foreign.content[0].text, /may not touch "gamma"/);
    assert.equal(JSON.parse(fs.readFileSync(own, 'utf8')).docs['meta/summary'].now, 'New list.');
    assert.equal((await call('no/such', {})).error.code, -32601);
  } finally {
    child.kill();
  }
});

// From main: inbox --json, ack and done.
test('inbox --json: one object per item, with what ack marks for it', () => {
  const { cli } = sandbox();
  cli('alpha', 'add', 'mine', JSON.stringify({ title: 'Mine', section: 'Inbox', status: 'todo', source: 'owner', triaged: false, priority: 'soon', priorityBy: 'owner',
    comments: [{ text: 'Please hurry', by: 'owner', at: '2026-11-29T10:00:00Z' }, { text: 'On it', by: 'claude', at: '2026-11-29T10:05:00Z' }] }));
  cli('alpha', 'add', 'asked', JSON.stringify({ title: 'Asked', section: 'Now', status: 'waiting', decision: { question: 'A or B?', answer: 'A', from: 't002-x' }, movedAt: '2026-11-29T11:00:00Z', order: 3 }));
  const items = JSON.parse(cli('alpha', 'inbox', '--json'));
  assert.deepEqual(items.map((i) => [i.kind, i.no, i.id, i.ack]), [
    ['new', '001', 'mine', 'new'], ['note', '001', 'mine', 'note'], ['priority', '001', 'mine', null],
    ['answer', '002', 'asked', 'answer'], ['moved', '002', 'asked', 'moved'],
  ]);
  assert.equal(items[1].text, 'Please hurry');
  // The text form is the same lines, unchanged.
  assert.deepEqual(cli('alpha', 'inbox').split('\n'), items.map((i) => i.line));
  assert.deepEqual(JSON.parse(sandbox().cli('alpha', 'inbox', '--json')), []);
});

test('ack: marks a row handled in one write, only the kinds asked for, and nothing on other rows', () => {
  const { cli, fail, file } = sandbox();
  cli('alpha', 'add', 'mine', JSON.stringify({ title: 'Mine', section: 'Inbox', status: 'todo', source: 'owner', triaged: false,
    comments: [{ text: 'Old', by: 'owner', read: true }, { text: 'New', by: 'owner' }, { text: 'Reply', by: 'claude' }],
    decision: { question: 'Q?', answer: 'Yes' }, ownerAction: { what: 'reopened', seen: false }, movedAt: '2026-11-29T11:00:00Z' }));
  cli('alpha', 'add', 'other', JSON.stringify({ title: 'Other', section: 'Inbox', status: 'todo', source: 'owner', triaged: false }));
  const before = load(file).docs['tasks/mine'].updatedAt;
  assert.equal(cli('alpha', 'ack', 'mine', '--only', 'note,moved'), 'mine: marked note, moved handled');
  let row = load(file).docs['tasks/mine'];
  assert.deepEqual(row.comments.map((c) => c.read), [true, true, undefined]); // the session's own comment is untouched
  assert.equal(row.moveSeen, true);
  assert.equal(row.triaged, false);
  assert.ok(row.updatedAt >= before);
  // The flag may come first, too.
  assert.equal(cli('alpha', 'ack', '--only', 'new', 'mine'), 'mine: marked new handled');
  assert.equal(cli('alpha', 'ack', 'mine'), 'mine: marked answer, action handled');
  row = load(file).docs['tasks/mine'];
  assert.equal(row.triaged, true);
  assert.equal(row.decision.handled, true);
  assert.equal(row.decision.answer, 'Yes');
  assert.equal(row.ownerAction.seen, true);
  assert.equal(row.ownerAction.what, 'reopened');
  assert.equal(cli('alpha', 'ack', 'mine'), 'mine: nothing to mark');
  assert.match(cli('alpha', 'inbox'), /NEW {6}002 other/); // the other row still waits
  assert.doesNotMatch(cli('alpha', 'inbox'), /mine/);
  assert.equal(fail('alpha', 'ack', 'missing').status, 1);
  assert.match(fail('alpha', 'ack', 'other', '--only', 'everything').stderr, /Unknown inbox kind everything/);
  assert.equal(load(file).docs['tasks/other'].triaged, false);
});

test('done: finishes several rows at once at the end of Done; a typo changes nothing', () => {
  const { cli, fail, file } = sandbox();
  cli('alpha', 'add', 'old', JSON.stringify({ title: 'Old', section: 'Done', sectionOrder: 9, order: 4, status: 'done', doneAt: '2026-11-01T00:00:00Z' }), '--force');
  cli('alpha', 'add', 'a', JSON.stringify({ title: 'A', section: 'Now', sectionOrder: 1, order: 1, status: 'in_progress', priority: 'urgent', pr: 48 }));
  cli('alpha', 'add', 'b', JSON.stringify({ title: 'B', section: 'Next', sectionOrder: 2, order: 7, status: 'in_progress' }));
  const untouched = fs.readFileSync(file, 'utf8');
  const bad = fail('alpha', 'done', 'a', 'nope', '--by', 'rel', '--version', '1.4.0');
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /No row nope; nothing was changed/);
  assert.equal(fs.readFileSync(file, 'utf8'), untouched);
  assert.equal(fail('alpha', 'done').status, 1);

  assert.equal(cli('alpha', 'done', 'a', 'b', '--by', 'rel', '--version', '1.4.0', '--note', 'Released in 1.4.0.'), '2 rows done: 002, 003. It waits for somebody else to run the check.');
  const docs = load(file).docs;
  for (const [id, order] of [['a', 5], ['b', 6]]) {
    const row = docs[`tasks/${id}`];
    assert.equal(row.status, 'done');
    assert.equal(row.section, 'Done');
    assert.equal(row.sectionOrder, 9);
    assert.equal(row.order, order);
    assert.equal(row.version, '1.4.0');
    assert.equal(row.note, 'Released in 1.4.0.');
    assert.ok(row.doneAt && row.doneAt === row.updatedAt);
  }
  assert.equal(docs['tasks/a'].priority, 'urgent'); // the owner's fields stay
  assert.equal(docs['tasks/a'].pr, 48);
  // Again: rows already done keep their place and date; only the given fields change.
  cli('alpha', 'done', 'old', 'a', '--by', 'rel', '--note', 'Shipped.');
  const again = load(file).docs;
  assert.equal(again['tasks/old'].order, 4);
  assert.equal(again['tasks/old'].doneAt, '2026-11-01T00:00:00Z');
  assert.equal(again['tasks/a'].order, 5);
  assert.equal(again['tasks/a'].doneAt, docs['tasks/a'].doneAt);
  assert.equal(again['tasks/a'].note, 'Shipped.');
});

test('done: without a Done section it opens one after the last section', () => {
  const { cli, file } = sandbox();
  cli('alpha', 'add', 'x', JSON.stringify({ title: 'X', section: 'Later', sectionOrder: 5, order: 2, status: 'todo' }));
  cli('alpha', 'done', 'x', '--force');
  const row = load(file).docs['tasks/x'];
  assert.deepEqual([row.section, row.sectionOrder, row.order, row.status], ['Done', 6, 1, 'done']);
  assert.equal(row.version, undefined);
});

test('MCP server: todo_ack and todo_done work on its own list', async () => {
  const { env, cli, file } = sandbox(21997);
  cli('alpha', 'add', 'mine', JSON.stringify({ title: 'Mine', section: 'Inbox', sectionOrder: 0, order: 1, status: 'todo', source: 'owner', triaged: false }));
  const child = spawn(process.execPath, [path.join(ROOT, 'mcp', 'server.mjs')], { env: { ...env, TODO_CWD: 'C:/Projects/alpha' }, stdio: ['pipe', 'pipe', 'inherit'] });
  try {
    let buffer = '';
    const waiters = [];
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      let at;
      while ((at = buffer.indexOf('\n')) >= 0) { const message = JSON.parse(buffer.slice(0, at)); buffer = buffer.slice(at + 1); waiters.shift()?.(message); }
    });
    let id = 0;
    const tool = (name, args) => new Promise((resolve) => {
      id += 1; waiters.push((m) => resolve(m.result));
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } })}\n`);
    });
    assert.equal((await tool('todo_ack', { row: 'mine' })).isError, true); // a session marks only what it was shown
    await tool('todo_inbox', {});
    assert.equal((await tool('todo_ack', { row: 'mine' })).content[0].text, 'mine: marked new handled');
    assert.equal(load(file).docs['tasks/mine'].triaged, true);
    assert.equal((await tool('todo_done', { rows: ['mine'], version: '2.0.0' })).content[0].text, '1 row done: 001. It waits for somebody else to run the check.');
    assert.equal(load(file).docs['tasks/mine'].section, 'Done');
    const refused = await tool('todo_done', { rows: ['ghost'], version: '2.0.1' });
    assert.equal((await tool('todo_done', { rows: ['mine'] })).isError, true); // a release needs its version or evidence
    assert.equal(refused.isError, true);
    assert.match(refused.content[0].text, /No row ghost/);
  } finally {
    child.kill();
  }
});

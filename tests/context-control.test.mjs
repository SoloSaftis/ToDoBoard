// The owner controls how much each AI gets, per project and for the coordinator: budgets, switches, sizes,
// resets with undo, a project wiki, and nothing of it that an AI can change.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-ctl-')), root = path.join(dir, 'proj'), list = path.join(root, '.todo/todo.json'), smia = path.join(dir, 'smia');
const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
put(list, JSON.stringify({ docs: { 'meta/summary': { title: 'P' }, 'tasks/a': { title: 'Draw the zebra stripes', status: 'todo', no: 1 } } }));
Object.assign(process.env, { TODO_REGISTRY: path.join(dir, 'projects.json'), TODO_SMIA: smia, TODO_CHATS: path.join(dir, 'chats'), CLAUDE_CONFIG_DIR: path.join(dir, 'claude'), CODEX_HOME: path.join(dir, 'codex') });
put(process.env.TODO_REGISTRY, JSON.stringify({ projects: [{ key: 'p', label: 'P', match: 'zz', file: list }] }));
const ctx = await import('../server/context.mjs'), cs = await import('../server/context-settings.mjs'), book = await import('../server/handbook.mjs'), { listHash, gave, given } = await import('../server/handed.mjs');
const { realSizes, tokensIn, modelUrl } = await import('../server/tokens.mjs'), { createSession } = await import('../mcp/server.mjs');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const note = (scope, title, text, more = {}) => ctx.changeContext('p', { scope, title, text, ...more });
const fill = (w, n) => `${w} `.repeat(Math.ceil(n / (w.length + 1)));
const filesIn = (d) => { try { return fs.readdirSync(d); } catch { return []; } };

test('each project has its own budgets and switches, kept in Smia\'s folder, with today\'s defaults and sane bounds', () => {
  const s = ctx.settingsOf('p'); assert.deepEqual(s, { agent: 12000, chatLocal: 9000, chatApi: 200000, coordinator: 2500, personal: true, engine: true, wiki: true });
  ctx.changeContext('p', { scope: 'settings', settings: { agent: 3000, personal: false } });
  assert.ok(fs.existsSync(path.join(smia, 'context-settings', `${listHash(list)}.json`))); assert.ok(!fs.readdirSync(path.join(root, '.todo')).some((n) => /settings/.test(n)), 'nothing in the project');
  for (const bad of [{ agent: 1999 }, { agent: 100001 }, { agent: '5000' }, { personal: 'no' }, { coordinator: 100 }, { chatLocal: 1e9 }, { nonsense: 1 }, { constructor: 1 }, { toString: 1 }]) assert.throws(() => ctx.changeContext('p', { scope: 'settings', settings: bad }), undefined, JSON.stringify(bad));
  assert.equal(ctx.changeContext('p', { scope: 'settings', settings: { agent: null } }).settings.agent, 12000, 'null puts it back');
  cs.changeCoordinatorSettings({ notes: 4000 }); assert.equal(ctx.settingsOf('p').coordinator, 4000, 'the coordinator\'s own default follows'); cs.changeCoordinatorSettings({ notes: 2500 });
  ctx.changeContext('p', { scope: 'settings', settings: { personal: null } });
});

test('every consumer uses the project\'s choices: budgets and personal notes', () => {
  note('personal', 'Tea', fill('earl grey', 3000)); note('project', 'Stripes', fill('zebra', 3000)); note('project', 'Colours', fill('ochre', 3000));
  assert.match(ctx.contextParts('p').text, /earl grey/);
  ctx.changeContext('p', { scope: 'settings', settings: { agent: 4000, engine: false, personal: false } });
  const a = ctx.contextParts('p', 'zebra'); assert.ok(a.text.length <= 4300, String(a.text.length)); assert.doesNotMatch(a.text, /earl grey/); assert.deepEqual(a.notes, ['Stripes']);
  assert.doesNotMatch(ctx.withContext('p', 'CARD'), /earl grey/); assert.doesNotMatch(ctx.forCoordinator('p').text, /earl grey/);
  ctx.changeContext('p', { scope: 'settings', settings: { coordinator: 500, personal: true } });
  assert.ok(ctx.forCoordinator('p', 'zebra').text.length <= 500); assert.ok(ctx.coordinatorPrompt('p').length < 500 + ctx.coordinatorRules('p').length + 200);
  ctx.changeContext('p', { scope: 'settings', settings: { agent: null, engine: null, personal: null, coordinator: null } });
});

test('the page lists every piece an AI gets, with characters and tokens, the program\'s own files too', async () => {
  put(path.join(root, 'CLAUDE.md'), 'x'.repeat(400)); put(path.join(root, 'AGENTS.md'), 'y'.repeat(80));
  const mem = path.join(dir, 'claude/projects', root.replace(/[^A-Za-z0-9]/g, '-'), 'memory/MEMORY.md'); put(mem, 'line\n'.repeat(300)); // Claude reads 200 lines of it
  const { sizes, settings } = ctx.contextFor('p'), one = (l, id) => l.pieces.find((p) => p.id === id);
  assert.deepEqual(sizes.agents.pieces.map((p) => p.id), ['personal', 'project', 'engine', 'claude', 'agents', 'memory']); assert.deepEqual(sizes.coordinator.pieces.map((p) => p.id), ['rules', 'notes', 'board', 'wiki']);
  assert.equal(one(sizes.agents, 'claude').chars, 400); assert.equal(one(sizes.agents, 'claude').tokens, 100); assert.equal(one(sizes.agents, 'claude').how, 'estimate'); assert.equal(one(sizes.agents, 'memory').chars, 1000);
  assert.equal(sizes.agents.budget, settings.agent); assert.ok(sizes.agents.used <= sizes.agents.budget); assert.ok(one(sizes.coordinator, 'board').chars > 0);
  assert.equal(sizes.coordinator.pieces[0].tokens, Math.ceil(sizes.coordinator.pieces[0].chars / 2.5));
  // The coordinator's own model counts, when it answers; else the guess stays.
  const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => { b += d; }).on('end', () => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify({ tokens: Array(JSON.parse(b).content.length % 7 + 1).fill(1) })); }); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${server.address().port}`;
  try {
    const all = ctx.contextSizes('p'), real = await realSizes(all.coordinator, all.coordinator.texts, url); assert.ok(real.pieces.every((p) => p.how === 'real')); assert.equal(real.how, 'real');
    assert.equal(await tokensIn('http://example.com:80', 'x'), null, 'never another computer');
  } finally { server.close(); }
  const left = ctx.contextSizes('p').coordinator; assert.equal((await realSizes(left, left.texts, 'http://127.0.0.1:9')).pieces[0].how, 'estimate');
  assert.equal(modelUrl({ settings: () => ({ source: 'off' }) }), null); assert.equal(modelUrl({ settings: () => ({ source: 'address', url: 'http://127.0.0.1:5000' }) }), 'http://127.0.0.1:5000');
});

test('reset keeps a restore point, then turns project notes and personal notes off and forgets the given log; undo brings it back', () => {
  process.env.TODO_SMIA = smia; gave(list, { to: 'Claude', about: 'x', text: 'given words' }); assert.equal(given(list).length, 1);
  const rules = ctx.contextFor('p').rules.find((r) => r.scope === 'project'); ctx.changeContext('p', { scope: 'rules', place: 'project', text: 'Stripes first.', seen: rules.stamp });
  ctx.changeContext('p', { scope: 'settings', settings: { agent: 5000 } });
  const before = ctx.contextFor('p'), on = (d) => d.places.find((x) => x.scope === 'project').entries.filter((e) => e.on).map((e) => e.title).sort();
  const { point } = ctx.changeContext('p', { scope: 'reset' }); const after = ctx.contextFor('p');
  assert.deepEqual(on(after), []); assert.deepEqual(after.given, []); assert.equal(after.settings.agent, 12000); assert.equal(after.settings.personal, false);
  assert.ok(fs.existsSync(path.join(ctx.personalFolder(), 'tea.md')), 'personal notes are not deleted'); assert.doesNotMatch(ctx.contextParts('p').text, /earl grey|zebra/);
  assert.deepEqual(after.restore.map((r) => r.id), [point]); assert.match(after.rules.find((r) => r.scope === 'project').text, /Stripes first/);
  ctx.changeContext('p', { scope: 'restore', id: point }); const back = ctx.contextFor('p');
  assert.deepEqual(on(back), on(before)); assert.equal(back.settings.agent, 5000); assert.equal(back.settings.personal, true); assert.equal(back.given.length, 1);
  assert.equal(fs.readdirSync(path.join(root, '.todo/context/off')).length, 0, 'the moved copies are gone again');
  for (const bad of ['../x', 'nope', '0000000000000-00000000.json']) assert.throws(() => ctx.changeContext('p', { scope: 'restore', id: bad }), /gone/);
  // Older than 30 days: not offered, and cleared at the next reset.
  const old = path.join(smia, 'restore', listHash(list), `${Date.now() - 31 * 864e5}-abcdef01.json`); put(old, '{"what":"reset"}');
  assert.ok(!ctx.contextFor('p').restore.some((r) => old.endsWith(r.id))); ctx.changeContext('p', { scope: 'reset' }); assert.ok(!fs.existsSync(old));
  ctx.changeContext('p', { scope: 'restore', id: ctx.contextFor('p').restore[0].id }); ctx.changeContext('p', { scope: 'settings', settings: { agent: null } });
});

test('a project wiki: the owner writes it, the coordinator reads it first, its own wiki only while that is on here', () => {
  const w = (body) => ctx.changeContext('p', { scope: 'wiki', action: 'save', ...body });
  const { id } = w({ title: 'Stripe rules', kind: 'how', words: 'zebra stripes', text: 'Zebra stripes are always drawn by hand in this project.' });
  assert.equal(id, 'wiki/stripe-rules'); assert.match(fs.readFileSync(path.join(root, '.todo/wiki/stripe-rules.md'), 'utf8'), /^## Stripe rules\nKind: how\nWords: zebra stripes\n/);
  assert.match(ctx.projectAdvice('p', 'zebra stripes'), /^Stripe rules: Zebra stripes are always drawn by hand/);
  const q = 'merge conflict between agents'; assert.ok(book.adviceFor(q)); assert.equal(ctx.projectAdvice('p', q), book.adviceFor(q), 'the coordinator\'s own wiki is used by default');
  ctx.changeContext('p', { scope: 'settings', settings: { wiki: false } }); assert.equal(ctx.projectAdvice('p', q), ''); assert.match(ctx.projectAdvice('p', 'zebra'), /^Stripe rules/);
  ctx.changeContext('p', { scope: 'settings', settings: { wiki: null } });
  const page = ctx.contextFor('p').wiki[0]; assert.equal(page.title, 'Stripe rules');
  assert.throws(() => w({ id, title: 'x', text: 'y', seen: 'old' }), /changed somewhere else/); assert.throws(() => w({ title: 'x', text: '## Another\nbody' }), /another page/); assert.throws(() => w({ id: 'wiki/../../x', title: 'x', text: 'y' }));
  assert.throws(() => w({ title: 'x', text: 'y'.repeat(20001) }), /20000/);
  assert.match(book.readAloud('zebra stripes', { wiki: ctx.projectWiki('p') }), /This project's wiki/);
  ctx.changeContext('p', { scope: 'wiki', action: 'remove', id, seen: page.stamp }); assert.deepEqual(ctx.projectWiki('p'), []); assert.equal(filesIn(path.join(root, '.todo/wiki/removed')).length, 1);
});

test('the coordinator has its own place: rules, budgets, hidden pages, removed pages back for 30 days, and reset with undo', async () => {
  let c = ctx.changeCoordinator({ action: 'rules', text: 'Bugs before features.', seen: ctx.coordinatorFor().rules.stamp }); assert.match(c.prompt.text, /Bugs before features/); assert.equal(c.prompt.how, 'estimate');
  assert.match(ctx.coordinatorRules('p'), /Bugs before features/);
  const q = 'merge conflict between agents'; c = ctx.changeCoordinator({ action: 'settings', settings: { wiki: 0 } }); assert.equal(ctx.projectAdvice('p', q), '', 'no room: no pages');
  assert.throws(() => ctx.changeCoordinator({ action: 'settings', settings: { wiki: 99999 } })); assert.throws(() => ctx.changeCoordinator({ action: 'settings', settings: { hidden: [] } })); assert.throws(() => ctx.changeCoordinator({ action: 'nope' }));
  ctx.changeCoordinator({ action: 'settings', settings: { wiki: 1100 } });
  // Hide a page that came with the board: no AI gets it, the page still lists it.
  const agent = book.lookup('which agent')[0]; assert.equal(agent.title, 'How to choose an agent');
  await book.change({ action: 'hide', id: agent.id }); assert.ok(!book.lookup('which agent').some((p) => p.id === agent.id)); const top = book.lookup(q, { kinds: ['own', 'how', 'trouble', 'agent'], limit: 1, least: 9 })[0]; assert.ok(ctx.projectAdvice('p', q).includes(`${top.title}:`)); await book.change({ action: 'hide', id: top.id }); assert.ok(!ctx.projectAdvice('p', q).includes(`${top.title}:`)); await book.change({ action: 'unhide', id: top.id }); assert.doesNotMatch(book.readAloud('How to choose an agent'), /^## How to choose an agent/m);
  assert.equal(book.show(new URLSearchParams({ q: 'which agent' })).list.find((p) => p.id === agent.id).hidden, true); assert.equal(book.show(new URLSearchParams({ hidden: '1' })).list.length, 1);
  await book.change({ action: 'unhide', id: agent.id }); assert.equal(book.lookup('which agent')[0].id, agent.id);
  await assert.rejects(book.change({ action: 'hide', id: 'own/x' })); await assert.rejects(book.change({ action: 'hide', id: 'book/none' }));
  // An own page removed and brought back.
  const { page } = await book.change({ action: 'save', title: 'Quokka', text: 'Quokkas go first.' }); await book.change({ action: 'remove', id: page.id });
  const [gone] = book.show(new URLSearchParams()).removed; assert.equal(gone.title, 'Quokka'); await book.change({ action: 'restore', id: gone.file }); assert.equal(book.lookup('quokka')[0].id, 'own/quokka');
  put(path.join(smia, 'handbook/removed', `ancient-${Date.now() - 31 * 864e5}.md`), '# Ancient\n\nold'); assert.ok(!book.show(new URLSearchParams()).removed.some((r) => r.title === 'Ancient')); await assert.rejects(book.change({ action: 'restore', id: `ancient-${Date.now() - 31 * 864e5}.md` }));
  // Reset, then undo.
  await book.change({ action: 'hide', id: agent.id }); ctx.changeCoordinator({ action: 'settings', settings: { notes: 3000 } });
  c = ctx.changeCoordinator({ action: 'reset' }); assert.equal(c.rules.text, ''); assert.deepEqual(c.settings, { notes: 2500, wiki: 1100, hidden: [] }); assert.equal(c.restore.length, 1);
  c = ctx.changeCoordinator({ action: 'restore', id: c.restore[0].id }); assert.equal(c.rules.text, 'Bugs before features.'); assert.equal(c.settings.notes, 3000); assert.deepEqual(c.settings.hidden, [agent.id]);
  ctx.changeCoordinator({ action: 'reset' });
});

test('AIs may read the sizes and the wiki over MCP, and no MCP tool can change settings or reset', async () => {
  process.env.TODO_PROJECT = 'p'; ctx.changeContext('p', { scope: 'wiki', action: 'save', title: 'Tapir care', text: 'Tapirs nap at noon.' });
  const s = createSession(), call = async (name, args) => (await s.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.match((await call('todo_context', {})).content[0].text, /CLAUDE\.md, read by Claude Code itself: 400 characters, about 100 tokens/);
  assert.match((await call('todo_wiki', {})).content[0].text, /wiki\/tapir-care: Tapir care/); assert.match((await call('todo_wiki', { action: 'read', id: 'wiki/tapir-care' })).content[0].text, /Tapirs nap at noon/);
  assert.match((await call('todo_wiki', { query: 'tapir nap' })).content[0].text, /Tapir care/);
  assert.equal((await call('todo_context', { settings: { agent: 1 } })).isError, true); assert.equal((await call('todo_wiki', { action: 'save' })).isError, true);
  const code = fs.readFileSync(new URL('../mcp/server.mjs', import.meta.url), 'utf8'); for (const f of ['changeContext', 'changeProjectSettings', 'resetContext', 'restoreContext', 'changeCoordinator', 'changeWiki', 'changeCoordinatorSettings']) assert.ok(!code.includes(f), f);
  process.env.TODO_ASK_ONLY = '1'; const names = createSession().tools.map((t) => t.name); assert.ok(names.includes('todo_wiki') && names.includes('todo_context')); delete process.env.TODO_ASK_ONLY; delete process.env.TODO_PROJECT;
});

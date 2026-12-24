import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-book-')), list = path.join(dir, 'p/.todo/todo.json'), put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
const fake = path.join(dir, 'claude.mjs'), plugin = path.join(dir, 'plug'); put(list, '{"docs":{}}'); put(fake, `#!/usr/bin/env node\nconsole.log(JSON.stringify([{id:'papers@x',enabled:true,installPath:${JSON.stringify(plugin)}},{id:'old@x',enabled:false,installPath:${JSON.stringify(path.join(dir, 'old'))}}]))`); fs.chmodSync(fake, 0o755);
Object.assign(process.env, { TODO_REGISTRY: path.join(dir, 'projects.json'), TODO_SMIA: path.join(dir, 'smia'), CLAUDE_CONFIG_DIR: path.join(dir, 'claude'), CODEX_HOME: path.join(dir, 'codex') });
put(process.env.TODO_REGISTRY, JSON.stringify({ projects: [{ key: 'p', label: 'P', match: 'zz', file: list }] })); put(path.join(dir, 'smia/settings.json'), JSON.stringify({ paths: { claude: fake } }));
put(path.join(plugin, 'skills/fill-form/SKILL.md'), '---\nname: fill-form\ndescription: >\n  Fill PDF form fields\n  one by one.\n---\nSECRETBODY'); put(path.join(plugin, '.mcp.json'), '{"mcpServers":{"invoices":{"command":"x","env":{"KEY":"SECRETKEY"}}}}'); put(path.join(dir, 'old/skills/faxing/SKILL.md'), '---\nname: faxing\ndescription: Send a fax\n---\n'); put(path.join(dir, 'claude/agents/painter.md'), '---\nname: painter\ndescription: Paints icons\n---\n');
const { KINDS, change, helpFor, hintLine, lookup, pages, readAloud, refresh, show } = await import('../server/handbook.mjs'), { changeContext, changeCoordinator, contextFor, coordinatorFor, coordinatorPrompt, coordinatorRules } = await import('../server/context.mjs');
const { useJob, chooseUse, stillWanted, jobsFor, followRules, planJob, ruleLines } = await import('../server/localai.mjs'), { NEEDS } = await import('../server/knowledge.mjs'); const q = (o) => new URLSearchParams(o);
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

test('looking up whole words people use', () => { assert.equal(lookup('which agent')[0].title, 'How to choose an agent'); });
test('the book that comes with the board is whole, and every page can be found by its title', () => {
  const all = pages(); assert.equal(new Set(all.map((p) => p.id)).size, all.length); for (const p of all) assert.ok(Object.hasOwn(KINDS, p.kind) && p.title && p.text, p.id);
  const written = all.filter((p) => p.id.startsWith('book/')); assert.ok(written.length > 60); for (const p of written) assert.ok(p.words && lookup(p.title, { limit: 5 }).some((x) => x.id === p.id), p.title);
  assert.equal(lookup('flaky test')[0].title, 'Tests that fail now and then'); assert.deepEqual(lookup(''), []); assert.deepEqual(lookup('(.*)[ \\ zzqq'), []);
});

test('the owner\'s rules set the order and the agent; the model only says what a rule means', async () => {
  const rows = ['Slow list', 'New button', 'No sound'].map((title, i) => ({ id: 'abc'[i], title })), steps = rows.map((r) => ({ id: r.id, agent: 'todo-worker', why: '' })), kinds = { sound: 'c', slow: 'a', new: 'b' };
  const said = (rules) => async (q) => { const rule = q.prompt.match(/<rule>\n(.*)\n/)?.[1]; if (rule) return rules[rule]; const kind = q.prompt.match(/belong to the kind "(.*)"\?/)[1], title = q.prompt.match(/Title: (.*)/)[1]; return { yes: rows.find((r) => r.title === title).id === kinds[kind] }; };
  const go = async (rules, split) => (await followRules(steps, rows, Object.keys(rules).join('\n'), said(rules), split)), ids = (s) => s.map((x) => x.id).join('');
  const s = await go({ 'Sound first': { does: 'first', tasks: 'sound' } }); assert.equal(ids(s), 'cab'); assert.equal(s[0].why, 'your rule: Sound first'); assert.equal(steps[2].why, '');
  assert.equal(ids(await go({ 'Slow last': { does: 'last', tasks: 'slow' } })), 'bca'); assert.equal(ids(await go({ x: { does: 'before', tasks: 'sound', then: 'slow' } })), 'cba'); assert.equal(ids(await go({ one: { does: 'first', tasks: 'new' }, two: { does: 'first', tasks: 'sound' } })), 'bca'); // the first rule weighs most
  assert.equal((await go({ x: { does: 'agent', tasks: 'slow', agent: 'todo-architect' } }))[0].agent, 'todo-architect'); assert.equal((await go({ x: { does: 'agent', tasks: 'slow', agent: 'todo-scout' } }, ['a']))[0].agent, 'todo-worker'); // what the board keeps stays
  for (const r of [{ does: 'other', tasks: 'sound' }, { does: 'constructor', tasks: 'sound' }, { does: 'agent', tasks: 'slow', agent: '__proto__' }, { does: 'first', tasks: '' }, { does: 'first', tasks: 'printers' }]) assert.deepEqual(await go({ x: r }), steps);
  assert.deepEqual(ruleLines('# Mine\n- a\n\n2. b\n* c'), ['a', 'b', 'c']); assert.notEqual(planJob(rows, null).stamp, planJob(rows, null, 'a').stamp); // a new rule makes a new plan
});

test('the owner writes pages and rules; nothing else can be changed', async () => {
  const { page } = await change({ action: 'save', title: 'Video code', text: 'Send a scout first for zebra stripes.' }); assert.equal(page.id, 'own/video-code'); assert.equal(lookup('zebra')[0].id, page.id); await change({ action: 'save', id: page.id, title: 'Video', text: 'Zebra again.' }); assert.equal(show(q({ id: page.id })).page.title, 'Video');
  for (const bad of [{ action: 'save', id: 'book/skill', title: 'x', text: 'x' }, { action: 'remove', id: 'own/../../x' }, { action: 'remove', id: 'own/none' }, { action: 'save', title: '', text: 'x' }, { action: 'save', title: 'x', text: ' ' }, { action: 'x' }]) await assert.rejects(change(bad)); await change({ action: 'remove', id: page.id }); assert.equal(lookup('zebra').length, 0); assert.equal(fs.readdirSync(path.join(dir, 'smia/handbook/removed')).length, 1);
  const rule = (scope) => contextFor('p').rules.find((r) => r.scope === scope); assert.throws(() => changeContext('p', { scope: 'rules', place: 'everywhere', text: 'x', seen: rule('everywhere').stamp }), /Coordinator page/); changeCoordinator({ action: 'rules', text: 'Bugs first.', seen: coordinatorFor().rules.stamp }); changeContext('p', { scope: 'rules', place: 'project', text: 'Scouts for video.', seen: rule('project').stamp });
  assert.match(coordinatorRules('p'), /own rules[^]*Bugs first\.\nScouts for video\./); assert.match(coordinatorPrompt('p'), /Bugs first/); assert.match(contextFor('p').small.text, /Scouts for video/); assert.doesNotMatch(contextFor('p').preview, /Bugs first/); // for the coordinator only
  assert.throws(() => changeContext('p', { scope: 'rules', place: 'project', text: 'x', seen: 'old' }), /changed somewhere else/); assert.throws(() => changeContext('p', { scope: 'rules', place: '__proto__', text: 'x' })); assert.throws(() => changeContext('p', { scope: 'rules', place: 'project', text: 'x'.repeat(1501), seen: rule('project').stamp }), /1,500/);
  changeContext('p', { scope: 'rules', place: 'project', text: '', seen: rule('project').stamp }); assert.equal(rule('project').text, '');
});

test('a page edited to other words of the same length is found by its new words only', async () => {
  const { page } = await change({ action: 'save', title: 'Same size', text: 'We build it with Quxolot.' }); assert.equal(lookup('quxolot')[0]?.id, page.id);
  await change({ action: 'save', id: page.id, title: 'Same size', text: 'We build it with Zimbrix.' });
  assert.equal(lookup('zimbrix')[0]?.id, page.id); assert.ok(!lookup('quxolot').some((p) => p.id === page.id));
  await change({ action: 'remove', id: page.id });
});

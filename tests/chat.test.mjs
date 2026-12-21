import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-chat-')), list = path.join(dir, 'todo.json');
fs.writeFileSync(list, JSON.stringify({ docs: { 'meta/summary': { title: 'T', systems: ['Linux', 'Windows'] } } }));
Object.assign(process.env, { TODO_REGISTRY: path.join(dir, 'projects.json'), TODO_SMIA: path.join(dir, 'smia'), TODO_CHATS: path.join(dir, 'chats'), CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x' });
fs.writeFileSync(process.env.TODO_REGISTRY, JSON.stringify({ port: 47952, projects: [{ key: 'app', label: 'App', match: 'zz', file: list }] }));
const { settings, changeSettings, programEnv } = await import('../server/settings.mjs'), { Chats, commandFor, readEvent } = await import('../server/chat.mjs');
const { engineLine } = await import('../server/engines.mjs'), { changeMcp, words } = await import('../server/plugins.mjs');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const until = async (f) => { for (let i = 0; i < 160; i++) { const v = await f(); if (v) return v; await new Promise((r) => { setTimeout(r, 50); }); } throw new Error('took too long'); };

test('settings keep only possible values and survive a damaged file', () => {
  assert.equal(settings().tries, 3); assert.equal(changeSettings({ tries: 5, claudeModel: 'opus' }).tries, 5);
  for (const bad of [{ tries: 0 }, { tries: '4' }, { review: 1 }, { chatEngine: 'x' }, { codexModel: '--yolo' }, { __proto__x: 1 }, { constructor: 1 }, { paths: { codex: 'codex' } }, { paths: { codex: dir } }, { paths: { '../x': '/bin/sh' } }]) assert.throws(() => changeSettings(bad), undefined, JSON.stringify(bad));
  assert.equal(changeSettings({ paths: { codex: process.execPath } }).paths.codex, process.execPath); assert.deepEqual(changeSettings({ paths: { codex: '' } }).paths, {});
  const file = path.join(process.env.TODO_SMIA, 'settings.json'); fs.writeFileSync(file, '{"tries":'); fs.utimesSync(file, 1, 1); assert.equal(settings().tries, 3); fs.rmSync(file);
  const env = programEnv(); assert.equal(env.CLAUDECODE ?? env.CLAUDE_CODE_SESSION_ID, undefined);
});
test('a chat that may only look gets no way to write, whatever the owner set elsewhere', () => {
  const claude = commandFor({ engine: 'claude', mode: 'look' }, 'app', { systems: ['Linux'] }), text = claude.args.join(' ');
  assert.match(text, /--restricted --strict-mcp-config --tools Read,Glob,Grep .*--permission-mode dontAsk/); assert.match(text, /system:"all"/); assert.doesNotMatch(text, /Bash|Edit|Write|bypass/);
  const codex = commandFor({ engine: 'codex', mode: 'look', session: 's' }, 'app').args; assert.deepEqual(codex.slice(0, 3), ['exec', 'resume', 's']); assert.ok(codex.includes('sandbox_mode="read-only"') && codex.includes('--ignore-user-config'));
  for (const engine of ['claude', 'codex']) assert.doesNotMatch(commandFor({ engine, mode: 'work' }, 'app').args.join(' '), /danger|bypass/);
});
test('the programs\' own output becomes text, steps, session and errors', () => {
  const c = (e) => readEvent('claude', JSON.stringify(e)), x = (e) => readEvent('codex', JSON.stringify(e));
  assert.deepEqual(c({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hi' } } }), { text: 'Hi' });
  assert.equal(c({ type: 'stream_event', parent_tool_use_id: 'a', event: { delta: { type: 'text_delta', text: 'Hi' } } }), null);
  assert.deepEqual(c({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: 'a.js' } }] } }), { steps: ['Read a.js'] });
  assert.equal(c({ type: 'result', subtype: 'success', is_error: true, result: 'Not signed in' }).error, 'Not signed in');
  assert.equal(x({ type: 'thread.started', thread_id: 't' }).session, 't'); assert.equal(x({ type: 'item.completed', item: { type: 'agent_message', text: 'Done' } }).text, 'Done');
  assert.equal(x({ type: 'turn.failed', error: { message: 'no' } }).error, 'no'); assert.equal(readEvent('codex', 'noise'), null);
});
test('a chat is kept, goes on in the same session, can be stopped and removed', { skip: process.platform === 'win32' }, async () => {
  const program = path.join(dir, 'fake.mjs');
  fs.writeFileSync(program, `let t='';for await(const d of process.stdin)t+=d;const say=(e)=>console.log(JSON.stringify(e));say({type:'thread.started',thread_id:'S1'});
if(/wait/.test(t)){say({type:'item.completed',item:{type:'agent_message',text:'half'}});setInterval(()=>{},1000);}else if(/fail/.test(t)){console.error('It broke');process.exit(1);}else say({type:'item.completed',item:{type:'agent_message',text:(process.argv[2]||'new')+': '+t}});`);
  const seen = [], chats = new Chats(null, { command: (chat) => { seen.push(chat.mode); return { program: process.execPath, args: [program, chat.session], prefix: '' }; } });
  const done = (id) => until(() => { const c = chats.get('app', id); return !c.busy && c; }), send = (more) => chats.change('app', { action: 'send', engine: 'codex', ...more });
  const { id } = await send({ text: 'hello' }); assert.equal((await done(id)).messages.at(-1).text, 'new: hello');
  await send({ id, text: 'again', mode: 'work' }); assert.equal((await done(id)).messages.at(-1).text, 'S1: again'); assert.deepEqual(seen, ['look', 'work']);
  assert.deepEqual(new Chats(null).get('app', id).messages.map((m) => m.by), ['you', 'codex', 'you', 'codex']);
  await send({ id, text: 'fail' }); assert.equal((await done(id)).messages.at(-1).error, 'It broke');
  await send({ id, text: 'wait' }); await until(() => chats.get('app', id).messages.at(-1).text === 'half'); await assert.rejects(send({ id, text: 'x' }), /still answering/);
  await chats.change('app', { action: 'stop', id }); const last = (await done(id)).messages.at(-1); assert.deepEqual([last.text, last.stopped], ['half', true]);
  for (const bad of [{ text: ' ' }, { text: 'x', engine: 'sh' }, { text: 'x', id: '../../todo' }, { id, text: 'x', mode: 'all' }, { id, text: 'x', model: '-c x' }]) await assert.rejects(send(bad), undefined, JSON.stringify(bad));
  await send({ id, text: 'wait' }); await chats.change('app', { action: 'remove', id }); await until(() => !chats.list('app').length); await new Promise((r) => { setTimeout(r, 200); }); assert.deepEqual(chats.list('app'), []);
});
test('MCP servers: no shell, no odd names or addresses', async () => {
  assert.deepEqual(words('node "/a b/c.js" \'x y\' z;rm'), ['node', '/a b/c.js', 'x y', 'z;rm']);
  for (const bad of [{ where: 'sh', name: 'a', line: 'x' }, { where: 'claude', name: '-s', line: 'x' }, { where: 'claude', name: 'a b', line: 'x' }]) await assert.rejects(changeMcp({ action: 'add', ...bad }));
});
test('agents hear which programs are here, unless turned off', () => {
  fs.writeFileSync(path.join(process.env.TODO_SMIA, 'engines.json'), JSON.stringify([{ name: 'Godot', group: 'games', version: '4.4.1', program: '/x/godot' }, { name: 'Codex', group: 'agents', version: '1', program: 'codex' }]));
  assert.equal(engineLine(), 'Programs on this computer: Godot 4.4.1 (/x/godot).'); changeSettings({ engineHints: false }); assert.equal(engineLine(), ''); changeSettings({ engineHints: true });
});
test('only our own page can chat or change settings', async () => {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server/server.mjs', import.meta.url))], { stdio: 'ignore' }), base = 'http://127.0.0.1:47952';
  try {
    await until(() => fetch(`${base}/api/boards`).then((r) => r.ok, () => false));
    const post = (where, headers, body = '{}') => fetch(`${base}/api/${where}`, { method: 'POST', headers, body }).then((r) => r.status);
    for (const where of ['settings', 'engines', 'mcp', 'projects', 'app/chat', 'app/memory', 'app/context']) for (const headers of [{}, { 'x-todo': '1' }, { origin: base }, { 'x-todo': '1', origin: 'http://evil.example' }]) assert.equal(await post(where, headers), 403, where);
    for (const site of ['cross-site', 'same-site']) for (const where of ['engines', 'mcp', 'app/chat', 'app/memory', 'projects']) assert.equal((await fetch(`${base}/api/${where}`, { headers: { 'sec-fetch-site': site } })).status, 403);
    assert.equal((await fetch(`${base}/app`)).status, 200); assert.match(await (await fetch(base)).text(), /app#new/);
    assert.equal(await post('settings', { 'x-todo': '1', origin: base }, '{"tries":4}'), 200); assert.equal((await (await fetch(`${base}/api/settings`)).json()).settings.tries, 4);
    assert.equal(await post('app/chat', { 'x-todo': '1', origin: base }, '{"action":"send","text":""}'), 422);
  } finally { child.kill(); }
});
const { fitting } = await import('../server/chat.mjs'), { startOf } = await import('../server/settings.mjs');
/// A pretend Codex: what it does is in the message.
const program = path.join(dir, 'agent.mjs');
fs.writeFileSync(program, `import{spawn}from'node:child_process';let t='';for await(const d of process.stdin)t+=d;const say=(e)=>console.log(JSON.stringify(e)),text=(x)=>say({type:'item.completed',item:{type:'agent_message',text:x}});
if(process.argv[2]==='GONE'){console.error('No conversation found with session ID: GONE');process.exit(1);}
say({type:'thread.started',thread_id:/become-gone/.test(t)?'GONE':'S9'});text('got '+t);
if(/null-line/.test(t))console.log('null\\n[]\\n1\\n{"type":"item.completed","item":null}');
if(/stubborn/.test(t)){const c=spawn(process.execPath,['-e',"process.on('SIGTERM',()=>{});require('fs').writeFileSync('"+process.env.TODO_CHATS+"/../pid',String(process.pid));setInterval(()=>{},1000)"],{stdio:'ignore'});setInterval(()=>{},1000);}
if(/half/.test(t))process.exit(137);if(/deaf/.test(t)){process.on('SIGTERM',()=>{});setInterval(()=>{},1000);}if(/wait/.test(t))setInterval(()=>{},1000);
if(/helper/.test(t)){spawn(process.execPath,['-e','setTimeout(()=>{},6000)'],{stdio:'inherit',detached:true}).unref();process.exit(0);}`);
const make = (more = {}) => new Chats(null, { grace: 300, command: (chat) => ({ program: process.execPath, args: [program, chat.session], prefix: '' }), ...more });
const unix = { skip: process.platform === 'win32' }, last = (chats, id) => until(() => { const c = chats.get('app', id); return !c.busy && c; }).then((c) => c.messages.at(-1));

test('two messages at the same moment: one goes, none is lost, and only four chats answer', unix, async () => {
  const chats = make(), { id } = await chats.change('app', { action: 'send', engine: 'codex', text: 'one' }); await last(chats, id);
  const two = await Promise.allSettled(['AAA wait', 'BBB wait'].map((text) => chats.change('app', { action: 'send', id, text }))); assert.deepEqual(two.map((r) => r.status), ['fulfilled', 'rejected']); assert.equal(chats.get('app', id).messages.at(-2).text, 'AAA wait');
  const many = await Promise.allSettled(Array.from({ length: 8 }, () => chats.change('app', { action: 'send', engine: 'codex', text: 'wait' }))); assert.equal(many.filter((r) => r.status === 'fulfilled').length, 3);
  await chats.stopAll(); for (const c of chats.list('app')) await chats.change('app', { action: 'remove', id: c.id });
});
test('stopping the server keeps what was said and its session, even with a program that does not listen', unix, async () => {
  const chats = make(), { id } = await chats.change('app', { action: 'send', engine: 'codex', text: 'deaf' }); await until(() => /got deaf/.test(chats.get('app', id).messages.at(-1).text));
  const done = chats.stopAll(), kept = JSON.parse(fs.readFileSync(path.join(process.env.TODO_CHATS, 'app', `${id}.json`))); assert.deepEqual([kept.session, kept.messages.at(-1).text, kept.messages.at(-1).stopped], ['S9', 'got deaf', true]);
  await done; assert.equal(chats.get('app', id).busy, false); await assert.rejects(chats.change('app', { action: 'send', id, text: 'x' }), /stopping/);
});
test('a lost session starts again with what was said; a crash is told; a helper left behind does not block', unix, async () => {
  const chats = make(), send = (text, id) => chats.change('app', { action: 'send', text, ...(id ? { id } : { engine: 'codex' }) });
  const helper = await send('null-line stubborn'); await until(() => /got/.test(chats.get('app', helper.id).messages.at(-1).text)); const pid = Number(await until(() => fs.existsSync(path.join(dir, 'pid')) && fs.readFileSync(path.join(dir, 'pid'), 'utf8')));
  await chats.change('app', { action: 'stop', id: helper.id }); await last(chats, helper.id); await until(() => { try { return /^State:\s+Z/m.test(fs.readFileSync(`/proc/${pid}/status`, 'utf8')); } catch { try { process.kill(pid, 0); return false; } catch { return true; } } });
  const { id } = await send('become-gone now'); await last(chats, id); await send('go on', id); const again = await last(chats, id); assert.match(again.text, /earlier session is gone[^]*become-gone now[^]*go on$/); assert.equal(again.error, undefined); assert.equal(chats.get('app', id).session, 'GONE');
  const half = await last(chats, (await send('half')).id); assert.match(half.text, /got half/); assert.match(half.error, /too early/);
  const at = Date.now(); await last(chats, (await send('helper')).id); assert.ok(Date.now() - at < 3000);
  const rev = chats.rev('app', id); assert.equal(chats.get('app', id).rev, rev); await send('more', id); assert.notEqual(chats.rev('app', id), rev); await last(chats, id);
});
test('only as much of a talk as fits the small model, starting with the owner', () => {
  const m = fitting(Array.from({ length: 40 }, (_, i) => ({ by: i % 2 ? 'local' : 'you', text: i === 37 ? '' : 'x'.repeat(5000) }))); assert.equal(m[0].role, 'user'); assert.ok(m.every((x) => x.content) && m.reduce((n, x) => n + x.content.length, 0) <= 9000);
});
test('Windows: a program installed with npm is started without a shell', () => {
  const bin = path.join(dir, 'npm'); fs.mkdirSync(path.join(bin, 'node_modules/x'), { recursive: true }); fs.writeFileSync(path.join(bin, 'codex.cmd'), '@ECHO off\r\nIF EXIST "%dp0%\\node.exe" (\r\n  SET "_prog=%dp0%\\node.exe"\r\n)\r\n"%_prog%"  "%dp0%\\node_modules\\x\\cli.js" %*'); fs.writeFileSync(path.join(bin, 'claude.cmd'), '"%dp0%\\node_modules\\x\\claude.exe"   %*');
  const options = { platform: 'win32', env: { PATH: bin } }; assert.deepEqual(startOf('codex', options), [process.execPath, path.join(bin, 'node_modules/x/cli.js')]); assert.deepEqual(startOf('claude', options), [path.join(bin, 'node_modules/x/claude.exe')]); assert.deepEqual(startOf('none', options), ['none']);
});
test('passwords in MCP commands stay out of the page, and a damaged settings file is kept', unix, async () => {
  const fake = path.join(dir, 'home'); fs.mkdirSync(fake); const servers = { a: ['npx', '-y', 'x', '--api-key', 'sk-live'], b: ['tool', 'sk-live'], c: ['npx', '--key', 'sk-live'], d: ['docker', 'postgresql://bob:sk-live@h/db'], e: ['node', 'A=sk-live'] };
  fs.writeFileSync(path.join(fake, '.claude.json'), JSON.stringify({ mcpServers: { ...Object.fromEntries(Object.entries(servers).map(([k, [command, ...args]]) => [k, { command, args }])), u: { url: 'https://u:sk-live@h.example/x?key=sk-live' } } }));
  const code = "import('./server/plugins.mjs').then(async (m) => console.log(JSON.stringify(await m.mcpServers())))", { execFileSync } = await import('node:child_process');
  const out = execFileSync(process.execPath, ['-e', code], { cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, HOME: fake, PATH: '/nonexistent' }, encoding: 'utf8' }); assert.doesNotMatch(out, /sk-live/); assert.match(out, /npx x/);
  const file = path.join(process.env.TODO_SMIA, 'settings.json'); fs.writeFileSync(file, '{"autoTools":false,'); changeSettings({ tries: 6 }); assert.match(fs.readFileSync(`${file}.damaged`, 'utf8'), /autoTools/);
});
test('a chat runs in the project, not in a repository around it, and a new project does not get an old one\'s chats', unix, async () => {
  const { execFileSync } = await import('node:child_process'), big = path.join(dir, 'big'), small = path.join(big, 'docs/thing'); fs.mkdirSync(path.join(small, '.todo'), { recursive: true }); execFileSync('git', ['init', '-q'], { cwd: big });
  const save = (file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, '{"docs":{"meta/summary":{}}}'); const r = JSON.parse(fs.readFileSync(process.env.TODO_REGISTRY)); r.projects = [...r.projects.filter((p) => p.key !== 'shop'), { key: 'shop', label: 'Shop', match: 'qq', file }]; fs.writeFileSync(process.env.TODO_REGISTRY, JSON.stringify(r)); };
  save(path.join(small, '.todo/todo.json')); const where = path.join(dir, 'where.mjs'); fs.writeFileSync(where, "console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:process.cwd()}}))");
  const chats = make({ command: () => ({ program: process.execPath, args: [where], prefix: '' }) }), { id } = await chats.change('shop', { action: 'send', engine: 'codex', text: 'x' });
  const c = await until(() => { const v = chats.get('shop', id); return !v.busy && v; }); assert.equal(c.messages.at(-1).text, fs.realpathSync(small)); assert.equal(chats.list('shop').length, 1);
  save(path.join(dir, 'other/.todo/todo.json')); assert.deepEqual(chats.list('shop'), []); assert.throws(() => chats.get('shop', id)); save(path.join(small, '.todo/todo.json')); assert.equal(chats.list('shop').length, 1);
});
test('AI memory: read, change and remove the agents\' own notes, and no other file', async () => {
  const { memoryFor, changeMemory } = await import('../server/memory.mjs'); process.env.CLAUDE_CONFIG_DIR = path.join(dir, 'claude'); process.env.CODEX_HOME = path.join(dir, 'codex');
  const notes = path.join(dir, 'claude/projects', dir.replace(/[^A-Za-z0-9]/g, '-'), 'memory'); fs.mkdirSync(notes, { recursive: true }); fs.writeFileSync(path.join(notes, 'MEMORY.md'), '- [A](a.md) — x\n- [B](b.md) — y\n'); fs.writeFileSync(path.join(notes, 'a.md'), '---\nname: likes-tea\ndescription: Tea, not coffee\n---\nTea.\n'); fs.writeFileSync(path.join(notes, 'b.md'), 'B');
  const find = (title) => memoryFor('app').flatMap((g) => g.entries).find((e) => e.title === title); assert.equal(find('likes-tea').about, 'Tea, not coffee');
  const md = path.join(dir, 'claude/CLAUDE.md'), first = memoryFor('app')[0].entries[0]; assert.deepEqual([first.file, first.missing], [md, true]); changeMemory('app', { file: md, seen: '', text: 'Be brief.' }); assert.equal(fs.readFileSync(md, 'utf8'), 'Be brief.');
  assert.throws(() => changeMemory('app', { file: md, seen: '', text: 'x' }), /changed somewhere else/); const a = find('likes-tea');
  for (const file of [list, path.join(notes, '../../x.md'), '/etc/hosts', undefined]) assert.throws(() => changeMemory('app', { file, seen: '', text: 'x' })); assert.throws(() => changeMemory('app', { file: md, seen: first.stamp, remove: true }));
  changeMemory('app', { file: a.file, seen: a.stamp, remove: true }); assert.equal(find('likes-tea'), undefined); assert.equal(fs.readFileSync(path.join(notes, 'MEMORY.md'), 'utf8'), '- [B](b.md) — y\n'); assert.match(fs.readdirSync(path.join(process.env.TODO_SMIA, 'removed-memory'))[0], /a\.md$/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-smia-')), models = path.join(dir, 'models'), list = path.join(dir, 'todo.json');
fs.mkdirSync(models); fs.writeFileSync(list, JSON.stringify({ docs: { 'meta/summary': { title: 'T' } } }));
Object.assign(process.env, { TODO_REGISTRY: path.join(dir, 'projects.json'), TODO_SMIA: path.join(dir, 'smia'), TODO_MODELS: models });
fs.writeFileSync(process.env.TODO_REGISTRY, JSON.stringify({ port: 47951, projects: [{ key: 'app', label: 'App', match: 'zz', file: list }] }));
const { AiService, modelLink } = await import('../server/aiservice.mjs'), { changePlugins } = await import('../server/plugins.mjs');
test.after(() => fs.rmSync(dir, { recursive: true, force: true }));
const until = async (f) => { for (let i = 0; i < 100; i++) { const v = await f(); if (v) return v; await new Promise((r) => { setTimeout(r, 50); }); } throw new Error('took too long'); };

test('models come from Hugging Face only, and only when the checksum fits', async () => {
  assert.deepEqual(modelLink('https://huggingface.co/a/b/blob/main/sub/x.gguf'), { repo: 'a/b', revision: 'main', folder: 'sub', file: 'x.gguf' });
  for (const bad of ['http://huggingface.co/a/b/blob/main/x.gguf', 'https://huggingface.co.evil.com/a/b/blob/main/x.gguf', 'https://huggingface.co/a/b/blob/main/x.exe', 'https://huggingface.co/a/b/blob/main/../x.gguf', 'x']) assert.equal(modelLink(bad), null, bad);
  const body = Buffer.concat([Buffer.from('GGUF'), Buffer.alloc(5000, 7)]), sum = (b) => crypto.createHash('sha256').update(b).digest('hex');
  const get = (content, oid) => async (url) => (url.includes('/api/') ? { ok: true, json: async () => [{ path: 'x.gguf', size: content.length, lfs: { oid } }] } : { ok: true, body: (async function* () { yield content.subarray(0, 1000); yield content.subarray(1000); })() });
  const link = 'https://huggingface.co/a/b/blob/main/x.gguf', ended = (ai) => until(async () => { const d = (await ai.state()).download; return !d || d.error; });
  const other = new AiService({ fetcher: get(body, 'a'.repeat(64)) }); await other.change({ action: 'download', link }); assert.match(await ended(other), /checksum/); assert.deepEqual(fs.readdirSync(models), []);
  const text = Buffer.alloc(5000, 65), fake = new AiService({ fetcher: get(text, sum(text)) }); await fake.change({ action: 'download', link }); assert.match(await ended(fake), /not a model/);
  const good = new AiService({ fetcher: get(body, sum(body)) }); await good.change({ action: 'download', link }); await ended(good); assert.deepEqual(good.models(), [{ file: 'x.gguf', bytes: body.length }]);
  await assert.rejects(good.change({ action: 'remove', model: '../todo.json' })); await good.change({ action: 'remove', model: 'x.gguf' }); assert.deepEqual(good.models(), []);
});
test('the coordinator runs for the chosen boards, is replaced on a change and stops with the server', { skip: process.platform === 'win32' }, async () => {
  const program = path.join(dir, 'w.mjs'); fs.writeFileSync(program, "console.log('plan all ' + process.env.TODO_AI_URL); process.stdin.on('end', () => process.exit()).resume();");
  const ai = new AiService({ program }), board = async () => (await ai.state()).boards[0];
  for (const url of ['http://example.com:80', 'http://127.0.0.1:99999', 'http://127.0.0.1:80@evil.com']) await assert.rejects(ai.change({ action: 'set', url }));
  await ai.change({ action: 'set', source: 'address', url: 'http://localhost:4001/' }); assert.equal((await board()).running, false);
  await ai.change({ action: 'set', board: 'app', on: true }); await until(async () => /4001/.test((await board()).last?.what));
  await ai.change({ action: 'set', url: 'http://127.0.0.1:4002' }); await until(async () => /4002/.test((await board()).last?.what));
  assert.deepEqual(new AiService().settings().boards, ['app']);
  await ai.change({ action: 'set', source: 'off' }); assert.equal((await board()).running, false);
  await assert.rejects(ai.change({ action: 'set', board: 'other', on: true })); await assert.rejects(ai.change({ action: 'set', model: 'none.gguf' }));
  ai.stopAll();
});
test('adding a tool is the owner\'s yes; harmful ones are refused', async () => {
  const fetcher = (repo) => async (url) => ({ ok: true, status: 200, text: async () => (url.includes('githubusercontent') ? `type: server\nimage: mcp/demo\ntitle: Demo\nproject: ${repo}\n` : JSON.stringify({ digest: 'sha256:' + 'b'.repeat(64) })) });
  await assert.rejects(changePlugins({ action: 'add', board: 'app', name: 'demo' }, { fetcher: fetcher('') }), /cannot be used/);
  await changePlugins({ action: 'add', board: 'app', name: 'demo' }, { fetcher: fetcher('https://github.com/a/b') });
  const t = JSON.parse(fs.readFileSync(list)).docs['meta/summary'].tools.demo; assert.deepEqual([t.status, t.decidedBy, t.unattended], ['allowed', 'owner', undefined]);
});
test('only our own page changes the AI and the plugins', async () => {
  const child = spawn(process.execPath, [fileURLToPath(new URL('../server/server.mjs', import.meta.url))], { stdio: 'ignore' }), base = 'http://127.0.0.1:47951';
  try {
    await until(() => fetch(`${base}/api/boards`).then((r) => r.ok, () => false));
    const post = (where, headers) => fetch(`${base}/api/${where}`, { method: 'POST', headers, body: '{"action":"set","source":"off"}' }).then((r) => r.status);
    for (const where of ['ai', 'plugins']) { assert.equal(await post(where, { 'x-todo': '1' }), 403); assert.equal(await post(where, { 'x-todo': '1', origin: 'http://evil.example' }), 403); assert.equal(await post(where, { origin: base }), 403); }
    assert.equal(await post('ai', { 'x-todo': '1', origin: base }), 200); assert.equal((await (await fetch(`${base}/api/ai`)).json()).settings.source, 'off');
  } finally { child.kill(); }
});

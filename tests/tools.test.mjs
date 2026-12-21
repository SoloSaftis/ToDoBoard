import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkTool, checkToolsPatch, findTools, judge, recordOf } from '../server/tools.mjs';
import { Toolbox, containerArgs, runnable } from '../server/toolbox.mjs';

const DIGEST = 'sha256:' + 'a'.repeat(64);
const yaml = (more = '') => `name: demo\nimage: mcp/demo\ntype: server\nabout:\n  title: Demo\n  description: A demo\nsource:\n  project: https://github.com/someone/demo\n${more}`;
// The places tools are looked up in, answered from here.
const places = ({ catalog = yaml(), servers = [], vulns = [], digest = DIGEST } = {}) => async (url) => {
  const reply = (body, status = 200) => ({ ok: status === 200, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  if (url.startsWith('https://raw.githubusercontent.com/docker/mcp-registry/')) return catalog ? reply(catalog) : reply('', 404);
  if (url.startsWith('https://hub.docker.com/')) return reply({ digest, last_updated: '2026-12-01' });
  if (url.startsWith('https://api.osv.dev/')) return reply({ vulns });
  if (url.startsWith('https://registry.modelcontextprotocol.io/')) return reply(url.includes('/versions/') ? servers[0] ?? {} : { servers });
  throw new Error('unexpected address ' + url);
};
const listed = (status = 'active') => ({ server: { name: 'io.github.someone/demo', description: 'A demo', repository: { url: 'https://github.com/someone/demo' }, packages: [{ registryType: 'npm', identifier: 'demo-mcp', version: '1.2.3', transport: { type: 'stdio' } }] }, _meta: { 'io.modelcontextprotocol.registry/official': { status } } });

test('tools: only what Docker built, fixed to one version, without keys and without files plus internet, is safe', async () => {
  const check = async (more, o) => (await checkTool('demo', { fetcher: places({ catalog: yaml(more), ...o }) })).verdict;
  assert.equal(await check(''), 'safe');
  assert.equal(await check('config:\n  secrets:\n    - name: demo.key\n'), 'ask');
  assert.equal(await check('run:\n  volumes:\n    - "{{demo.paths}}"\n'), 'safe'); // files, so no internet
  assert.equal(await check('run:\n  volumes:\n    - /var/run/docker.sock:/var/run/docker.sock\n'), 'ask');
  assert.equal(await check('', { digest: 'latest' }), 'ask');
  assert.equal((await checkTool('demo', { fetcher: places({ catalog: yaml().replace('mcp/demo', 'someone/demo') }) })).verdict, 'ask');
  assert.equal((await checkTool('demo', { fetcher: places({ catalog: yaml().replace('https://github.com/someone/demo', '') }) })).verdict, 'no');
  assert.equal(judge({ source: 'docker', kind: 'image', image: 'mcp/x', pin: DIGEST, repo: 'https://github.com/a/b', network: true, project: true }).verdict, 'ask');
});
test('tools: the open registry is never safe by itself; withdrawn and harmful ones are never offered', async () => {
  const one = (o, status) => checkTool('io.github.someone/demo', { fetcher: places({ servers: [listed(status)], ...o }) });
  assert.equal((await one({})).verdict, 'ask');
  assert.equal((await one({}, 'deprecated')).verdict, 'no');
  assert.equal((await one({ vulns: [{ id: 'MAL-2026-1' }] })).verdict, 'no');
  const names = async (o) => (await findTools({ query: 'demo thing' }, { fetcher: places({ catalog: null, ...o }) })).map((t) => t.name);
  assert.deepEqual(await names({ servers: [listed()] }), ['io.github.someone/demo']);
  assert.deepEqual(await names({ servers: [listed('deleted')] }), []);
  await assert.rejects(checkTool('../x', { fetcher: places() }));
});
test('tools: the owner\'s no holds for every version, a yes only for the one they saw', () => {
  const tool = { name: 'demo', kind: 'npm', pin: '1', verdict: 'ask', why: ['x'] }, who = { by: 'a', reason: 'r', at: 't' };
  const yes = { ...recordOf(tool, null, who), status: 'allowed', decidedBy: 'owner' };
  assert.equal(recordOf(tool, yes, who).status, 'allowed');
  assert.equal(recordOf({ ...tool, pin: '2' }, yes, who).status, 'asked');
  assert.equal(recordOf({ ...tool, pin: '2' }, { ...yes, status: 'refused' }, who).status, 'refused');
  const stored = { demo: { verdict: 'ask' }, bad: { verdict: 'no' } };
  checkToolsPatch({ demo: { status: 'allowed', decidedBy: 'owner' } }, stored);
  for (const p of [{ other: { status: 'allowed' } }, { bad: { status: 'allowed' } }, { demo: { pin: 'x', status: 'allowed' } }, { demo: { status: 'yes' } }, { demo: {} }]) assert.throws(() => checkToolsPatch(p, stored));
});
test('tools: the container gets no rights, and never the project together with the internet', () => {
  const tool = { kind: 'image', image: 'mcp/demo', pin: DIGEST, project: true, network: false }, args = containerArgs(tool, { name: 'n', folder: '/p/app' }).join(' ');
  for (const part of ['--read-only', '--cap-drop ALL', 'no-new-privileges', '--network none', 'source=/p/app,target=/project,readonly', 'mcp/demo@' + DIGEST]) assert.ok(args.includes(part), part);
  assert.throws(() => containerArgs(tool, { name: 'n', folder: '/p/app,readonly=false' }));
  assert.equal(runnable({ ...tool, image: 'evil/demo' }), false);
  assert.equal(runnable({ ...tool, secrets: true }), false);
});
test('tools: a tool is started once, asked, and its failure is told', { skip: process.platform === 'win32' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-tool-')), program = path.join(dir, 'fake');
  fs.writeFileSync(program, `#!${process.execPath}
let b='';process.stdin.on('data',d=>{b+=d;const l=b.split('\\n');b=l.pop();for(const x of l){const m=JSON.parse(x);if(m.id===undefined)continue;
const say=r=>console.log(JSON.stringify({jsonrpc:'2.0',id:m.id,...r}));
if(m.method==='tools/list')say({result:{tools:[{name:'hello'}]}});else if(m.method==='tools/call')m.params.name==='die'?process.exit(1):say({result:{content:[{type:'text',text:'hi '+process.pid}]}});else say({result:{}})}});`, { mode: 0o755 });
  const box = new Toolbox({ program }), tool = { kind: 'image', image: 'mcp/demo', pin: DIGEST, network: true };
  try {
    assert.equal((await box.use('a', 'demo', tool, {})).tools[0].name, 'hello');
    const say = async () => (await box.use('a', 'demo', tool, { call: 'hello', args: {} })).content[0].text;
    assert.equal(await say(), await say());
    await assert.rejects(box.use('a', 'demo', tool, { call: 'die', args: {} }), /stopped/);
    assert.match(await say(), /^hi /); // it starts again
  } finally { box.stopAll?.(); box.stopTool('demo'); fs.rmSync(dir, { recursive: true, force: true }); }
});

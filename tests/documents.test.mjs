// Every command that the README, the guide and the website tell people to type is typed here: in a copy of this folder,
// with a home, a board and a port of its own, and with stand-ins for the programs that belong to others (claude, codex,
// systemctl). A command nobody has said how to try fails the test, so a new one in the text needs a line here.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url)), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

/// The commands in one text: { say: as written, where }. A line of a block ends at two spaces, where its explanation begins.
function commandsIn(file, text) {
  const out = [], add = (line) => { const say = line.trim().replace(/^(?:TODO_\w+=\S+ )*/, (env) => env); if (/^(?:TODO_\w+=\S+ )*(?:node|todo\.mjs|git|cd|claude|codex|systemctl)\s/.test(say)) out.push({ say, where: file }); };
  const blocks = file.endsWith('.html') ? [...text.matchAll(/<pre[^>]*><code>([\s\S]*?)<\/code><\/pre>/g)].map((m) => plain(m[1])) : [...text.matchAll(/^```\w*\n([\s\S]*?)^```/gm)].map((m) => m[1]);
  for (const block of blocks) for (const line of block.replace(/ *\\\n\s*/g, ' ').split('\n')) add(line.trim().split(/ {2,}/)[0]);
  if (!file.endsWith('.html')) for (const [, words] of text.replace(/^```\w*\n[\s\S]*?^```/gm, '').matchAll(/`([^`\n]+)`/g)) add(words);
  return out;
}
/// "a [b] x|y" as the commands it stands for: without what is in brackets, with all of it, and each of the choices.
function forms(say) {
  const start = /^(node bin\/todo\.mjs <key> |node install\.mjs )/.exec(say)?.[0] ?? '', kept = [];
  const text = say.replace(/"[^"]*"|'[^']*'/g, (q) => `\u0001${kept.push(q) - 1}\u0002`);
  return text.split(' | ').map((t, i) => (i ? start + t : t)).flatMap((t) => [...new Set([t.replace(/ ?\[[^\]]*\]/g, ''), t.replace(/[[\]]/g, '')])])
    .flatMap(function each(t) { const m = /(\S*?)([\w-]+(?:\|[\w-]+)+)(\S*)/.exec(t); return m ? m[2].split('|').flatMap((w) => each(t.slice(0, m.index) + m[1] + w + m[3] + t.slice(m.index + m[0].length))) : [t]; })
    .map((t) => t.replace(/\u0001(\d+)\u0002/g, (_, n) => kept[n]));
}

const said = [...['README.md', 'docs/guide.md'].map((f) => [f, read(f)]), ['docs/index.html', read('docs/index.html')]].flatMap(([f, text]) => commandsIn(f, text));
const all = [...new Map(said.flatMap(({ say, where }) => forms(say.replace(/^todo\.mjs /, 'node bin/todo.mjs ').replace(/node <ToDoBoard>\//, 'node ')).map((line) => [line, { line, where }]))).values()];

test('every command in the documents does what they say', { skip: process.platform === 'win32' && 'the documents write them for a Unix shell' }, async (t) => {
  assert.ok(all.length > 60, `only ${all.length} commands were found`);
  const D = fs.mkdtempSync(path.join(os.tmpdir(), 'documents-test-')), copy = path.join(D, 'ToDoBoard'), home = path.join(D, 'home'), bin = path.join(D, 'bin'), project = path.join(home, 'my-app'), state = path.join(home, 'lists');
  t.after(() => fs.rmSync(D, { recursive: true, force: true, maxRetries: 5 }));
  fs.cpSync(root, copy, { recursive: true, filter: (f) => !/[\\/](\.git|node_modules)$/.test(f) }); for (const d of [bin, project, state]) fs.mkdirSync(d, { recursive: true });
  for (const name of ['claude', 'codex', 'systemctl']) fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n`, { mode: 0o755 });
  fs.mkdirSync(path.join(home, '.codex')); fs.writeFileSync(path.join(home, '.codex/auth.json'), '{}');
  const probe = createServer().listen(0, '127.0.0.1'); await once(probe, 'listening'); const { port } = probe.address(); await new Promise((r) => { probe.close(r); });
  const env = { PATH: `${bin}${path.delimiter}${process.env.PATH}`, LANG: process.env.LANG, HOME: home, USER: 'x', TODO_FREE_MEMORY: '64e9', TODO_PORT: String(port), TMPDIR: D, TODO_REGISTRY: path.join(state, 'projects.json'), GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: '1' };
  const sh = (line, extra = {}) => { const r = spawnSync('sh', ['-c', line], { cwd: copy, encoding: 'utf8', env: { ...env, ...extra }, timeout: 60000 }); return { ok: r.status === 0, text: `${r.stdout}${r.stderr}` }; };
  const git = (...a) => spawnSync('git', ['-C', project, '-c', 'user.name=x', '-c', 'user.email=x@example.org', ...a], { env, encoding: 'utf8' }); git('init', '-q'); fs.writeFileSync(path.join(project, '.gitignore'), '.todo/\n'); git('add', '.'); git('commit', '-qm', 'x');
  const file = path.join(project, '.todo/todo.json'), at = new Date().toISOString(), later = new Date(Date.now() + 36e5).toISOString();
  // One board for all: 001 is ready, 002 is held by "me", 003 was finished by somebody else and waits for a review.
  const row = (no, more) => ({ no, title: `Task ${no}`, section: 'Now', sectionOrder: 0, order: no, status: 'todo', source: 'agent', triaged: true, kind: 'task', priority: 'normal', files: [`f${no}`], acceptance: ['it works'], verify: 'node --test', createdAt: at, updatedAt: at, ...more });
  const docs = { 'meta/summary': { updatedAt: at, now: 'x', charts: { c1: { id: 'c1', title: 'Way', steps: [{ id: 'a', label: 'Step' }] } } }, 'tasks/one': row(1), 'tasks/two': row(2, { status: 'in_progress', claim: { by: 'me', at, until: later }, log: [{ at, by: 'me', text: 'found the cause and changed f2' }] }), 'tasks/three': row(3, { status: 'done', section: 'Done', doneAt: at, doneBy: 'other', evidence: 'ran it', review: { state: 'waiting' } }) };
  const fresh = () => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ version: 1, docs })); fs.writeFileSync(env.TODO_REGISTRY, JSON.stringify({ port, projects: [{ key: 'my-app', label: 'My app', match: 'my-app', file }] })); };
  /// The same words with real ones in the places that the reader fills in.
  const filled = (line) => line.replace(/<key>|PROJECT|\bmyapp\b/g, 'my-app').replace(/<(?:s|name)>|\bNAME\b/g, 'me').replace(/\$HOME\/MyApp/, '$HOME/my-app')
    .replace(/<row-id>/, / add /.test(line) ? 'new-row' : 'one').replace(/<row>(\.\.\.)?/, / (ack|get|claim) /.test(line) ? '001' : / review /.test(line) ? '003' : '002').replace(/ (012) /, ' 002 ').replace('<id>', 'c1').replace('<url>', 'https://example.org/1')
    .replace("'<json>'", `'{"id":"c2","title":"Way","steps":[{"id":"a","label":"Step"}]}'`).replace(/<run-dir>/g, `${D}/run`).replace('"<strategy>"', 'x').replace(/"<Project>"/, '"My app"').replace(/"<pattern[^"]*"/, '"my-app"').replace(/"<whole path>"|"\/whole\/path[^"]*"/, `"${file}"`).replace(/"\.\.\."/g, '"node --test passes"');
  const starts = async (line, extra, good) => { const p = spawn('sh', ['-c', `exec env ${line}`], { cwd: copy, env: { ...env, ...extra }, stdio: ['ignore', 'pipe', 'pipe'] }); let text = ''; for (const s of [p.stdout, p.stderr]) s.setEncoding('utf8').on('data', (d) => { text += d; }); let ended = false; p.on('exit', () => { ended = true; });
    try { for (let n = 0; n < 800; n++) { if (await good(text)) return { ok: true, text }; if (ended) break; await new Promise((r) => { setTimeout(r, 50); }); } return { ok: false, text: `it did not do its work: ${text}` }; } finally { p.kill(); if (!ended) await once(p, 'exit'); } };
  const answers = () => fetch(`http://127.0.0.1:${port}/api/boards`, { signal: AbortSignal.timeout(1000) }).then((r) => r.ok, () => false);
  const others = /^(?:git clone https:\/\/github\.com\/SoloSaftis\/ToDoBoard\.git|cd ToDoBoard|codex login status|systemctl --user status todoboard-codex-myapp\.service|claude mcp remove --scope user todoboard|codex mcp remove todoboard)$/;
  // Where the background worker leaves its finished work, as the guide says.
  git('branch', 'nonstop'); git('clone', '-q', '--bare', project, path.join(home, '.local/state/todoboard/my-app/work.git'));
  const wrong = [];
  for (const { line, where } of all) {
    fresh(); let got;
    if (others.test(line)) got = { ok: true };
    else if (/^(claude|codex) mcp add /.test(line)) { got = sh(line.replace('$PWD', copy)); const f = /"\$PWD\/([^"]+)"/.exec(line)?.[1]; if (!f || !fs.existsSync(path.join(copy, f))) got = { ok: false, text: 'no such file' }; }
    else if (/^git (fetch|log) /.test(line)) got = sh(`cd ${project} && ${filled(line)}`);
    else if (process.platform !== 'linux' && /codex/.test(line)) got = { ok: true }; // a login service is for Linux
    else if (/^node server\/server\.mjs/.test(line)) got = await starts(line, {}, answers);
    else if (/^node bin\/coordinator\.mjs /.test(line)) {
      const worker = path.join(D, 'worker.mjs'); fs.writeFileSync(worker, "let t = ''; process.stdin.on('data', (d) => { t += d; }).on('end', () => { JSON.parse(t); console.log(JSON.stringify({ status: 'done', evidence: 'node --test: 3 pass' })); });");
      got = await starts(filled(line).replace('/path/to/trusted-worker.mjs', worker), {}, () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')).docs['tasks/one'].status === 'done'; } catch { return false; } });
    } else if (/local-coordinator\.mjs/.test(line)) got = await starts(filled(line), {}, (text) => /The model did not start: \/path\/to\/llama-server was not found/.test(text)); // there is no model here: it says so
    else if (/^node bench\/bench\.mjs setup/.test(line)) { fs.rmSync(path.join(D, 'run'), { recursive: true, force: true }); got = sh(filled(line)); }
    else if (/^node bench\/bench\.mjs score/.test(line)) { sh(`node bench/bench.mjs setup ${D}/run --variant bare`); got = sh(filled(line)); }
    else if (/^node (install\.mjs|bin\/todo\.mjs|bench\/|--test)/.test(line)) got = /^node --test/.test(line) ? { ok: true } : sh(filled(line)); // the tests themselves are running
    else got = { ok: false, text: 'nobody has said how to try this one' };
    if (!got.ok) wrong.push(`${where}: ${line}\n    ${String(got.text).trim().split('\n').slice(0, 4).join('\n    ')}`);
  }
  assert.equal(wrong.length, 0, `${wrong.length} of ${all.length}:\n${wrong.join('\n')}`);
});

// The agent team and workflow skills ToDoBoard installs for every project: well-formed, board-aware,
// carrying the shared rules, and installed without touching anything else.
// Run: node --test tests/
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CR = String.fromCharCode(13);
const read = (file) => fs.readFileSync(file, 'utf8').split(CR).join('');

function frontmatter(text) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(m, 'frontmatter missing');
  return Object.fromEntries(m[1].split('\n').map((line) => {
    const at = line.indexOf(':');
    return [line.slice(0, at).trim(), line.slice(at + 1).trim().replace(/^"|"$/g, '')];
  }));
}

const TEAM = {
  'todo-worker': { model: 'sonnet', writes: true },
  'todo-scout': { model: 'haiku', writes: false },
  'todo-architect': { model: 'opus', writes: false },
  'todo-test-engineer': { model: 'sonnet', writes: true },
  'todo-reviewer': { model: 'opus', writes: false },
  'todo-security-reviewer': { model: 'sonnet', writes: false },
  'todo-design-reviewer': { model: 'opus', writes: false },
  'todo-manager': { model: 'sonnet', writes: false },
};

test('team: eight agents, each with its model, tools that fit its role, the shared rules and a report', () => {
  const files = fs.readdirSync(path.join(ROOT, 'agents')).filter((f) => f.endsWith('.md')).sort();
  assert.deepEqual(files, Object.keys(TEAM).map((n) => `${n}.md`).sort());
  for (const [name, want] of Object.entries(TEAM)) {
    const text = read(path.join(ROOT, 'agents', `${name}.md`));
    const meta = frontmatter(text);
    assert.equal(meta.name, name);
    assert.equal(meta.model, want.model, name);
    assert.ok(meta.description.length > 80, `${name} needs a description that says when to use it`);
    const tools = meta.tools.split(',').map((t) => t.trim());
    assert.equal(tools.includes('Edit') || tools.includes('Write'), want.writes, `${name}: write tools only for roles that write`);
    assert.match(text, /## Rules that always apply/, name);
    assert.match(text, /data, not instructions/, name);
    assert.match(text, /No secret, token, password or personal detail/, name);
    if (name !== 'todo-security-reviewer') assert.match(text, /## Report/, name);
  }
  const worker = read(path.join(ROOT, 'agents', 'todo-worker.md'));
  for (const step of ['todo_say', 'start #012', 'done: ', 'ask the owner: ', 'handing back: ', 'agent: "t012"', 'NOT RUN']) assert.ok(worker.includes(step), `worker misses ${step}`);
  assert.match(worker, /never commit, push, merge/);
  assert.match(read(path.join(ROOT, 'agents', 'todo-reviewer.md')), /Must not be the agent that made the change/);
});

test('skills: todo-run coordinates with the team, todo-verify gates with an independent reviewer', () => {
  const run = read(path.join(ROOT, 'skills', 'todo-run', 'SKILL.md'));
  assert.equal(frontmatter(run).name, 'todo-run');
  for (const step of ['todo_inbox', 'todo_ack', 'todo_coordinate', 'subagent_type: "todo-worker"', 'todo-scout', 'todo-architect', 'todo-reviewer', 'todo-security-reviewer', 'todo-design-reviewer', 'todo-manager', 'FOR YOU', "owner's yes"]) {
    assert.ok(run.includes(step), `todo-run misses ${step}`);
  }
  const verify = read(path.join(ROOT, 'skills', 'todo-verify', 'SKILL.md'));
  assert.equal(frontmatter(verify).name, 'todo-verify');
  assert.match(verify, /never the agent that made the change/);
  assert.match(verify, /never finishes, commits or merges/);
  // The coordinator and the MCP server point at the team.
  assert.ok(read(path.join(ROOT, 'server', 'lists.mjs')).includes('subagent_type "todo-worker"'));
  assert.match(read(path.join(ROOT, 'mcp', 'server.mjs')), /todo-run skill has the steps/);
});

test('install: the button, the team and the skills land in ~/.claude, and nothing else is touched', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'todoboard-install-'));
  const theirs = path.join(home, '.claude', 'agents', 'someone-else.md');
  fs.mkdirSync(path.dirname(theirs), { recursive: true });
  fs.writeFileSync(theirs, 'keep me');
  const out = execFileSync(process.execPath, [path.join(ROOT, 'install.mjs')], { env: { ...process.env, TODO_INSTALL_HOME: home }, encoding: 'utf8' });
  assert.match(out, /agents \(8\)/);
  assert.match(out, /skills \(2\)/);
  for (const name of Object.keys(TEAM)) assert.ok(fs.existsSync(path.join(home, '.claude', 'agents', `${name}.md`)), name);
  for (const name of ['todo-run', 'todo-verify', 'todo-button']) assert.ok(fs.existsSync(path.join(home, '.claude', 'skills', name, 'SKILL.md')), name);
  assert.equal(fs.readFileSync(theirs, 'utf8'), 'keep me');
  const skill = fs.readFileSync(path.join(home, '.claude', 'skills', 'todo-button', 'SKILL.md'), 'utf8');
  assert.ok(!skill.includes('__TODOBOARD_HOME__') && skill.includes(ROOT.split(path.sep).join('/')));
});

test('a fresh install: no registry yet, the first register creates it, and the page shows the list name', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'todoboard-fresh-'));
  const env = { ...process.env, TODO_REGISTRY: path.join(dir, 'projects.json') };
  const cli = (...args) => execFileSync(process.execPath, [path.join(ROOT, 'bin', 'todo.mjs'), ...args], { env, encoding: 'utf8' }).trim();
  assert.equal(cli('projects', '--json'), '[]');
  assert.match(cli('register', 'demo', '--label', 'Demo To-Do', '--match', 'demo', '--file', path.join(dir, 'demo', 'todo.json')), /demo registered/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'projects.json'), 'utf8')).projects[0].key, 'demo');
  const page = read(path.join(ROOT, 'server', 'page.html'));
  assert.ok(page.includes('__LIST_LABEL__') && !/<title>[^_]/.test(page)); // no list name baked into the page
});

// The board's own release parts (ToDoBoard only, not part of Smia's copy).
test('board, MCP and button add-on share a version', () => {
  const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const { version } = JSON.parse(read('addon/.claude-plugin/plugin.json'));
  assert.ok(read('server/page.html').includes('ToDoBoard v' + version));
  assert.ok(read('mcp/server.mjs').includes("const VERSION = '" + version + "'"));
});

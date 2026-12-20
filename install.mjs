#!/usr/bin/env node
// Installs (or updates), for every Claude session on this PC:
//   - the to-do button add-on: addon/ -> ~/.claude/skills/todo-button, with this folder's path filled in;
//   - the agent team: agents/todo-*.md -> ~/.claude/agents/ (todo-worker, todo-scout, todo-architect,
//     todo-test-engineer, todo-reviewer, todo-security-reviewer);
//   - the workflow skills: skills/<name>/SKILL.md -> ~/.claude/skills/<name>/ (todo-run, todo-verify).
// Only ToDoBoard's own files are written; other agents and skills are left alone.
// Usage: node install.mjs        (TODO_INSTALL_HOME=<folder> installs there instead of your home)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Codex-only setup does not install or change Claude integrations.
if (['--codex', '--codex-auto', '--remove-codex'].includes(process.argv[2])) {
  const { install } = await import('./bin/codex-service.mjs');
  try { install(...process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
  process.exit(process.exitCode ?? 0);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const home = here.split(path.sep).join('/');
const claude = path.join(process.env.TODO_INSTALL_HOME || os.homedir(), '.claude');

function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, fs.readFileSync(from, 'utf8').replaceAll('__TODOBOARD_HOME__', home));
}

const button = path.join(claude, 'skills', 'todo-button');
fs.mkdirSync(path.join(button, ".claude-plugin"), { recursive: true });
fs.copyFileSync(path.join(here, "addon/.claude-plugin/icon.png"), path.join(button, ".claude-plugin/icon.png"));
for (const file of ['SKILL.md', '.claude-plugin/plugin.json', 'hooks/hooks.json', 'hooks/register.tsx', 'hooks/todo.test.tsx']) {
  copy(path.join(here, 'addon', file), path.join(button, file));
}
console.log(`button add-on   -> ${button}`);

const agents = fs.readdirSync(path.join(here, 'agents')).filter((f) => /^todo-[a-z-]+\.md$/.test(f)).sort();
for (const file of agents) copy(path.join(here, 'agents', file), path.join(claude, 'agents', file));
console.log(`agents (${agents.length})      -> ${path.join(claude, 'agents')}: ${agents.map((f) => f.slice(0, -3)).join(', ')}`);

const skills = fs.readdirSync(path.join(here, 'skills')).filter((d) => /^todo-[a-z-]+$/.test(d) && fs.existsSync(path.join(here, 'skills', d, 'SKILL.md'))).sort();
for (const name of skills) copy(path.join(here, 'skills', name, 'SKILL.md'), path.join(claude, 'skills', name, 'SKILL.md'));
console.log(`skills (${skills.length})      -> ${path.join(claude, 'skills')}: ${skills.join(', ')}`);

console.log('\nThey load in new Claude sessions; open sessions pick up the button when their turn ends.');

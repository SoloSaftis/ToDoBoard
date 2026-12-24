#!/usr/bin/env node
// Installs (or updates), for every Claude session on this PC:
//   - the to-do button add-on: addon/ -> ~/.claude/skills/todo-button, with this folder's path filled in;
//   - the agent team: agents/todo-*.md -> ~/.claude/agents/ (todo-worker, todo-scout, todo-architect,
//     todo-test-engineer, todo-reviewer, todo-security-reviewer, todo-design-reviewer, todo-manager);
//   - the workflow skills: skills/<name>/SKILL.md -> ~/.claude/skills/<name>/ (todo-run, todo-verify).
// Only ToDoBoard's own files are written; other agents and skills are left alone.
// Usage: node install.mjs, and node install.mjs --uninstall to take them away again
//        (TODO_INSTALL_HOME=<folder> installs there instead of your home)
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

const uninstall = process.argv[2] === '--uninstall' && process.argv.length === 3;
if (process.argv.length > 2 && !uninstall) {
  console.log('Usage: node install.mjs                       the Claude button, agents and skills\n       node install.mjs --uninstall           takes them away again\n       node install.mjs --codex PROJECT       a Codex worker at login (also --codex-auto, --remove-codex)');
  process.exit(/^(-h|--help)$/.test(process.argv[2]) ? 0 : 1);
}

const here = path.dirname(fileURLToPath(import.meta.url));
const home = here.split(path.sep).join('/');
const claude = path.join(process.env.TODO_INSTALL_HOME || os.homedir(), '.claude');

// Everything that is ToDoBoard's there, and nothing else: [the file here, its place there].
const button = path.join(claude, 'skills', 'todo-button');
const agents = fs.readdirSync(path.join(here, 'agents')).filter((f) => /^todo-[a-z-]+\.md$/.test(f)).sort();
const skills = fs.readdirSync(path.join(here, 'skills')).filter((d) => /^todo-[a-z-]+$/.test(d) && fs.existsSync(path.join(here, 'skills', d, 'SKILL.md'))).sort();
const files = [
  ...['SKILL.md', '.claude-plugin/plugin.json', '.claude-plugin/icon.png', 'hooks/hooks.json', 'hooks/register.tsx', 'hooks/todo.test.tsx'].map((f) => [`addon/${f}`, path.join(button, f)]),
  ...agents.map((f) => [`agents/${f}`, path.join(claude, 'agents', f)]),
  ...skills.map((name) => [`skills/${name}/SKILL.md`, path.join(claude, 'skills', name, 'SKILL.md')]),
];

/// What is there itself, not what a link leads to. Below a file there is nothing.
const itself = (at) => { try { return fs.lstatSync(at, { throwIfNoEntry: false }); } catch { return undefined; } };
/// A link that leads out of .claude: what lies behind it is somebody else's, so nothing is written or removed there.
function leadsOut(to) {
  for (let at = to; at !== claude && at !== path.dirname(at); at = path.dirname(at)) {
    if (!itself(at)?.isSymbolicLink()) continue;
    let real; try { real = fs.realpathSync(at); } catch { return at; } // it leads nowhere
    if (!real.startsWith(fs.realpathSync(claude) + path.sep)) return at;
  }
  return null;
}
const stop = (text) => { console.error(text); process.exit(1); };
const isFolder = (at) => { try { return fs.statSync(at).isDirectory(); } catch { return false; } };

if (uninstall) {
  let gone = 0; const left = [];
  for (const [, to] of files) {
    if (!itself(to)) continue;
    if (leadsOut(path.dirname(to))) { left.push(`${to} (behind a link to another folder)`); continue; }
    if (fs.lstatSync(to).isDirectory()) { left.push(`${to} (a folder, where a file of ToDoBoard belongs)`); continue; }
    fs.unlinkSync(to); gone++;
    // Folders that are empty now go too; one with a file of somebody else's stays, and so do agents/ and skills/.
    for (let dir = path.dirname(to); path.dirname(dir) !== claude && !fs.readdirSync(dir).length; dir = path.dirname(dir)) fs.rmdirSync(dir);
  }
  console.log(`${gone} of ToDoBoard's ${files.length} files removed from ${claude}. Your boards, notes and settings stay where they are.${left.length ? `\n\nLeft alone, look at them yourself:\n${left.map((l) => `  ${l}`).join('\n')}` : ''}

If you added them, take away the board's tools too:
  claude mcp remove --scope user todoboard
  codex mcp remove todoboard
A Codex worker at login goes with: node install.mjs --remove-codex PROJECT
Then stop the page server and delete this folder.`);
  process.exit(0);
}

// Look at every place before anything is written.
for (const [, to] of files) {
  const link = leadsOut(to); if (link) stop(`${link} is a link that leads out of ${claude}, so ToDoBoard does not write there. Nothing is installed. Put a real folder or file there, or take the link away, and run this again.`);
  if (isFolder(to)) stop(`${to} is a folder, but a file of ToDoBoard belongs there. Nothing is installed. Move the folder away and run this again.`);
  for (let at = path.dirname(to); at !== path.dirname(claude); at = path.dirname(at)) if (fs.existsSync(at) && !isFolder(at)) stop(`${at} is a file, but a folder belongs there. Nothing is installed. Move the file away and run this again.`);
}
for (const [from, to] of files) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  if (to.endsWith('.png')) fs.copyFileSync(path.join(here, from), to);
  else fs.writeFileSync(to, fs.readFileSync(path.join(here, from), 'utf8').replaceAll("'__TODOBOARD_HOME__'", () => JSON.stringify(home)).replaceAll('__TODOBOARD_HOME__', () => home));
}
console.log(`button add-on   -> ${button}`);
console.log(`agents (${agents.length})      -> ${path.join(claude, 'agents')}: ${agents.map((f) => f.slice(0, -3)).join(', ')}`);
console.log(`skills (${skills.length})      -> ${path.join(claude, 'skills')}: ${skills.join(', ')}`);
// What this program has besides, at sign-in.
await (await import('./server/program.mjs')).installed?.(process.env.TODO_INSTALL_HOME);

console.log('\nThey load in new Claude sessions; open sessions pick up the button when their turn ends.');

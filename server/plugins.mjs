// What Smia's Plugins page shows and changes: tools of a board, and the plugins and MCP servers of the
// agent programs on this computer. Everything here is the owner's own click.
import { execFile } from 'node:child_process';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { programEnv, programOf, startOf } from './settings.mjs';
import { promisify } from 'node:util';
import { findList, now, transact } from './store.mjs';
import { NEEDS } from './knowledge.mjs';
import { checkTool, findTools, recordOf } from './tools.mjs';

const start = promisify(execFile), run = (program, args, options) => { const [first, ...more] = startOf(program); return start(first, [...more, ...args], options); };
/// Several pages or clicks at once share one look.
const shared = (fn) => { let now = null; return () => (now ??= fn().finally(() => { now = null; })); };
const env = programEnv, SELF = fileURLToPath(new URL('../mcp/server.mjs', import.meta.url));
const ask = async (program, args) => JSON.parse((await run(program, args, { env: env(), timeout: 20000, maxBuffer: 8e6, cwd: os.homedir() })).stdout);
const text = (v, n = 200) => String(v ?? '').slice(0, n);
export const needs = () => Object.entries(NEEDS).map(([need, n]) => ({ need, what: n.what }));

/// Plugins of Claude Code and MCP servers of Codex. A program that is not here gives null.
export const installed = shared(async () => {
  const [claude, codex] = await Promise.all([ask(programOf('claude'), ['plugin', 'list', '--json']).catch(() => null), ask(programOf('codex'), ['mcp', 'list', '--json']).catch(() => null)]);
  // Only names and states: an MCP server's settings can hold keys.
  return { claude: claude?.map((p) => ({ id: text(p.id), version: text(p.version, 40), enabled: p.enabled === true, from: text(p.scope, 20), change: p.scope === 'user' && !/@(builtin|skills-dir)$/.test(p.id) })) ?? null,
    codex: codex?.map((p) => ({ id: text(p.name), enabled: p.enabled === true })) ?? null };
});

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,60}$/;
/// The MCP servers the owner added to Claude Code and Codex. Keys and passwords in them are never sent on.
export const mcpServers = shared(async () => {
  let claude = null; try { claude = JSON.parse(fs.readFileSync(path.join(os.homedir(), '.claude.json'), 'utf8')).mcpServers ?? {}; } catch { /* no Claude Code */ }
  const codex = await ask(programOf('codex'), ['mcp', 'list', '--json']).catch(() => null);
  // Only the program and, for the usual starters, what they start: any other argument can be a password.
  const line = (t) => {
    if (t?.url) try { return new URL(t.url).origin; } catch { return ''; }
    const command = text(t?.command, 160), rest = (t?.args ?? []).filter((a) => !/^(-y|--yes|--)$/.test(a)), first = String(rest[0] ?? '');
    return /^(npx|bunx|uvx|pipx|node|bun|deno|python3?|docker|podman)(\.exe|\.cmd)?$/i.test(path.basename(command)) && !/[=:]\/\/|=|^-/.test(first) ? text(`${command} ${first}`.trim(), 200) : command;
  };
  return { self: SELF, claude: claude && Object.entries(claude).map(([name, t]) => ({ name, what: line(t), on: true, board: (t.args ?? []).some((a) => /mcp[\\/]server\.mjs$/.test(a)) })),
    codex: codex?.map((c) => ({ name: text(c.name, 80), what: line(c.transport), on: c.enabled === true, board: (c.transport?.args ?? []).some((a) => /mcp[\\/]server\.mjs$/.test(a)) })) ?? null };
});
/// "a 'b c' d" as a list. No shell is ever involved.
export const words = (line) => [...String(line).matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
export async function changeMcp({ action, where, name, line }) {
  if (!['claude', 'codex'].includes(where)) throw new Error('claude or codex');
  if (!NAME.test(name ?? '')) throw new Error('A name of letters, numbers and dashes');
  const program = programOf(where), go = (args) => run(program, args, { env: env(), timeout: 30000, cwd: os.homedir() }).catch((e) => { throw new Error(text(String(e.stderr || e.message).trim().split('\n').at(-1), 300)); });
  if (action === 'remove') await go(where === 'claude' ? ['mcp', 'remove', '-s', 'user', name] : ['mcp', 'remove', name]);
  else if (action === 'add') {
    const parts = line === 'board' ? [process.execPath, SELF] : words(line);
    if (!parts.length) throw new Error('Give an address (https://...) or the command that starts it');
    const now = (await mcpServers())[where]; if (now?.some((s) => s.name === name)) throw new Error('There is one with that name already');
    if (parts.length === 1 && /^https:\/\/|^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(parts[0])) await go(where === 'claude' ? ['mcp', 'add', '-s', 'user', '-t', 'http', name, parts[0]] : ['mcp', 'add', name, '--url', parts[0]]);
    else if (/^\w+:\/\//.test(parts[0]) || parts[0].startsWith('-')) throw new Error('Give an https:// address or a command');
    else await go(where === 'claude' ? ['mcp', 'add', '-s', 'user', name, '--', ...parts] : ['mcp', 'add', name, '--', ...parts]);
  } else throw new Error('add or remove');
  return mcpServers();
}

export async function changePlugins({ action, board, need, query, name, id, on }, options = {}) {
  if (action === 'find') return { tools: (await findTools({ need, query }, options)).slice(0, 12).map((t) => ({ name: t.name, title: t.title, description: t.description, repo: t.repo, verdict: t.verdict, why: t.why })) };
  if (action === 'add') {
    const { file } = findList(board), tool = await checkTool(String(name ?? ''), options);
    if (!tool) throw new Error('That tool is no longer listed');
    if (tool.verdict === 'no') throw new Error(`This tool cannot be used: ${tool.why.join('; ')}`);
    transact(file, (data) => {
      const tools = (data.docs['meta/summary'] ??= {}).tools ??= {};
      tools[tool.name] = { ...recordOf(tool, null, { by: 'you', reason: '', at: now() }), checkedAt: now(), status: 'allowed', decidedBy: 'owner', decidedAt: now() };
    });
    return { added: tool.name };
  }
  if (action === 'switch') {
    const known = (await installed()).claude?.find((p) => p.id === id);
    if (!known?.change) throw new Error('This plugin is managed by Claude itself');
    await run(programOf('claude'), ['plugin', on ? 'enable' : 'disable', known.id], { env: env(), timeout: 30000, cwd: os.homedir() });
    return installed();
  }
  throw new Error('Unknown action');
}

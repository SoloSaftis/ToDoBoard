// The chat in Smia: the owner talks to Claude Code, Codex or the local AI about one project. Their own
// signed-in programs run in the project's folder; two modes, "look" (may read the project and use the
// board) and "work" (may change files, held by that program's own safety checks).
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { modelFolder } from './aiservice.mjs';
import { contextText } from './context.mjs';
import { listLines, rowsOf } from './lists.mjs';
import { findList, now } from './store.mjs';
import { projectSystems } from './systems.mjs';
import { projectFolder } from './toolservice.mjs';
import { programEnv, programOf, startOf, settings, writeJson } from './settings.mjs';

const MCP = fileURLToPath(new URL('../mcp/server.mjs', import.meta.url));
const LOCAL = fileURLToPath(new URL('../bin/local-coordinator.mjs', import.meta.url));
const ID = /^[a-f0-9]{16}$/, MAX_CHATS = 100, MAX_TEXT = 200000, MAX_BUSY = 4;
const cut = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const chatFolder = () => process.env.TODO_CHATS || path.join(path.dirname(modelFolder()), 'chats');

/// What one line of a program's output adds: { session, text, whole, step, error }.
export function readEvent(engine, line) {
  let e; try { e = JSON.parse(line); } catch { return null; }
  if (!e || typeof e !== 'object') return null;
  if (engine === 'local') return e;
  if (engine === 'claude') {
    if (e.parent_tool_use_id) return null; // a helper of its own
    if (e.type === 'system' && e.subtype === 'init') return { session: e.session_id };
    if (e.type === 'stream_event' && e.event?.delta?.type === 'text_delta') return { text: e.event.delta.text };
    if (e.type === 'stream_event' && e.event?.type === 'content_block_start' && e.event.content_block?.type === 'text') return { gap: true };
    if (e.type === 'assistant') {
      const steps = (e.message?.content ?? []).filter((c) => c.type === 'tool_use').map((c) => cut(`${c.name.replace(/^mcp__(.+?)__/, '$1: ')} ${c.input?.description ?? c.input?.file_path ?? c.input?.command ?? c.input?.pattern ?? c.input?.query ?? c.input?.title ?? c.input?.row ?? ''}`, 160));
      return steps.length ? { steps } : null;
    }
    if (e.type === 'result' && (e.is_error || e.subtype !== 'success')) return { error: cut(e.result || e.errors?.join('; ') || e.subtype, 600) };
    return null;
  }
  if (e.type === 'thread.started') return { session: e.thread_id };
  if (e.type === 'turn.failed' || e.type === 'error') return { error: cut(e.error?.message ?? e.message, 600) };
  const item = e.item ?? {};
  if (e.type === 'item.completed' && item.type === 'agent_message') return { gap: true, text: item.text };
  if (e.type === 'item.started' && item.type === 'command_execution') return { steps: [cut(item.command, 160)] };
  if (e.type === 'item.started' && item.type === 'mcp_tool_call') return { steps: [cut(`${item.server}: ${item.tool}`, 160)] };
  if (e.type === 'item.completed' && item.type === 'file_change') return { steps: (item.changes ?? []).map((c) => cut(`Changed ${c.path}`, 160)) };
  return null;
}

/// Program and arguments for one message. The message itself always goes in over stdin.
export function commandFor(chat, key, { context = '', systems = [] } = {}) {
  const s = settings(), look = chat.mode !== 'work', about = `The owner of this project talks to you in the chat of Smia, the window around the project's ToDoBoard. Use plain words and short answers. The board's tools (todo_...) show and change its tasks; use them when the talk is about work to do.${systems.length ? ` The project has a list for each system (${systems.join(', ')}), and todo_list shows only one unless you pass system:"all". The owner means all of them unless they name one.` : ''} ${look ? 'You may read, not change files; offer to do so when the owner switches this chat to "Work".' : 'You may change this project\'s files. Ask before anything public or irreversible.'}${context ? `\n\n${context}` : ''}`;
  const board = { command: process.execPath, args: [MCP], env: { TODO_PROJECT: key, ...(look ? { TODO_LOOK_ONLY: '1' } : {}), ...Object.fromEntries(['TODO_REGISTRY', 'TODO_PORT'].filter((k) => process.env[k]).map((k) => [k, process.env[k]])) } };
  if (chat.engine === 'claude') return { program: programOf('claude'), prefix: '', args: ['-p', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    '--mcp-config', JSON.stringify({ mcpServers: { smia_board: board } }), '--append-system-prompt', about,
    // Reading only, inside the project: no other tool is offered, and neither the owner's nor the
    // project's own settings and hooks count.
    ...(look ? ['--restricted', '--strict-mcp-config', '--tools', 'Read,Glob,Grep', '--allowedTools', 'Read,Glob,Grep,mcp__smia_board', '--permission-mode', 'dontAsk'] : ['--allowedTools', 'mcp__smia_board', '--permission-mode', 'auto']),
    ...(chat.model ? ['--model', chat.model] : []), ...(chat.effort ? ['--effort', chat.effort] : []), ...(chat.session ? ['--resume', chat.session] : [])] };
  if (chat.engine === 'codex') return { program: programOf('codex'), prefix: chat.session ? '' : `${about}\n\nThe owner says:\n`, args: ['exec', ...(chat.session ? ['resume', chat.session] : []), '--json', '--skip-git-repo-check', ...(look ? ['--ignore-user-config'] : []),
    '-c', `sandbox_mode="${look ? 'read-only' : 'workspace-write'}"`, '-c', 'approval_policy="never"',
    '-c', `mcp_servers.smia_board={command=${JSON.stringify(board.command)},args=[${JSON.stringify(MCP)}],env={${Object.entries(board.env).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(',')}},tool_timeout_sec=130,default_tools_approval_mode="approve"}`,
    ...(chat.model ? ['-m', chat.model] : []), ...(chat.effort ? ['-c', `model_reasoning_effort="${chat.effort}"`] : []), '-'] };
  return { program: process.execPath, args: [LOCAL, '--chat'], prefix: '' };
}

/// The last messages that fit the small model: newest first in, starting with one of the owner's.
export function fitting(messages, room = 9000) {
  const out = [];
  for (const m of [...messages].reverse()) { const content = m.text.slice(0, 4000); if (!content) continue; room -= content.length; if (room < 0 && out.length) break; out.unshift({ role: m.by === 'you' ? 'user' : 'assistant', content }); }
  while (out[0]?.role === 'assistant') out.shift();
  return out;
}
const LOST = /no conversation found|session (id )?.*not found|thread.*not found|no (rollout|session|thread)/i;

export class Chats {
  #busy = new Map(); #index = new Map(); #ai; #rev = 0; #closing = false;
  constructor(ai, { command = commandFor, grace = 2000 } = {}) { this.#ai = ai; this.command = command; this.grace = grace; }
  #file(key, id) { if (typeof id !== 'string' || !ID.test(id)) throw new Error('No such chat'); return path.join(chatFolder(), key.replace(/[^\w.-]/g, '_'), `${id}.json`); }
  #read(key, id) { const file = this.#file(key, id), live = this.#busy.get(id); if (live?.key === key && live.chat) return live.chat; let c; try { c = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new Error('No such chat'); }
    // An earlier project can have had the same name.
    if (c.list && c.list !== findList(key).file) throw new Error('No such chat'); return c; }
  list(key) {
    const dir = path.dirname(this.#file(key, '0'.repeat(16))); let names = []; try { names = fs.readdirSync(dir); } catch { /* none yet */ }
    return names.filter((n) => ID.test(n.replace(/\.json$/, ''))).flatMap((n) => { try {
      const id = n.slice(0, 16), file = path.join(dir, n), time = fs.statSync(file).mtimeMs; let known = this.#index.get(file);
      if (known?.time !== time || known.list !== findList(key).file) { const c = this.#read(key, id); known = { list: findList(key).file, time, title: c.title, engine: c.engine, at: c.at }; this.#index.set(file, known); }
      return [{ id, title: known.title, engine: known.engine, at: known.at, busy: this.#busy.has(id) }];
    } catch { return []; } }).sort((a, b) => (a.at < b.at ? 1 : -1));
  }
  /// Changes whenever the chat does, so a page only fetches what is new.
  rev(key, id) { const live = this.#busy.get(id); if (live) return `b${live.rev}`; try { return `s${fs.statSync(this.#file(key, id)).mtimeMs}`; } catch { return ''; } }
  get(key, id) { const c = this.#read(key, id); return { ...c, busy: this.#busy.has(id), rev: this.rev(key, id) }; }

  async change(key, { action, id, text, engine, model, effort, mode }) {
    if (action === 'stop' || action === 'remove') {
      const file = this.#file(key, id), live = this.#busy.get(id); live?.stop(action === 'remove');
      if (action === 'remove') { fs.rmSync(file, { force: true }); this.#index.delete(file); }
      return {};
    }
    if (action !== 'send') throw new Error('send, stop or remove');
    if (this.#closing) throw new Error('The server is stopping');
    text = typeof text === 'string' ? text.trim() : '';
    if (!text || text.length > 50000) throw new Error('Write a message of at most 50,000 characters');
    const s = settings(); let chat;
    if (id !== undefined) { chat = structuredClone(this.#read(key, id)); if (chat.messages.length >= 400) throw new Error('This chat is long. Start a new one'); }
    else {
      engine ??= s.chatEngine; if (!['claude', 'codex', 'local'].includes(engine)) throw new Error('claude, codex or local');
      const old = this.list(key); if (old.length >= MAX_CHATS) throw new Error(`There are ${MAX_CHATS} chats already; remove some`);
      chat = { id: crypto.randomBytes(8).toString('hex'), title: cut(text, 60), engine, mode: s.chatMode, model: engine === 'claude' ? s.claudeModel : engine === 'codex' ? s.codexModel : '', effort: s.chatEffort, session: '', list: findList(key).file, messages: [] };
    }
    if (mode !== undefined) { if (!['look', 'work'].includes(mode)) throw new Error('look or work'); chat.mode = mode; }
    if (effort !== undefined) { if (!['', 'low', 'medium', 'high'].includes(effort)) throw new Error('low, medium or high'); chat.effort = effort; }
    if (model !== undefined) { if (typeof model !== 'string' || (model && !/^[A-Za-z0-9][A-Za-z0-9._:/[\]-]{0,80}$/.test(model))) throw new Error('That is not a model name'); chat.model = model; }
    if (this.#busy.has(chat.id)) throw new Error('It is still answering');
    if (this.#busy.size >= MAX_BUSY) throw new Error(`${MAX_BUSY} chats are answering now; wait for one`);
    // From here the place is taken, so a second message at the same moment is refused.
    const answer = { by: chat.engine, text: '', steps: [], at: now() }, live = { key, chat, answer, rev: ++this.#rev, stopped: false, gone: false, stop: (forget) => { live.stopped = true; live.gone ||= forget === true; live.kill?.(); } };
    live.done = new Promise((r) => { live.finish = r; });
    chat.messages.push({ by: 'you', text, at: now() }, answer); chat.at = answer.at; this.#busy.set(chat.id, live);
    try {
      this.#save(live);
      await this.#run(live, text);
    } catch (e) { answer.error ??= String(e.message).slice(0, 400); this.#end(live); }
    return { id: chat.id };
  }
  #save(live) { if (!live.gone) try { writeJson(this.#file(live.key, live.chat.id), live.chat); } catch (e) { console.error('chat not saved:', e.code ?? e.message); } }
  #end(live) {
    if (this.#busy.get(live.chat.id) !== live) return;
    clearTimeout(live.hard); clearTimeout(live.late); clearInterval(live.saver);
    live.answer.text = live.answer.text.trim(); if (live.stopped) { live.answer.stopped = true; delete live.answer.error; }
    this.#busy.delete(live.chat.id); this.#save(live); live.finish();
  }

  async #run(live, text, again = false) {
    const { chat, answer, key } = live, { file } = findList(key), root = path.basename(path.dirname(file)) === '.todo' ? path.dirname(path.dirname(file)) : path.dirname(file), own = path.basename(path.dirname(file)) === '.todo', cwd = own ? root : projectFolder(file) ?? root; // never a bigger repository around the project
    if (!fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`The project's folder is not there: ${cwd}`);
    const { data } = rowsOf(key), systems = projectSystems(data); let context = ''; try { context = contextText(key); } catch { /* none */ }
    const { program, args, prefix } = this.command(chat, key, { context, systems }), local = chat.engine === 'local';
    const env = local ? await this.#ai.environment() : programEnv();
    if (live.stopped) return this.#end(live);
    const before = chat.messages.slice(0, -2), input = local ? JSON.stringify({ about: `${listLines(key).join('\n').slice(0, 5000)}\n${context.slice(0, 2000)}`, messages: fitting(chat.messages.slice(0, -1)) })
      : prefix + (again && before.length ? `(Your earlier session is gone. What was said before:\n${fitting(before, 20000).map((m) => `${m.role === 'user' ? 'Owner' : 'You'}: ${m.content}`).join('\n')})\n\n` : '') + text;
    const [first, ...more] = startOf(program, { env }), child = spawn(first, [...more, ...args], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' });
    let buffer = '', err = '', over = false; const started = Boolean(chat.session);
    const signal = (name) => { try { if (process.platform !== 'win32') process.kill(-child.pid, name); else if (child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }).on('error', () => child.kill()); } catch { /* it ended */ } };
    live.kill = () => { signal('SIGTERM'); clearTimeout(live.hard); live.hard = setTimeout(() => { signal('SIGKILL'); finish(null); }, 3000); };
    live.saver = setInterval(() => { if (live.saved !== live.rev) { live.saved = live.rev; this.#save(live); } }, 3000);
    const add = (line) => {
      let e = null; try { e = readEvent(chat.engine, line); } catch { /* a line of another shape */ } if (!e) return; live.rev = ++this.#rev;
      if (e.session && e.session !== chat.session) { chat.session = e.session; this.#save(live); }
      if (e.gap && answer.text && !answer.text.endsWith('\n\n')) answer.text += '\n\n';
      if (e.text) answer.text = (answer.text + e.text).slice(0, MAX_TEXT);
      if (e.steps) answer.steps = [...answer.steps, ...e.steps].slice(-60);
      if (e.error) answer.error = e.error;
    };
    const finish = (code, sign) => {
      if (over) return; over = true; if (live.stopped && process.platform !== 'win32') signal('SIGKILL'); clearInterval(live.saver); // no helper works on after Stop clearTimeout(live.late); child.stdout.destroy(); child.stderr.destroy();
      if (buffer) add(buffer);
      const why = cut(err.trim().split('\n').at(-1), 400);
      if (!live.stopped && started && !again && !answer.text && !answer.steps.length && LOST.test(`${answer.error ?? ''} ${err}`)) { chat.session = ''; delete answer.error; this.#run(live, text, true).catch((e) => { answer.error = String(e.message).slice(0, 400); this.#end(live); }); return; }
      if (!live.stopped && !answer.error) {
        if (code === 'ENOENT') answer.error = `${chat.engine === 'codex' ? 'Codex' : chat.engine === 'claude' ? 'Claude Code' : 'Node'} was not found on this computer. See Settings, Engines.`;
        else if (code !== 0) answer.error = why || `It ended too early (${sign || code}). The answer may not be complete.`;
        else if (!answer.text) answer.error = why || 'It ended without an answer';
      }
      this.#end(live);
    };
    child.stdout.setEncoding('utf8').on('data', (d) => { buffer += d; const lines = buffer.split('\n'); buffer = lines.pop().slice(-5e6); lines.forEach(add); });
    child.stderr.setEncoding('utf8').on('data', (d) => { err = (err + d).slice(-2000); });
    child.stdin.on('error', () => {});
    child.on('error', (e) => finish(e.code)); child.on('close', finish);
    // A helper it left behind can keep the output open long after it ended.
    child.on('exit', (code, sign) => { live.late = setTimeout(() => finish(code, sign), this.grace); });
    child.stdin.end(input);
  }
  /// Everything said so far is saved before the server goes.
  async stopAll() { this.#closing = true; const all = [...this.#busy.values()]; for (const l of all) { l.stop(); l.answer.stopped = true; this.#save(l); } await Promise.all(all.map((l) => l.done)); }
}

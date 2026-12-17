#!/usr/bin/env node
// Command-line access to the to-do lists on this PC, for a coordinating Claude session
// (and for you). It writes the same file the page reads, so an open page updates within
// two seconds. The MCP server (mcp/server.mjs) offers the same work as tools.
//
//   node bin/todo.mjs projects [--json] [--cwd <folder>]     lists for a folder (all when none matches)
//   node bin/todo.mjs register <key> --label "X To-Do" --match "<folder name pattern>" --file "<project's own todo.json>"
//   node bin/todo.mjs <key> list [--section Now] [--owner] [--all]   open rows, one line each (--all: finished too)
//   node bin/todo.mjs <key> search "words" [--section Now] [--all]
//   node bin/todo.mjs <key> inbox [--json]                   what the owner did on the page
//   node bin/todo.mjs <key> ack <row> [--only new,answer,note,action,moved]   mark that row's inbox items handled
//   node bin/todo.mjs <key> done <row>... [--version 1.4.0] [--note "..."]   finish rows in one write (at a release): status done, section Done, doneAt
//   node bin/todo.mjs <key> next --by <session> [--claim] [--effort low|medium|high]    the best ready row, in full
//   node bin/todo.mjs <key> get <row>                        a row as a card (--json: raw)
//   node bin/todo.mjs <key> claim <row> --by <session> [--note "..."] [--minutes 30]
//   node bin/todo.mjs <key> release <row> --by <session> --note "where it stands"
//   node bin/todo.mjs <key> log <row> --by <session> "what was done or found"
//   node bin/todo.mjs <key> finish <row> --by <session> --evidence "what was run and what it showed" [--pr-url <url>]
//   node bin/todo.mjs <key> ask <row> --by <session> --question "..." [--options "A|B"] [--recommended A] [--why "..."] [--blocking]
//   node bin/todo.mjs <key> coordinate [--max 4] [--since <iso>] [--no-cleanup]   the top chat's report and one brief per ready row
//   node bin/todo.mjs <key> add <row-id> '<json>'            new row; gets no, place, createdAt, updatedAt
//   node bin/todo.mjs <key> update <row | meta/summary> '<json>'   merge; sets updatedAt (status done: use finish, or --force)
//   node bin/todo.mjs <key> delete <row-id>
// <row> is a number ("012") or an id. A json argument that starts with @ is read from that file.
import fs from 'node:fs';
import path from 'node:path';
import {
  ACK_KINDS, ackRow, addRow, askRow, cardOf, coordinate, inboxItems, markDone, claimRow, deleteRow, finishRow, getDoc, inboxLines, listLines, searchLines, numberOf, pad,
  projectsFor, readyRows, releaseRow, rowsOf, updateRow,
} from '../server/lists.mjs';
import { REGISTRY, config, load, now, save, write } from '../server/store.mjs';

const args = process.argv.slice(2);
const SWITCHES = new Set(['--codex', '--json', '--owner', '--all', '--claim', '--blocking', '--force', '--no-cleanup']); // flags that take no value
// Words that are not flags or flag values, in order: key, command, target, then the JSON or log text.
// A lone "--" ends the flags: everything after it is text, even when it starts with "--".
const end = args.indexOf('--');
const flags = end >= 0 ? args.slice(0, end) : args;
const positional = flags.filter((a, i) => !a.startsWith('--') && !(i > 0 && flags[i - 1].startsWith('--') && !SWITCHES.has(flags[i - 1])))
  .concat(end >= 0 ? args.slice(end + 1) : []);
const [key, command, target, raw] = positional;
const flag = (name) => flags.includes(`--${name}`);
const value = (name) => { const i = flags.indexOf(`--${name}`); return i >= 0 ? flags[i + 1] : undefined; };
const USAGE = 'Usage: todo.mjs projects | register <key> ... | <key> list|search|inbox|ack|done|next|coordinate|get|claim|release|log|finish|ask|add|update|delete ...';

function body() {
  if (!raw) throw new Error('Missing JSON');
  return JSON.parse(raw.startsWith('@') ? fs.readFileSync(raw.slice(1), 'utf8') : raw);
}

function by() {
  const name = value('by');
  if (!name) throw new Error(`${command} needs --by <session name>`);
  return name;
}

function register() {
  const name = command;
  const label = value('label');
  const match = value('match');
  const file = value('file');
  if (!/^[a-z0-9-]{2,40}$/.test(name ?? '') || !label || !match || !file || !path.isAbsolute(file)) {
    throw new Error('Usage: todo.mjs register <key> --label "..." --match "..." --file "<absolute path to the project\'s own todo.json>"');
  }
  new RegExp(match); // throws on a bad pattern
  const registry = config();
  const entry = { key: name, label, match, file: file.split(path.sep).join('/') };
  const at = registry.projects.findIndex((p) => p.key === name);
  if (at >= 0) registry.projects[at] = entry; else registry.projects.push(entry);
  save(REGISTRY, registry);
  if (!load(entry.file).docs['meta/summary']) {
    write(entry.file, 'set', 'meta/summary', { updatedAt: now(), now: 'New list.', run: { active: false } });
  }
  console.log(`${name} registered: http://127.0.0.1:${registry.port}/${name}`);
}

function next() {
  const me = by();
  const effort = flag('effort') ? value('effort') ?? '' : undefined;
  const ready = readyRows(rowsOf(key).rows, me, Date.now(), effort);
  if (!ready.length) return 'Nothing is ready.';
  if (flag('claim')) claimRow(key, ready[0].id, me, { effort });
  const { rows } = rowsOf(key);
  return cardOf(rows.find((r) => r.id === ready[0].id), rows);
}

try {
  if (key === 'projects') {
    const out = projectsFor(value('cwd') ?? '');
    if (flag('json')) console.log(JSON.stringify(out));
    else for (const p of out) console.log(`${p.key.padEnd(12)} ${p.isLocal ? 'local ' : 'online'} ${p.href}  ${p.label}`);
  } else if (key === 'register') {
    register();
    if (flag('codex')) {
      const { install } = await import('./codex-service.mjs');
      install('--codex',command,value('repo'));
    }
  }
  else if (!key || !command) throw new Error(USAGE);
  else if (command === 'list') console.log(listLines(key, { section: value('section'), ownerOnly: flag('owner'), all: flag('all'), by: value('by') }).join('\n'));
  else if (command === 'search') console.log(searchLines(key, positional.slice(2).join(' '), {
    section: value('section'), all: flag('all'),
  }).join('\n'));
  else if (command === 'inbox') {
    if (flag('json')) console.log(JSON.stringify(inboxItems(key), null, 1));
    else console.log(inboxLines(key).join('\n') || 'Nothing new from the owner.');
  } else if (command === 'ack') {
    if (!target) throw new Error('Usage: todo.mjs <key> ack <row> [--only new,answer,note,action,moved]');
    const only = value('only') ? value('only').split(',').map((kind) => kind.trim()).filter(Boolean) : ACK_KINDS;
    const marked = ackRow(key, target, only);
    console.log(marked.length ? `${target}: marked ${marked.join(', ')} handled` : `${target}: nothing to mark`);
  } else if (command === 'done') {
    const rows = markDone(key, positional.slice(2), { version: value('version'), note: value('note') });
    console.log(`${rows.length} row${rows.length === 1 ? '' : 's'} done: ${rows.map((row) => pad(row.no)).join(', ')}`);
  }
  else if (command === 'next') console.log(next());
  else if (command === 'coordinate') console.log(coordinate(key, { max: value('max') === undefined ? 4 : Number(value('max')), cleanup: !flag('no-cleanup'), since: value('since') }));
  else if (command === 'get') {
    const doc = getDoc(key, target);
    if (!doc || flag('json') || String(target).includes('/')) console.log(JSON.stringify(doc, null, 1));
    else { const { rows } = rowsOf(key); console.log(cardOf(rows.find((r) => r.no === doc.no && r.title === doc.title) ?? doc, rows)); }
  } else if (command === 'claim') { const { row } = claimRow(key, target, by(), { note: value('note'), minutes: value('minutes') }); console.log(`${numberOf(row)} claimed until ${row.claim.until}`); }
  else if (command === 'release') console.log(releaseRow(key, target, by(), { note: value('note') }));
  else if (command === 'log') { if (!raw) throw new Error('Missing log text'); updateRow(key, target, {}, { by: by(), log: raw }); console.log(`${target} logged`); }
  else if (command === 'finish') console.log(finishRow(key, target, by(), { evidence: value('evidence'), prUrl: value('pr-url') }));
  else if (command === 'ask') {
    console.log(askRow(key, target, by(), { question: value('question'), options: (value('options') ?? '').split('|').filter(Boolean),
      recommended: value('recommended'), why: value('why'), blocking: flag('blocking') }));
  } else if (command === 'add') console.log(`${pad(addRow(key, target, body()).no)} ${target} added`);
  else if (command === 'update') {
    const patch = body();
    if (patch.status === 'done' && !flag('force')) throw new Error('Use finish to mark a row done: it needs --evidence of how the work was checked (or --force for an owner correction).');
    updateRow(key, target, patch); console.log(`${target} updated`);
  }
  else if (command === 'delete') { deleteRow(key, target); console.log(`${target} deleted`); }
  else throw new Error(USAGE);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}

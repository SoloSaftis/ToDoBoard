// Systems: one board with a sub-board per system. Each test uses its own registry and list file.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { load, write } from '../server/store.mjs';
import { hostSystem, lens, overallStatus, projectRow, syncSystems } from '../server/systems.mjs';
import { board, unfold } from '../test-support/board.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(ROOT, 'bin', 'todo.mjs');

function sandbox(system = '', rules = 'off') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'todoboard-systems-'));
  const file = path.join(dir, 'todo.json').split(path.sep).join('/');
  const registry = path.join(dir, 'projects.json');
  fs.writeFileSync(registry, JSON.stringify({ port: 0, rules, projects: [{ key: 'app', label: 'App To-Do', match: 'app', file }] }));
  const env = { ...process.env, TODO_REGISTRY: registry, TODO_SYSTEM: system };
  const cli = (...args) => execFileSync(process.execPath, [CLI, ...args], { env, encoding: 'utf8' }).trim();
  const fail = (...args) => spawnSync(process.execPath, [CLI, ...args], { env, encoding: 'utf8' });
  const row = (id) => load(file).docs[`tasks/${id}`];
  return { file, cli, fail, row };
}

test('the overview state follows the systems: done only when every system is finished', () => {
  assert.equal(overallStatus({ Linux: { status: 'done' }, Windows: { status: 'todo' } }), 'todo');
  assert.equal(overallStatus({ Linux: { status: 'done' }, Windows: { status: 'in_progress' } }), 'in_progress');
  assert.equal(overallStatus({ Linux: { status: 'done' }, Windows: { status: 'waiting' } }), 'waiting');
  assert.equal(overallStatus({ Linux: { status: 'done' }, Windows: { status: 'dropped' } }), 'done');
  assert.equal(overallStatus({ Linux: { status: 'dropped' } }), 'dropped');
  const doc = { status: 'todo', claim: { by: 'x' }, systems: { Linux: { status: 'done', doneAt: 'b' }, Windows: { status: 'done', doneAt: 'c' }, __proto__x: 1 } };
  syncSystems(doc);
  assert.equal(doc.status, 'done');
  assert.equal(doc.doneAt, 'c');
  assert.equal(doc.claim, null);
});

test('a sub-board shows each system its own state; rows for every system appear on all of them', () => {
  const row = { id: 'a', status: 'todo', evidence: 'shared?', systems: { Linux: { status: 'done', evidence: 'ran it' }, Windows: { status: 'todo' } } };
  assert.equal(projectRow(row, 'Linux').status, 'done');
  assert.equal(projectRow(row, 'Linux').evidence, 'ran it');
  assert.equal(projectRow(row, 'Windows').status, 'todo');
  assert.equal(projectRow(row, 'Windows').evidence, undefined);
  assert.equal(projectRow(row, 'macOS').otherSystems, true);
  assert.equal(projectRow({ id: 'b', status: 'todo' }, 'Windows').allSystems, true);
  const doc = structuredClone(row);
  const seen = lens(doc, 'Windows');
  seen.status = 'in_progress';
  Object.assign(seen, { claim: { by: 'w' }, note: 'shared note' });
  assert.equal(doc.systems.Windows.status, 'in_progress');
  assert.equal(doc.systems.Windows.claim.by, 'w');
  assert.equal(doc.note, 'shared note');
  assert.equal(doc.status, 'todo');
});

test('this computer\'s system comes from TODO_SYSTEM, else the operating system, when the project lists it', () => {
  assert.equal(hostSystem(['Linux', 'Windows'], { TODO_SYSTEM: 'windows' }, 'linux'), 'Windows');
  assert.equal(hostSystem(['Linux', 'Windows'], {}, 'linux'), 'Linux');
  assert.equal(hostSystem(['Linux', 'Windows'], {}, 'darwin'), null);
  assert.equal(hostSystem([], { TODO_SYSTEM: 'Linux' }, 'linux'), null);
});

test('CLI: systems, rows for some systems, per-system finish and the overview', () => {
  const { cli, fail, row } = sandbox('Linux');
  assert.equal(cli('app', 'systems'), 'No systems: one board, no sub-boards.');
  assert.equal(cli('app', 'systems', 'Linux,Windows'), 'Systems: Linux, Windows');
  assert.match(fail('app', 'systems', 'Linux,linux').stderr, /different short names/);
  cli('app', 'add', 'dlna', JSON.stringify({ title: 'DLNA casting', systems: ['Linux', 'Windows'], acceptance: ['plays'] }));
  cli('app', 'add', 'msi', JSON.stringify({ title: 'MSI package', systems: ['Windows'] }));
  cli('app', 'add', 'docs', JSON.stringify({ title: 'Docs' }));
  assert.match(fail('app', 'add', 'mac', JSON.stringify({ title: 'Mac', systems: ['macOS'] })).stderr, /systems are Linux, Windows; not macOS/);
  assert.deepEqual(row('dlna').systems, { Linux: { status: 'todo' }, Windows: { status: 'todo' } });

  // The Linux sub-board: shared rows and Linux rows, not Windows-only ones.
  const linux = cli('app', 'list', '--system', 'Linux');
  assert.match(linux, /^Board \(Linux\): 2 open/);
  assert.match(linux, /dlna/);
  assert.match(linux, /docs/);
  assert.doesNotMatch(linux, /msi/);
  assert.match(cli('app', 'list', '--system', 'Windows'), /^Board \(Windows\): 3 open/);
  assert.match(cli('app', 'list'), /dlna  DLNA casting \[Linux todo, Windows todo\]/);

  // Claim and finish on Linux (this computer), from the CLI without naming the system.
  cli('app', 'claim', 'dlna', '--by', 'lin');
  assert.equal(row('dlna').systems.Linux.status, 'in_progress');
  assert.equal(row('dlna').systems.Linux.claim.by, 'lin');
  assert.equal(row('dlna').status, 'in_progress');
  assert.equal(row('dlna').claim, null);
  // Windows is free: another session claims it there.
  cli('app', 'claim', 'dlna', '--by', 'win', '--system', 'Windows');
  assert.equal(row('dlna').systems.Windows.claim.by, 'win');
  assert.match(fail('app', 'finish', 'dlna', '--by', 'win', '--evidence', 'ran the checks and they pass').stderr, /claimed by lin/);
  assert.match(cli('app', 'finish', 'dlna', '--by', 'lin', '--evidence', 'stand-in checks 8/8 pass on Linux'), /dlna|001 done on Linux/);
  assert.equal(row('dlna').systems.Linux.status, 'done');
  assert.equal(row('dlna').systems.Linux.evidence, 'stand-in checks 8/8 pass on Linux');
  assert.equal(row('dlna').status, 'in_progress');
  assert.match(cli('app', 'list', '--system', 'all'), /\[Linux done, Windows in_progress \(claimed\)\]/);
  assert.match(cli('app', 'list', '--system', 'Linux'), /^Board \(Linux\)/);
  cli('app', 'finish', 'dlna', '--by', 'win', '--system', 'Windows', '--evidence', 'stand-in checks pass on Windows 11');
  assert.equal(row('dlna').status, 'done');
  assert.ok(row('dlna').doneAt);

  // A Linux computer works a Windows-only row only when it names Windows on purpose.
  assert.match(fail('app', 'claim', 'msi', '--by', 'lin').stderr, /for Windows, and this computer is Linux/);
  assert.match(cli('app', 'claim', 'msi', '--by', 'lin', '--system', 'Windows'), /claimed/);
  assert.match(fail('app', 'claim', 'msi', '--by', 'lin', '--system', 'Linux').stderr, /for Windows, not Linux/);

  // next on Windows offers Windows and shared rows only.
  cli('app', 'release', 'msi', '--by', 'lin', '--system', 'Windows');
  assert.match(cli('app', 'next', '--by', 'w2', '--system', 'Windows'), /msi|docs/);
  assert.doesNotMatch(cli('app', 'next', '--by', 'l2', '--system', 'Linux'), /msi/);

  // Changing a row's systems keeps the states of those it keeps.
  cli('app', 'update', 'msi', JSON.stringify({ systems: ['Windows', 'Linux'] }));
  assert.deepEqual(Object.keys(row('msi').systems), ['Windows', 'Linux']);
  assert.match(cli('app', 'get', 'msi'), /Systems: Windows todo, Linux todo/);

  // done at a release finishes one system; the row moves to Done when all are finished.
  cli('app', 'done', 'msi', '--by', 'rel', '--system', 'Windows', '--version', '1.1');
  assert.equal(row('msi').systems.Windows.status, 'done');
  assert.notEqual(row('msi').section, 'Done');
  cli('app', 'done', 'msi', '--by', 'rel', '--system', 'Linux');
  assert.equal(row('msi').status, 'done');
  assert.equal(row('msi').section, 'Done');
});

test('the page writes one system with $system and checks its state', () => {
  const { file, row, cli } = sandbox('Linux');
  cli('app', 'systems', 'Linux,Windows');
  cli('app', 'add', 'x', JSON.stringify({ title: 'X', systems: ['Linux', 'Windows'] }));
  write(file, 'update', 'tasks/x', { $system: 'Windows', status: 'dropped', statusBefore: 'todo', $expect: { $open: true } });
  assert.equal(row('x').systems.Windows.status, 'dropped');
  assert.equal(row('x').systems.Windows.statusBefore, 'todo');
  assert.equal(row('x').status, 'todo');
  assert.throws(() => write(file, 'update', 'tasks/x', { $system: 'Windows', status: 'todo', $expect: { $open: true } }), /dropped now on Windows/);
  write(file, 'update', 'tasks/x', { $system: 'Windows', status: 'todo', $expect: { status: 'dropped' } });
  assert.equal(row('x').systems.Windows.status, 'todo');
  assert.throws(() => write(file, 'update', 'tasks/x', { $system: 'macOS', status: 'done' }), /not for macOS/);
});

test('page: overview chips, one tab per system, and owner buttons write that system', async () => {
  const saved = [];
  const { get, send, summary } = await board((data) => { saved.push(data); return Promise.resolve(); });
  summary({ systems: ['Linux', 'Windows'] });
  send([
    { id: 'dlna', no: 1, title: 'DLNA', status: 'todo', section: 'Next', systems: { Linux: { status: 'done' }, Windows: { status: 'todo' } } },
    { id: 'msi', no: 2, title: 'MSI', status: 'todo', section: 'Next', systems: { Windows: { status: 'todo' } } },
    { id: 'docs', no: 3, title: 'Docs', status: 'todo', section: 'Next' },
  ]);
  const tabs = () => get('systems').children.filter((n) => n.tag === 'button');
  assert.deepEqual(tabs().map((b) => b.text.replace(/\s+/g, ' ').trim()), ['Overview 0 of 3 done · 3 open', 'Linux 1 of 2 done · 1 open', 'Windows 0 of 3 done · 3 open', 'Edit systems']);
  // The overview lists only shared tasks; each system's tasks are on its tab.
  assert.match(get('list').text, /Docs/);
  assert.doesNotMatch(get('list').text, /DLNA|MSI/);
  tabs()[1].events.click();
  assert.equal(tabs()[1]['aria-pressed'], 'true');
  assert.doesNotMatch(get('list').text, /MSI/);
  assert.match(get('list').text, /all systems/);
  tabs()[2].events.click();
  assert.match(get('list').text, /MSI/);
  // Not needed on the Windows sub-board drops DLNA for Windows only.
  const row = unfold(get, 'dlna');
  row.all.find((n) => n.tag === 'button' && n.textContent === 'Not needed').events.click();
  assert.equal(saved.at(-1).$system, 'Windows');
  assert.equal(saved.at(-1).status, 'dropped');
  // The add form starts with the sub-board's system ticked.
  assert.deepEqual(get('add-systems').pickBoxes.map((b) => [b.value, b.checked]), [['Linux', false], ['Windows', true]]);
});

test('page: without systems the board has no tabs, and the menu opens the form to add them', async () => {
  const { get, send, summary } = await board(() => Promise.resolve());
  summary({});
  send([{ id: 'a', no: 1, title: 'A', status: 'todo', section: 'Next' }]);
  assert.equal(get('systems').hidden, true); get('systems').querySelector = () => get('systems').all.find((n) => n.tag === 'input');
  get('go-systems').events.click(); assert.equal(get('systems').hidden, false); assert.ok(get('systems').all.some((n) => n.tag === 'input'));
  assert.equal(get('add-systems').hidden, true);
});

test('review fixes: no silent overview writes, no stripped claims, names and lists checked', async () => {
  const { file, row, cli, fail } = sandbox('Linux');
  cli('app', 'systems', 'Linux,Windows');
  cli('app', 'add', 'x', JSON.stringify({ title: 'X', systems: ['Linux', 'Windows'] }));
  // A top-level status on a row with systems would be overwritten by the overview: refused.
  assert.throws(() => write(file, 'update', 'tasks/x', { status: 'dropped', $expect: { $open: true } }), /one system \(\$system\)/);
  assert.throws(() => write(file, 'update', 'tasks/x', { startRequested: true }), /one system/);
  // systems is a list of names; an object could smuggle states and unknown systems in.
  assert.throws(() => write(file, 'update', 'tasks/x', { systems: { Amiga: { status: 'done' } } }), /list of system names/);
  assert.throws(() => write(file, 'set', 'tasks/y', { title: 'Y', systems: { Amiga: { status: 'done' } } }), /list of system names/);
  // Names with a dot, and "all" (the overview), are not system names.
  assert.match(fail('app', 'systems', 'Linux,Node.js').stderr, /Node\.js|system/i);
  assert.match(fail('app', 'systems', 'Linux,all').stderr, /all|system/i);
  // The project cannot drop a system that rows still use.
  assert.throws(() => write(file, 'update', 'meta/summary', { systems: ['Windows'] }), /still use Linux/);
  // Another session cannot change the systems of a row held on one of them.
  cli('app', 'claim', 'x', '--by', 'worker-1');
  assert.equal(row('x').systems.Linux.claim.by, 'worker-1');
  // In a child process, as a session would (the registry is read once per process).
  const script = `
    import { rowsOf, holds, liveClaim, updateRow } from ${JSON.stringify(path.join(ROOT, 'server', 'lists.mjs'))};
    let stripped = 'allowed';
    try { updateRow('app', 'x', { systems: ['Windows'] }, { by: 's2', strict: true }); } catch (e) { stripped = e.message; }
    const seen = rowsOf('app', { name: 'worker-1', system: 'Linux' }).rows.find((r) => r.id === 'x');
    console.log(JSON.stringify({ stripped, holds: holds(liveClaim(seen), 'worker-1') }));`;
  const out = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script],
    { env: { ...process.env, TODO_REGISTRY: path.join(path.dirname(file), 'projects.json'), TODO_SYSTEM: 'Linux' }, encoding: 'utf8' }));
  assert.match(out.stripped, /claimed by worker-1|Work on this row has begun/);
  assert.equal(row('x').systems.Linux.claim.by, 'worker-1');
  // The coordinator reads a worker's claim from the worker's sub-board.
  assert.equal(out.holds, true);
});

test('page: the overview hides per-system buttons on rows with systems', async () => {
  const { get, send, summary } = await board(() => Promise.resolve());
  summary({ systems: ['Linux', 'Windows'] });
  send([{ id: 'dlna', no: 1, title: 'DLNA', owner: 'owner', status: 'todo', section: 'Next', systems: { Linux: { status: 'done' }, Windows: { status: 'todo' } } },
    { id: 'docs', no: 2, title: 'Docs', owner: 'owner', status: 'todo', section: 'Next' }]);
  get('filters').children.find((n) => n.dataset.view === 'you').events.click(); // what waits on the owner shows on the overview too
  assert.match(get('list').text, /DLNA\s+Linux · done Windows · to do/);
  const buttons = (id) => unfold(get, id).all.filter((n) => n.tag === 'button').map((n) => n.textContent);
  assert.ok(!buttons('dlna').includes('Not needed'));
  assert.ok(!buttons('dlna').includes('Start'));
  assert.ok(buttons('docs').includes('Not needed'));
  assert.match(unfold(get, 'dlna').text, /open the Linux or Windows tab/);
});

test('flow charts: agents set them, steps fill from their rows, loops and unknown rows are refused', () => {
  const { file, cli, fail } = sandbox('Linux');
  cli('app', 'systems', 'Linux,Windows');
  cli('app', 'add', 'build', JSON.stringify({ title: 'Build', systems: ['Windows'] }));
  cli('app', 'add', 'ship', JSON.stringify({ title: 'Ship', systems: ['Windows'] }));
  const chart = { id: 'win', title: 'Windows', system: 'Windows', steps: [
    { id: 'build', label: 'Build', rows: ['001'] }, { id: 'ship', label: 'Ship', rows: ['ship'], after: ['build'] }, { id: 'note', label: 'Notes', progress: 0.5 }] };
  assert.match(cli('app', 'chart', 'set', JSON.stringify(chart), '--by', 'planner'), /Chart win: Windows \(Windows\)/);
  const stored = load(file).docs['meta/summary'].charts.win;
  assert.deepEqual(stored.steps[0].rows, ['build']); // numbers are stored as ids
  assert.equal(stored.by, 'planner');
  cli('app', 'claim', 'build', '--by', 'w', '--system', 'Windows');
  cli('app', 'finish', 'build', '--by', 'w', '--system', 'Windows', '--evidence', 'clean build ran and the ZIP opens');
  assert.match(cli('app', 'chart', 'win'), /██████████ 100%  Build/);
  assert.match(cli('app', 'chart', 'win'), / 50%  Notes/);
  const loop = { id: 'loop', title: 'L', steps: [{ id: 'a', label: 'A', after: ['b'] }, { id: 'b', label: 'B', after: ['a'] }] };
  assert.match(fail('app', 'chart', 'set', JSON.stringify(loop)).stderr, /loop/);
  assert.match(fail('app', 'chart', 'set', JSON.stringify({ ...chart, id: 'x', steps: [{ id: 'a', label: 'A', rows: ['999'] }] })).stderr, /no row 999/);
  assert.throws(() => write(file, 'update', 'meta/summary', { charts: { y: { id: 'y', title: 'Y', steps: [{ id: 'a', label: 'A', onclick: 'x' }] } } }), /not a step field/);
  assert.match(cli('app', 'chart', 'remove', 'win'), /removed/);
  assert.equal(load(file).docs['meta/summary'].charts, undefined);
});

test('page: flow charts draw outlined boxes filled green by the share done', async () => {
  const { get, send, summary } = await board(() => Promise.resolve());
  summary({ systems: ['Linux', 'Windows'], charts: { win: { id: 'win', title: 'Windows 1.1.1', system: 'Windows', steps: [
    { id: 'build', label: 'Build', rows: ['a', 'b'] }, { id: 'ship', label: 'Ship', rows: ['c'], after: ['build'] }] } } });
  send([
    { id: 'a', no: 1, title: 'A', status: 'todo', section: 'Next', systems: { Windows: { status: 'done' } } },
    { id: 'b', no: 2, title: 'B', status: 'todo', section: 'Next', systems: { Windows: { status: 'in_progress' } } },
    { id: 'c', no: 3, title: 'C', status: 'todo', section: 'Next', systems: { Windows: { status: 'todo' } } }]);
  const steps = get('charts-list').all.filter((n) => /^step/.test(n.className || ''));
  assert.deepEqual(steps.map((n) => n.className), ['step running', 'step']);
  const fills = get('charts-list').all.filter((n) => n.className === 'fill').map((n) => n.style.width);
  assert.deepEqual(fills, ['50%', '0%']);
  assert.match(get('charts-list').text, /1 of 2 done/);
  // A box opens to show its tasks and what it waits for; the way there stands out.
  steps[1].events.click(); assert.match(get('charts-list').text, /Waits for.*Build.*003 · C/s); steps[1].events.click(); assert.doesNotMatch(get('charts-list').text, /Waits for the boxes/);
  // The Linux tab leaves out a chart drawn for Windows.
  get('systems').children[1].events.click();
  assert.match(get('charts-list').text, /No flow charts yet/); assert.doesNotMatch(get('charts-list').text, /Windows 1\.1\.1/);
});

test('page: knows the same per-system fields as the server, and shows each system\'s review', async () => {
  const { SYSTEM_KEYS } = await import('../server/systems.mjs'), html = fs.readFileSync(new URL('../server/page.html', import.meta.url), 'utf8');
  assert.deepEqual(JSON.parse(/SYSTEM_KEYS = (\[[^\]]*\])/.exec(html)[1]), SYSTEM_KEYS);
  const { get, send, summary } = await board(() => Promise.resolve()); summary({ systems: ['Linux', 'Windows'] });
  send([{ id: 'a', no: 1, title: 'A', status: 'todo', section: 'Next', systems: { Linux: { status: 'done', review: { state: 'passed', by: 'Rowan' } }, Windows: { status: 'todo', review: { state: 'failed', note: 'does not start' } } } }]);
  get('systems').children[1].events.click(); get('filters').all.find((n) => n.events.click && /^History/.test(n.text.trim())).events.click(); assert.match(get('list').text, /checked by Rowan/);
  get('filters').all.find((n) => n.events.click && /^Everything/.test(n.text.trim())).events.click();
  get('systems').children[2].events.click(); assert.match(get('list').text, /review: not right yet/); assert.doesNotMatch(get('list').text, /Rowan/);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Run the canonical page with an in-memory snapshot feed and controllable clock.
async function board(save) {
  const html = readFileSync(new URL('../server/page.html', import.meta.url), 'utf8');
  const ids = new Map(), timers = new Map();
  let snapshot, clock = 100000;
  class Element {
    constructor(tag) { this.tag = tag; }
    dataset = {}; style = {}; children = []; events = {}; textContent = '';
    setAttribute(name,value) { this[name] = value; }
    select() { this.selected = true; }
    appendChild(child) { this.children.push(child); return child; }
    replaceChildren(...children) { this.children = children; }
    addEventListener(event, fn) { this.events[event] = fn; }
    contains(node) { return this === node || this.children.some(c => c.contains(node)); }
    get childNodes() { return this.children; }
    get all() { return [this, ...this.children.flatMap(child => child.all)]; }
    get text() { return this.all.map(c => c.textContent).join(' '); }
    querySelector(selector) {
      const task = this.all.find(c => selector.includes('data-id="' + c.dataset.id + '"'));
      return task?.children.find(c => c.tag === 'summary');
    }
    focus() { document.activeElement = this; }
  }
  const get = id => ids.get(id);
  for (const [, id] of html.matchAll(/ id="([\w-]+)"/g)) ids.set(id, new Element('div'));
  const events = {};
  const document = { addEventListener(name, fn) { events[name] = fn; }, getElementById: get, createElement: tag => new Element(tag),
    createTextNode: textContent => Object.assign(new Element('text'), { textContent }),
    createDocumentFragment: () => new Element('fragment') };
  const db = { collection: () => ({ onSnapshot(fn) { snapshot = fn; } }), doc: () => ({ onSnapshot() {}, set: save }) };
  vm.runInNewContext(html.split('<script>')[1].split('</script>')[0], {
    document, location: { pathname: '/demo' }, window: { claude: { use: async () => db } },
    Date: class extends Date { static now() { return clock; } },
    CSS: { escape: String }, clearTimeout() {}, setTimeout() {}, setInterval(fn, ms) { timers.set(ms, fn); },
  });
  await Promise.resolve();
  return { get, events, document, send(rows) { snapshot({ docs: rows.map(row => ({ id: row.id, data: () => row })) }); },
    tick() { clock += 30000; timers.get(30000)(); } };
}

test('Agents groups multiple tasks, opens a row, expires claims without writes and reflects releases', async () => {
  const { get, send, tick } = await board();
  send([]);
  assert.match(get('agent-list').text, /No agent activity/);
  const claim = { by: 'Worker', at: 95000, until: 130000, session: 'private-token' };
  const rows = ['a', 'b'].map(id => ({ id, status: 'in_progress', title: 'Task ' + id, claim }));
  send(rows);
  assert.match(get('now').text, /1 active agent · 2 tasks/);
  const buttons = get('agent-list').all.filter(n => n.tag === 'button');
  assert.deepEqual(buttons.map(b => b.textContent), ['a · Task a', 'b · Task b']);
  assert.doesNotMatch(get('agent-list').text, /private-token/);
  buttons[1].events.click();
  assert.equal(get('list').all.find(n => n.dataset.id === 'b').open, true);
  tick();
  assert.equal(get('agent-count').children.map(n => n.textContent).join(' · '), '0 active · 0 idle · 1 stopped');
  assert.match(get('agent-list').text, /Claim expired/);
  send([{ id: 'b', log: [{ by: 'Worker', at: 140000, text: 'Handed over' }] }]);
  assert.equal(get('agent-count').children.map(n => n.textContent).join(' · '), '0 active · 1 idle · 0 stopped');
  assert.match(get('agent-list').text, /Handed over/);
});

test('Agents uses the latest attributable record and ignores closed claims and owner notes', async () => {
  const { get, send } = await board();
  send([{ id: 'a', status: 'done', createdBy: 'Planner', doneBy: 'Reviewer', doneAt: 90000,
    decision: { from: 'Asker', askedAt: 85000 }, claim: { by: 'Reviewer', until: 150000 },
    log: [{ by: 'owner', text: 'owner note' }, { by: '__proto__', at: 98000, text: '<img>' }] },
    { id: 'b', log: [{ by: '__proto__', at: 80000, text: 'old' }] }]);
  assert.equal(get('agent-count').children.map(n => n.textContent).join(' · '), '0 active · 4 idle · 0 stopped');
  const grid = get('agent-list');
  assert.match(grid.text, /<img>/);
  assert.doesNotMatch(grid.text, /owner note|old/);
  assert.ok(!grid.all.some(n => n.tag === 'img'));
});

test('live agents come first across sections and expiry restores the original grouping', async () => {
  const { get, send, tick } = await board();
  const claim = by => ({ by, until: 120000 });
  send([
    { id: 'a', section: 'Alpha', order: 0 },
    { id: 'b', section: 'UI', claim: claim('Beta') },
    { id: 'c', section: 'UI', claim: claim('Alpha'), sectionOrder: 2 },
    { id: 'd', section: 'API', claim: claim('Alpha'), sectionOrder: 1 }
  ]);
  const sections = () => get('list').all.filter(n => n.tag === 'section');
  assert.deepEqual(sections().map(n => n.children[0].children[0].text), ['Alpha', 'Beta', 'Alpha']);
  assert.deepEqual(sections()[0].all.filter(n => n.dataset.id).map(n => n.dataset.section), ['API', 'UI']);
  assert.equal(sections()[0].dataset.name, undefined);
  assert.equal(sections()[2].dataset.name, 'Alpha');
  assert.ok(get('list').all.some(n => n.placeholder === 'A note for the agent on this task'));
  tick();
  assert.ok(sections().every(s => s.dataset.name));
});

test('only History shows closed tasks and agent links follow tasks into History', async () => {
  const { get, send } = await board();
  const rows = [
    { id: 'a', section: 'Inbox', title: 'Open' },
    { id: 'b', section: 'Inbox', status: 'done', title: 'Closed', doneBy: 'Worker', doneAt: 90000 },
    { id: 'c', status: 'dropped', title: 'Dropped' }
  ];
  send(rows);
  const ids = () => get('list').all.filter(n => n.dataset.id).map(n => n.dataset.id);
  const tabs = () => get('filters').children;
  assert.deepEqual(ids(), ['a']);
  assert.equal(tabs().at(-1).text, 'History 2');
  for (const tab of tabs().slice(0,-1)) {
    tab.events.click();
    assert.ok(ids().every(id => id === 'a'));
  }
  get('agent-list').all.find(n => n.tag === 'button').events.click();
  assert.deepEqual(ids(), ['b', 'c']);
  assert.equal(get('list').all.find(n => n.dataset.id === 'b').open, true);
  send([{ ...rows[1], status: 'todo' }, rows[2]]);
  assert.deepEqual(ids(), ['c']);
});

test('board, MCP and button add-on share a version', () => {
  const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
  const { version } = JSON.parse(read('addon/.claude-plugin/plugin.json'));
  assert.ok(read('server/page.html').includes('ToDoBoard v' + version));
  assert.ok(read('mcp/server.mjs').includes("const VERSION = '" + version + "'"));
});

test('built-in names are safe as agents and sections', async () => {
  const { get, send } = await board();
  send([{ id: 'a', section: '__proto__' }, { id: 'b', section: 'constructor' },
    { id: 'c', section: 'constructor', claim: { by: '__proto__', until: 120000 } }]);
  assert.deepEqual(get('list').all.filter(n => n.dataset.id).map(n => n.dataset.id), ['c', 'a', 'b']);
});

test('the bar counts completed, in-progress and other open steps separately', async () => {
  const { get, send } = await board();
  send(['done','waiting','todo','in_progress','dropped'].map(status => ({ id: status, status })));
  assert.equal(get('bar-d').style.width, '25%');
  assert.equal(get('bar-p').style.width, '25%');
  assert.equal(get('bar-open').style.width, '50%');
  send([{ id: 'skip', status: 'dropped', subtasks: [{ status: 'done' }] }]);
  for (const id of ['bar-d', 'bar-p', 'bar-open']) assert.equal(get(id).style.width, '0');
});

test('agent status uses live claims first, then the latest recorded event', async () => {
  const { get, send } = await board();
  const stop = { id: 's', stopped: { by: 'Iris', session: 'hidden-id' },
    ownerAction: { what: 'released', at: 92000, seen: true } };
  const done = { id: 'd', status: 'done', doneBy: 'Iris', doneAt: 95000 };
  const live = { id: 'l', claim: { by: 'Iris', at: 91000, until: 125000 } };
  const expired = { id: 'e', claim: { by: 'Iris', at: 75000, until: 90000 } };
  for (const [rows, key] of [[[stop], 'stopped'], [[expired], 'stopped'], [[stop, live], 'active'],
    [[done, stop, expired], 'idle'], [[expired, stop, done], 'idle']]) {
    send(rows);
    const badge = get('agent-list').all.find(n => n.className === 'agent-state ' + key);
    assert.equal(badge.textContent.toLowerCase(), key);
    assert.equal(get('agent-count').children.find(n => n.className === badge.className).text, '1 ' + key);
    assert.doesNotMatch(get('agent-list').text, /hidden-id/);
  }
});

test('search shortcut respects typing, Escape keeps a draft and filter focus survives updates', async () => {
  const { get, events, document, send } = await board();
  send([{ id: 'a', title: 'Example' }]);
  const press = (key, target) => events.keydown({ key, target, preventDefault() {} });
  const toggle = get('add-toggle'), title = get('add-title'), search = get('search');
  get('add-box').hidden = true;
  get('add-box').appendChild(title);
  title.tagName = 'INPUT';
  toggle.events.click();
  assert.equal(document.activeElement, title);
  title.value = 'Draft';
  press('/', title);
  assert.equal(document.activeElement, title);
  press('Escape', title);
  assert.equal(toggle['aria-expanded'], 'false');
  assert.equal(document.activeElement, toggle);
  assert.equal(title.value, 'Draft');
  press('/', toggle);
  assert.equal(document.activeElement, search);
  search.value = 'word';
  press('Escape', search);
  assert.equal(search.value, '');
  const history = get('filters').children.at(-1);
  history.focus();
  history.events.click();
  send([{ id: 'b', status: 'done' }]);
  assert.equal(document.activeElement, get('filters').children.at(-1));
  assert.equal(document.activeElement['aria-pressed'], 'true');
});

test('pending Inbox writes cannot erase the next draft or submit twice', async () => {
  let finish, requests = 0;
  const { get, send } = await board(() => new Promise(resolve => { requests++; finish = resolve; }));
  send([]);
  for (const id of ['add-kind', 'add-priority', 'add-note', 'add-owner']) get(id).value = '';
  const submit = () => get('add-form').events.submit({ preventDefault() {} });
  get('add-title').value = 'First';
  submit();
  get('add-title').value = 'Second';
  submit();
  assert.equal(requests, 1);
  finish();
  await Promise.resolve();
  assert.equal(get('add-title').value, 'Second');
  assert.equal(get('add-send').disabled, false);
  assert.match(get('add-msg').text, /First/);
});

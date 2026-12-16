import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// Run the canonical page with an in-memory snapshot feed and controllable clock.
async function board() {
  const html = readFileSync(new URL('../server/page.html', import.meta.url), 'utf8');
  const ids = new Map(), timers = new Map();
  let snapshot, clock = 100000;
  class Element {
    constructor(tag) { this.tag = tag; }
    dataset = {}; style = {}; children = []; events = {}; textContent = '';
    setAttribute() {}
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
  const document = { getElementById: get, createElement: tag => new Element(tag),
    createTextNode: textContent => Object.assign(new Element('text'), { textContent }),
    createDocumentFragment: () => new Element('fragment') };
  const db = { collection: () => ({ onSnapshot(fn) { snapshot = fn; } }), doc: () => ({ onSnapshot() {} }) };
  vm.runInNewContext(html.split('<script>')[1].split('</script>')[0], {
    document, location: { pathname: '/demo' }, window: { claude: { use: async () => db } },
    Date: class extends Date { static now() { return clock; } },
    CSS: { escape: String }, clearTimeout() {}, setTimeout() {}, setInterval(fn, ms) { timers.set(ms, fn); },
  });
  await Promise.resolve();
  return { get, send(rows) { snapshot({ docs: rows.map(row => ({ id: row.id, data: () => row })) }); },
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
  assert.equal(get('agent-count').textContent, '0 active · 0 idle · 1 expired');
  assert.match(get('agent-list').text, /Claim expired/);
  send([{ id: 'b', log: [{ by: 'Worker', at: 140000, text: 'Handed over' }] }]);
  assert.equal(get('agent-count').textContent, '0 active · 1 idle · 0 expired');
  assert.match(get('agent-list').text, /Handed over/);
});

test('Agents uses the latest attributable record and ignores closed claims and owner notes', async () => {
  const { get, send } = await board();
  send([{ id: 'a', status: 'done', createdBy: 'Planner', doneBy: 'Reviewer', doneAt: 90000,
    decision: { from: 'Asker', askedAt: 85000 }, claim: { by: 'Reviewer', until: 150000 },
    log: [{ by: 'owner', text: 'owner note' }, { by: '__proto__', at: 98000, text: '<img>' }] },
    { id: 'b', log: [{ by: '__proto__', at: 80000, text: 'old' }] }]);
  assert.equal(get('agent-count').textContent, '0 active · 4 idle · 0 expired');
  const grid = get('agent-list');
  assert.match(grid.text, /<img>/);
  assert.doesNotMatch(grid.text, /owner note|old/);
  assert.ok(!grid.all.some(n => n.tag === 'img'));
});

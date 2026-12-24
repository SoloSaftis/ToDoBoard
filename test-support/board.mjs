import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import '../board/silence.js';
import '../board/turn.js';
import '../board/names.js';
import '../board/flowmap.js';
const silence = globalThis.smiaSilence;
// Run the canonical page with an in-memory snapshot feed and controllable clock.
export async function board(save, localStorage, around = {}) {
  const html = readFileSync(new URL('../server/page.html', import.meta.url), 'utf8');
  const ids = new Map(), timers = new Map();
  let typed, snapshot, metadata, office, clock = 100000;
  class Element {
    constructor(tag) { this.tag = tag; this.tagName = tag.toUpperCase(); }
    dataset = {}; style = {}; children = []; events = {}; textContent = '';
    setAttribute(name,value) { this[name] = value; }
    select() { this.selected = true; }
    appendChild(child) { return this.insertBefore(child); }
    insertBefore(child, before) { const was = child.parentElement?.children; if (was?.includes(child)) was.splice(was.indexOf(child), 1); const i = this.children.indexOf(before); this.children.splice(i < 0 ? this.children.length : i, 0, child); child.parentElement = this; return child; }
    replaceChildren(...children) { this.children = children; }
    addEventListener(event, fn) { this.events[event] = fn; }
    contains(node) { return this === node || this.children.some(c => c.contains(node)); }
    get childNodes() { return this.children; }
    get all() { return [this, ...this.children.flatMap(child => child.all)]; }
    get text() { return this.all.map(c => c.textContent).join(' '); }
    querySelector(selector) {
      if (/^\w+$/.test(selector)) return this.all.slice(1).find(c => c.tag === selector) ?? null;
      const task = this.all.find(c => selector.includes('data-id="' + c.dataset.id + '"'));
      return task?.children.find(c => c.tag === 'summary');
    }
    focus() { document.activeElement = this; }
  }
  const get = id => ids.get(id);
  for (const [, id] of html.matchAll(/ id="([\w-]+)"/g)) ids.set(id, new Element('div'));
  const events = {};
  const document = { documentElement: { classList: { add() {}, toggle() {} } }, addEventListener(name, fn) { events[name] = fn; }, getElementById: get, createElement: tag => new Element(tag),
    createTextNode: textContent => Object.assign(new Element('text'), { textContent }),
    createDocumentFragment: () => new Element('fragment') };
  const db = { collection: () => ({ onSnapshot(fn) { snapshot = fn; } }), doc: () => ({ onSnapshot(fn) { metadata = fn; }, set: save, update: save }), all: save };
  const window = { ...around, claude: { use: async () => db }, smiaSilence: (row) => silence(row, clock), smiaTurn: globalThis.smiaTurn, smiaBack: globalThis.smiaBack, smiaUnread: globalThis.smiaUnread, smiaNames: globalThis.smiaNames, smiaFlow: globalThis.smiaFlow, smiaWorkshop: { show(next) { office = next; }, face: () => '' } };
  vm.runInNewContext(html.split('<script>')[1].split('</script>')[0], {
    document, localStorage, location: { pathname: '/demo' }, window,
    Date: class extends Date { static now() { return clock; } },
    CSS: { escape: String }, clearTimeout() {}, setTimeout(fn, ms) { if (ms === 150) typed = fn; }, setInterval(fn, ms) { timers.set(ms, fn); },
  });
  await Promise.resolve();
  return { get, window, events, document, office: () => office, typed: () => typed(), summary(value) { metadata({ exists: !!value, data: () => value }); }, send(rows) { snapshot({ docs: rows.map(row => ({ id: row.id, data: () => row })) }); },
    second() { timers.get(1000)(); },
    tick() { clock += 30000; timers.get(30000)(); } };
}

/// Open a task in the list as a press does, with everything under More.
export function unfold(get, id) {
  const row = get('list').all.find((n) => n.dataset.id === id && n.tag === 'details'); if (!row.open) { row.open = true; row.events.toggle(); }
  const more = row.all.find((n) => n.className === 'more-of'); if (!more.open) { more.open = true; more.events.toggle(); }
  return row;
}

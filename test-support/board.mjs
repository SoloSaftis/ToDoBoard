import { readFileSync } from 'node:fs';
import vm from 'node:vm';
// Run the canonical page with an in-memory snapshot feed and controllable clock.
export async function board(save) {
  const html = readFileSync(new URL('../server/page.html', import.meta.url), 'utf8');
  const ids = new Map(), timers = new Map();
  let snapshot, metadata, clock = 100000;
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
  const db = { collection: () => ({ onSnapshot(fn) { snapshot = fn; } }), doc: () => ({ onSnapshot(fn) { metadata = fn; }, set: save, update: save }) };
  vm.runInNewContext(html.split('<script>')[1].split('</script>')[0], {
    document, location: { pathname: '/demo' }, window: { claude: { use: async () => db } },
    Date: class extends Date { static now() { return clock; } },
    CSS: { escape: String }, clearTimeout() {}, setTimeout() {}, setInterval(fn, ms) { timers.set(ms, fn); },
  });
  await Promise.resolve();
  return { get, events, document, summary(value) { metadata({ exists: !!value, data: () => value }); }, send(rows) { snapshot({ docs: rows.map(row => ({ id: row.id, data: () => row })) }); },
    tick() { clock += 30000; timers.get(30000)(); } };
}

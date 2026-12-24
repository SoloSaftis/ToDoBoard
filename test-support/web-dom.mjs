// A small page without a browser, for the tests of the pages. Only what those pages use:
// elements in a tree, attributes, events that bubble, and simple selectors (tag, #id, .class, [attr], [attr=value],
// lists with commas and descendants with spaces).
import vm from 'node:vm';
import fs from 'node:fs';

const one = (s) => {
  const parts = []; let rest = s.trim();
  while (rest) {
    let m;
    if ((m = /^[a-zA-Z][\w-]*/.exec(rest))) parts.push((e) => e.localName === m[0].toLowerCase());
    else if ((m = /^#([\w-]+)/.exec(rest))) { const id = m[1]; parts.push((e) => e.id === id); }
    else if ((m = /^\.([\w-]+)/.exec(rest))) { const c = m[1]; parts.push((e) => e.className.split(/\s+/).includes(c)); }
    else if ((m = /^\[([\w-]+)(?:=(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]/.exec(rest))) { const [, k, a, b, c] = m, v = a ?? b ?? c; parts.push((e) => (v === undefined ? e.hasAttribute(k) : e.getAttribute(k) === v)); }
    else return () => false;
    rest = rest.slice(m[0].length);
  }
  return (e) => parts.every((p) => p(e));
};
function matcher(selector) {
  const alts = selector.split(',').map((alt) => alt.trim().split(/\s+/).map(one));
  return (e) => alts.some((chain) => {
    if (!chain.at(-1)(e)) return false; let at = e.parentNode;
    for (let i = chain.length - 2; i >= 0; i--) { while (at && !(at.nodeType === 1 && chain[i](at))) at = at.parentNode; if (!at) return false; at = at.parentNode; }
    return true;
  });
}

export function makeDocument() {
  const doc = { activeElement: null, listeners: {} };
  class Text { constructor(t) { this.nodeType = 3; this.data = String(t); this.parentNode = null; } get textContent() { return this.data; } set textContent(v) { this.data = String(v); } remove() { this.parentNode?.removeChild(this); } }
  class Element {
    constructor(tag) {
      this.nodeType = 1; this.localName = tag.toLowerCase(); this.tagName = tag.toUpperCase(); this.childNodes = []; this.parentNode = null; this.attrs = new Map(); this.dataset = {}; this.style = { setProperty() {}, removeProperty() {} }; this.on = {}; this.hidden = false; this.disabled = false; this.className = ''; this.id = ''; this.type = ''; this.title = '';
      this._value = ''; this.defaultValue = ''; this.checked = false; this.defaultChecked = false; this.readOnly = false; this.scrollTop = 0; this.scrollHeight = 0; this.clientHeight = 0; this.options = []; this.selectionStart = 0;
      const self = this; this.classList = { add: (c) => { if (!self.classList.contains(c)) self.className = (self.className + ' ' + c).trim(); }, remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x !== c).join(' '); }, contains: (c) => self.className.split(/\s+/).includes(c), toggle: (c, on) => { const want = on ?? !self.classList.contains(c); if (want) self.classList.add(c); else self.classList.remove(c); return want; } };
    }
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
    get firstChild() { return this.childNodes[0] || null; } get lastChild() { return this.childNodes.at(-1) || null; }
    get isConnected() { let e = this; while (e.parentNode) e = e.parentNode; return e === doc.body; }
    get value() { if (this.localName === 'select') { const o = this.childNodes.flatMap((n) => (n.localName === 'optgroup' ? n.childNodes : [n])).find((x) => x.selected) ?? this.childNodes[0]; return o ? o.value : ''; } return this._value; }
    set value(v) { if (this.localName === 'select') { for (const o of this.childNodes.flatMap((n) => (n.localName === 'optgroup' ? n.childNodes : [n]))) o.selected = o.value === String(v); return; } this._value = String(v); }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
    set textContent(v) { this.replaceChildren(); if (v !== '' && v != null) this.append(String(v)); }
    get innerText() { return this.textContent; }
    take(n) { if (typeof n !== 'object') n = new Text(n); n.parentNode?.removeChild?.(n); n.parentNode = this; return n; }
    removeChild(n) { const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1); n.parentNode = null; return n; }
    append(...items) { for (const i of items) { const n = this.take(i); this.childNodes.push(n); } }
    appendChild(n) { this.append(n); return n; }
    prepend(...items) { this.childNodes.unshift(...items.map((i) => this.take(i))); }
    insertBefore(n, ref) { n = this.take(n); const i = ref ? this.childNodes.indexOf(ref) : -1; if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n); return n; }
    replaceChildren(...items) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this.append(...items); }
    replaceWith(n) { const p = this.parentNode; if (!p) return; n = p.take(n); const i = p.childNodes.indexOf(this); p.childNodes.splice(i, 1, n); this.parentNode = null; }
    remove() { this.parentNode?.removeChild(this); }
    setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === 'id') this.id = String(v); if (k.startsWith('data-')) this.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = String(v); }
    getAttribute(k) { if (k === 'id') return this.id || null; if (k.startsWith('data-')) { const d = this.dataset[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())]; return d === undefined ? null : d; } return this.attrs.has(k) ? this.attrs.get(k) : null; }
    hasAttribute(k) { if (k === 'hidden') return this.hidden; if (k === 'open') return Boolean(this.open); return this.getAttribute(k) !== null; }
    removeAttribute(k) { this.attrs.delete(k); if (k.startsWith('data-')) delete this.dataset[k.slice(5)]; }
    addEventListener(t, fn) { (this.on[t] ??= []).push(fn); } removeEventListener(t, fn) { this.on[t] = (this.on[t] || []).filter((f) => f !== fn); }
    dispatchEvent(ev) { ev.target ??= this; let e = this; ev.defaultPrevented ??= false; ev.preventDefault ??= () => { ev.defaultPrevented = true; }; let stop = false; ev.stopPropagation ??= () => { stop = true; }; while (e && !stop) { for (const fn of [...(e.on?.[ev.type] || [])]) fn.call(e, ev); if (typeof e['on' + ev.type] === 'function') e['on' + ev.type](ev); if (ev.bubbles === false) break; e = e.parentNode; } return !ev.defaultPrevented; }
    click() { if (!this.disabled) this.dispatchEvent({ type: 'click', isTrusted: true }); }
    requestSubmit() { this.dispatchEvent({ type: 'submit' }); }
    focus() { doc.activeElement = this; } blur() { if (doc.activeElement === this) doc.activeElement = null; } scrollIntoView() {} setSelectionRange() {} select() {}
    // Where it is drawn: set box = { left, top, width, height } to move or size it.
    getBoundingClientRect() { const { left = 0, top = 0, width = 50, height = 20 } = this.box || {}; return { left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }; }
    getClientRects() { return this.hidden ? [] : [this.getBoundingClientRect()]; }
    all() { return this.childNodes.filter((n) => n.nodeType === 1).flatMap((n) => [n, ...n.all()]); }
    querySelectorAll(s) { const m = matcher(s); return this.all().filter(m); } querySelector(s) { return this.querySelectorAll(s)[0] || null; }
    matches(s) { return matcher(s)(this); } closest(s) { let e = this; while (e && e.nodeType === 1) { if (e.matches(s)) return e; e = e.parentNode; } return null; }
    contains(n) { while (n) { if (n === this) return true; n = n.parentNode; } return false; }
    showModal() { this.open = true; } close() { if (!this.open) return; this.open = false; this.dispatchEvent({ type: 'close' }); }
  }
  doc.body = new Element('body');
  Object.assign(doc, {
    Element, Text, createElement: (t) => new Element(t), createElementNS: (_, t) => new Element(t), createTextNode: (t) => new Text(t), createDocumentFragment: () => new Element('fragment'),
    getElementById: (id) => doc.body.all().find((e) => e.id === id) || null, querySelectorAll: (s) => doc.body.querySelectorAll(s), querySelector: (s) => doc.body.querySelector(s),
    addEventListener: (t, fn) => { (doc.listeners[t] ??= []).push(fn); }, removeEventListener() {}, dispatchEvent: (ev) => { for (const fn of doc.listeners[ev.type] || []) fn(ev); return true; }, hidden: false, documentElement: new Element('html'),
  });
  function Option(label, value) { const o = new Element('option'); o.textContent = label; o.value = value ?? label; o.label = label; o.selected = false; o.defaultSelected = false; return o; }
  return { document: doc, Option };
}

/// The small helpers app.js gives every page, made the same way.
export function smiaKit(document) {
  const $ = (id) => document.getElementById(id), el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const button = (label, fn, cls) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', () => fn(b)); return b; };
  const toggle = (label, on, fn) => { const b = button(label, () => fn(!on), 'switch'); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(on)); return b; };
  const twice = (label, fn) => button(label, () => fn());
  const named = (title, ...controls) => { for (const c of controls) if (c?.getAttribute?.('role') === 'switch' && !c.getAttribute('aria-label')) c.setAttribute('aria-label', title); return controls; };
  const rowOf = (title, lines, ...ends) => { const r = el('div', 'row'), d = el('div'); d.append(el('b', null, title)); for (const l of lines) if (l) d.append(typeof l === 'string' ? el('p', 'muted', l) : l); r.append(d, ...named(title, ...ends.filter(Boolean))); return r; };
  const saved = new Map();
  const every = (ms, fn, when = () => true) => ({ run() { if (when()) fn(); } }); // repeating work: tests call run() themselves
  return { every, wake() {}, listOf: (k) => 'list-' + k, $, el, button, toggle, named, twice, rowOf, clock: String, remember: (k, v) => saved.set(k, v), recall: (k) => saved.get(k) ?? null };
}

/// A page's file: one of the window's around the board, in a folder `web`, or one of the board's.
const AT = new URL('../', import.meta.url), FOLDERS = [...fs.readdirSync(AT).map((f) => `${f}/web/`), 'board/'];
export const webFile = (f) => FOLDERS.map((d) => new URL(d + f, AT)).find((u) => fs.existsSync(u));
/// Runs such files in one shared context, as the page loads them.
export function run(files, globals) {
  const ctx = vm.createContext({ setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {}, structuredClone, URL, URLSearchParams, Event: class { constructor(type) { this.type = type; } }, console, ...globals });
  for (const f of files) vm.runInContext(fs.readFileSync(webFile(f), 'utf8'), ctx, { filename: f });
  return ctx;
}
export const tick = () => new Promise((r) => { setImmediate(r); });
export const settle = async (n = 6) => { for (let i = 0; i < n; i++) await tick(); };

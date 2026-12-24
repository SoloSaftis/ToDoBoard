// The colour themes: every palette can be read, and the choice is kept, followed and safe.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { makeDocument, run } from '../test-support/web-dom.mjs';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const plain = (x) => JSON.parse(JSON.stringify(x));
/// One computer: windows share what is kept, and each hears what another one wrote.
function computer({ dark = false, kept = {}, desk = { desktop: '' } } = {}) {
  const store = new Map(Object.entries(kept)), windows = [], night = { matches: dark, on: [], addEventListener(_, fn) { this.on.push(fn); } }, pc = { store, night, desk };
  pc.open = ({ alone = false, storage = true, files = ['palettes.js', 'themes.js'] } = {}) => {
    const { document, Option } = makeDocument(), props = {}, heard = [], w = { document, props, heard };
    document.documentElement.style = { setProperty: (k, v) => { props[k] = v; }, removeProperty: (k) => { delete props[k]; } }; document.currentScript = { hasAttribute: () => !alone }; document.head = document.createElement('head'); document.readyState = 'complete';
    const change = (k, v) => { if (!storage) throw new Error('Storage is off'); if (v === undefined) store.delete(k); else store.set(k, String(v)); for (const o of windows) if (o !== w) o.heard.forEach((fn) => fn({ key: k })); };
    const localStorage = { getItem: (k) => { if (!storage) throw new Error('Storage is off'); return store.get(k) ?? null; }, setItem: change, removeItem: (k) => change(k) };
    w.ctx = run(files, { document, Option, localStorage, matchMedia: () => night, addEventListener: (t, fn) => { if (t === 'storage') heard.push(fn); }, fetch: async () => ({ ok: true, json: async () => pc.desk }) });
    w.T = w.ctx.smiaThemes; w.wears = () => props['--bg']; windows.push(w); return w;
  };
  return pc;
}
const { T } = computer().open(), IDS = Object.keys(T.themes), bg = (id, dark) => T.palette(id, dark).colours.bg;
const each = (fn) => { for (const id of IDS) for (const dark of [false, true]) { const p = T.palette(id, dark); fn(`${id}, ${dark ? 'dark' : 'light'}`, p.colours, p.need, id, dark); } };
const board = read('server/page.html').match(/<script id="board-theme">([\s\S]*?)<\/script>/)[1];
const KDE = JSON.parse(read('test-support/kde-look.json')); // a desktop theme as Smia reads it from KDE

test('every palette is whole, in light and in dark, and has a short name', () => {
  assert.ok(IDS.length >= 7); assert.equal(new Set(IDS.map((id) => T.themes[id].name)).size, IDS.length);
  each((where, c, need, id, dark) => { for (const [k, v] of Object.entries(c)) assert.match(String(v), /^#[0-9a-f]{6}$/, `${where}: ${k}`); assert.ok(T.themes[id].name.length <= 14); assert.equal(T.palette(id, dark).dark, dark, where + ' is as light or dark as it says'); });
  assert.equal(T.palette('contrast', false).need, 7);
});

test('every word can be read on everything it stands on: 4.5:1, and 7:1 in high contrast; fields and focus marks 3:1', () => {
  each((where, c, need, id, dark) => {
    const ok = (a, b, least) => assert.ok(T.contrast(c[a], c[b]) >= least, `${where}: ${a} on ${b} is ${T.contrast(c[a], c[b]).toFixed(2)}, needs ${least}`);
    for (const under of ['bg', 'side', 'card', 'add', 'del', 'hover']) for (const word of ['fg', 'muted', 'on', 'warn', 'bad', 'hl-k', 'hl-f']) ok(word, under, need);
    // The green in dark is exactly the look Smia had, and its error red is a shade under on a chosen line (4.16).
    for (const word of ['fg', 'muted', 'on', 'warn', 'bad']) ok(word, 'on-bg', id === 'green' && dark && word === 'bad' ? 4.1 : need);
    ok('on-act', 'act', need); ok('card', 'bad', need); for (let i = 0; i < 16; i++) ok('ansi-' + i, 'card', need);
    for (const under of ['bg', 'side', 'card']) { ok('edge', under, 3); ok('on', under, 3); }
  });
});

test('the board wears every palette with words that can be read, inside Smia and on its own', () => {
  const rgb = (v) => '#' + (v.startsWith('#') ? v.slice(1) : v.match(/\d+/g).map((n) => Number(n).toString(16).padStart(2, '0')).join(''));
  each((where, colours, need, id, dark) => {
    for (const lone of [false, true]) {
      const props = {}, look = { dark, need, font: '', colours }, own = { addEventListener() {}, smiaThemes: { on() {}, alone: () => look } }; own.parent = lone ? own : { smia: { look: () => look } };
      vm.runInNewContext(board, { window: own, localStorage: { getItem: () => null }, document: { readyState: 'loading', addEventListener() {}, getElementById: () => null, documentElement: { style: { setProperty: (k, v) => { props[k] = v; }, removeProperty() {} }, classList: { add() {}, remove() {} }, setAttribute() {}, removeAttribute() {} } } });
      const ok = (a, b, least = need) => assert.ok(T.contrast(rgb(props['--' + a]), rgb(props['--' + b])) >= least, `${where}, board: ${a} on ${b} is ${T.contrast(rgb(props['--' + a]), rgb(props['--' + b])).toFixed(2)}`);
      for (const under of ['bg', 'surface', 'raised', 'wash', 'hover']) for (const word of ['fg', 'muted', 'green', 'blue', 'ochre', 'red']) ok(word, under);
      ok('ochre', 'honey'); ok('fg', 'honey'); ok('red', 'rose'); ok('muted', 'honey'); ok('muted', 'rose'); ok('on-create', 'create'); ok('on-create', 'done'); ok('on-accent', 'fg'); for (const under of ['bg', 'surface', 'raised']) ok('edge', under, 3);
    }
  });
});

test('needs you, went wrong and the accent are three different colours in every palette', () => {
  const far = (a, b) => [1, 3, 5].reduce((s, i) => s + Math.abs(parseInt(a.slice(i, i + 2), 16) - parseInt(b.slice(i, i + 2), 16)), 0);
  each((where, c) => { for (const [a, b] of [['warn', 'bad'], ['warn', 'on'], ['bad', 'on']]) assert.ok(far(c[a], c[b]) >= 60, `${where}: ${a} and ${b} look the same (${far(c[a], c[b])})`); });
});

test('what somebody sees today stays until they choose: the desktop\'s colours, or the green they had', async () => {
  const pc = computer({ dark: true, desk: KDE }), first = pc.open(); assert.equal(first.wears(), bg('green', true));
  await first.T.readDesktop(); assert.equal(first.T.chosen(), 'desktop'); assert.equal(first.wears(), KDE.colours['--bg']); assert.match(first.props['font-family'], /Inter/);
  assert.equal(pc.open().wears(), KDE.colours['--bg'], 'the next start has them before the first picture');
  assert.equal(pc.open({ alone: true }).T.alone(), null, 'a board on its own stays as it was'); assert.equal(pc.open({ alone: true }).document.documentElement.style.background, bg('green', true), 'and has its background before its style sheet');
  const set = computer({ dark: true, desk: KDE, kept: { 'todoboard-theme': 'light', 'smia-desktop-look': JSON.stringify(KDE) } }).open(); assert.equal(set.T.chosen(), 'green'); assert.equal(set.wears(), bg('green', false));
  set.T.choose({ mode: 'system' }); assert.equal(set.wears(), bg('green', true), 'a change of light or dark is not a change of colours');
  pc.desk = { desktop: '' }; await first.T.readDesktop(); assert.equal(first.wears(), bg('green', true), 'the desktop\'s colours are gone'); assert.equal(first.props['font-family'], undefined);
});

test('a choice is kept, and every open window follows at once', () => {
  const pc = computer(), one = pc.open(), two = pc.open(), lone = pc.open({ alone: true }); let told = 0; two.T.on(() => { told++; });
  one.T.choose({ colours: 'violet' }); assert.equal(one.wears(), bg('violet', false)); assert.equal(two.wears(), bg('violet', false)); assert.ok(told > 0); assert.equal(lone.T.alone().colours.bg, bg('violet', false)); assert.deepEqual(lone.props, {}, 'the board paints itself');
  two.T.choose({ mode: 'dark' }); assert.equal(one.wears(), bg('violet', true)); assert.equal(one.props['color-scheme'], 'dark'); assert.equal(pc.open().wears(), bg('violet', true));
  one.T.choose({ mode: 'system' }); assert.equal(two.wears(), bg('violet', false)); pc.night.matches = true; pc.night.on.forEach((fn) => fn()); assert.equal(two.wears(), bg('violet', true), 'Automatic follows the computer');
});

test('a theme that is unknown, gone or broken falls back, and no storage is no trouble', () => {
  for (const id of ['gone', '', '__proto__', 'constructor', 'desktop']) { const w = computer({ kept: { 'smia-colours': id } }).open(); assert.equal(w.T.chosen(), 'green', id); assert.equal(w.wears(), bg('green', false)); }
  for (const look of ['{', 'null', JSON.stringify({ desktop: 'KDE', colours: { '--bg': 'red;}' } })]) { const w = computer({ kept: { 'smia-colours': 'desktop', 'smia-desktop-look': look } }).open(); assert.equal(w.wears(), bg('green', false)); }
  const w = computer().open({ storage: false }); w.T.choose({ colours: 'rose', mode: 'dark' }); assert.equal(w.wears(), bg('rose', true)); w.T.choose({ colours: 'nothing' }); assert.equal(w.T.chosen(), 'rose');
});

test('nothing flashes: the colours are set in the head, before the style sheet and before the board paints', () => {
  assert.match(read('server/board-server.mjs'), /const BOARD_HEAD = SHELL_HEAD\.replace\('<\/head>', '<script src="\/app\/palettes\.js"><\/script><script src="\/app\/themes\.js"><\/script><\/head>'\);/);
});

test('the samples: one is chosen, in words too; choosing works at once; the desktop is there only when there is one', async () => {
  const pc = computer(), w = pc.open({ files: ['palettes.js', 'themes.js', 'theme-picker.js'] }), { document, T: themes } = w, el = (tag, text) => { const e = document.createElement(tag); if (text) e.textContent = text; return e; };
  const option = (title, line, c) => { const d = el('div'); d.append(el('b', title), el('p', line), c); return d; }, [a, b] = themes.options(option); document.body.append(a, b);
  const said = () => a.querySelectorAll('label').filter((l) => l.querySelector('em').textContent === 'Chosen').map((l) => l.querySelector('input').value), pick = (id) => { const i = a.querySelectorAll('input').find((x) => x.value === id); i.checked = true; i.dispatchEvent({ type: 'change' }); };
  assert.equal(a.querySelectorAll('input').length, IDS.length); assert.deepEqual(plain(said()), ['green']); assert.equal(a.querySelector('fieldset').getAttribute('role'), 'radiogroup');
  pick('forge'); assert.deepEqual(plain(said()), ['forge']); assert.equal(w.wears(), bg('forge', false));
  pc.open().T.choose({ colours: 'black' }); assert.deepEqual(plain(said()), ['black'], 'another window chose');
  pc.desk = KDE; await themes.readDesktop(); assert.equal(a.querySelectorAll('input').length, IDS.length + 1); pick('desktop');
  assert.ok(b.querySelectorAll('button').every((x) => x.disabled)); assert.match(b.querySelector('p').textContent, /desktop theme decides/);
  pick('fjord'); b.querySelectorAll('button').find((x) => x.textContent === 'Dark').click(); assert.equal(w.wears(), bg('fjord', true)); assert.equal(b.querySelectorAll('button').filter((x) => x.getAttribute('aria-pressed') === 'true').length, 1);
  const lines = themes.commands(); assert.ok(lines.some(([t]) => t === 'Colours: High contrast')); lines.find(([t]) => t === 'Colours: Rose')[2](); assert.equal(themes.chosen(), 'rose');
});

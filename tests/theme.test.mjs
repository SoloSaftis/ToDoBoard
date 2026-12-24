import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const page = readFileSync(new URL('../server/page.html', import.meta.url), 'utf8');
const script = page.match(/<script id="board-theme">([\s\S]*?)<\/script>/)[1];

function open(storage) {
  const listeners = {}, buttons = {}, root = {};
  const listen = (event, fn) => { listeners[event] = fn; };
  const document = {
    readyState: 'loading', addEventListener: listen, getElementById: id => buttons[id],
    documentElement: { setAttribute(k,v) { root[k] = v; }, removeAttribute(k) { delete root[k]; } }
  };
  vm.runInNewContext(script, { document, window: { addEventListener: listen }, localStorage: storage });
  for (const [, id] of page.matchAll(/id="(theme-\w+)"/g)) {
    buttons[id] = { setAttribute(k,v) { this[k] = v; }, addEventListener(k,fn) { this[k] = fn; } };
  }
  listeners.DOMContentLoaded();
  return {
    select(mode) { buttons['theme-' + mode].click(); },
    sync() { listeners.storage({ key: 'todoboard-theme' }); },
    check(mode) {
      assert.equal(root['data-theme'] ?? 'system', mode);
      assert.deepEqual(Object.keys(buttons).filter(k => buttons[k]['aria-pressed'] === 'true'), ['theme-' + mode]);
    }
  };
}

test('appearance follows system by default and persists across boards and tabs', () => {
  const storage = { getItem(k) { return this[k]; }, setItem(k,v) { this[k] = v; } };
  const first = open(storage);
  first.check('system');
  first.select('dark');
  const second = open(storage);
  second.check('dark');
  second.select('light');
  first.sync();
  first.check('light');
  first.select('system');
  open(storage).check('system');
  storage['todoboard-theme'] = 'invalid';
  open(storage).check('system');
});

test('appearance controls work with browser storage disabled', () => {
  const tab = open(undefined);
  tab.check('system');
  tab.select('dark');
  tab.check('dark');
  tab.select('light');
  tab.check('light');
});

test('only errors use alert colors and only finished work uses pine green', () => {
  const css = page.split('<style>')[1].split('</style>')[0];
  assert.deepEqual(css.split('\n').filter(line => line.includes('var(--alert)')), [
    '.msg.err { color: var(--alert); }'
  ]);
  const selectors = token => css.split('\n').filter(line => line.includes('var(--' + token + ')'))
    .map(line => line.split(' {')[0]);
  assert.deepEqual(selectors('create'), ['#add-box, #add-toggle, #asks, .empty.first', '.housed button.primary, .housed #add-toggle']);
  assert.equal(css.match(/--accent: var\(--fg\)/g)?.length, 3);
  assert.deepEqual(selectors('done'), ['.bar .d', '.systems > button .mini i', '.box.done', '.pill.done', '.step .fill', '.step.done', '.flow-stage.done i']);
  assert.deepEqual(selectors('progress'), ['.box.in_progress', '.box.in_progress::after', '.pill.in_progress']);
  assert.deepEqual(selectors('bar-active'), ['.bar .p', '.flow-stage.in_progress i']);
});

const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4).reduce((sum, c, i) => sum + c * [.2126, .7152, .0722][i], 0);
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };

test('dark fields are lighter than cards, and cards lighter than the canvas', () => {
  const themes = [...page.matchAll(/\{\s*--bg: (#\w+); --surface: (#\w+); --raised: (#\w+);/g)].filter(([, bg]) => light(bg) < .5);
  assert.equal(themes.length, 2);
  for (const [, bg, card, field] of themes) assert.ok(light(bg) < light(card) && light(card) < light(field));
  assert.equal(themes[0][0], themes[1][0], 'the system setting and Dark look the same');
});

test('the words on every coloured strip can be read, in light and in dark', () => {
  const css = page.split('<style>')[1], blocks = [css.slice(css.indexOf(':root {'), css.indexOf('@media')), css.slice(css.indexOf(':root[data-theme="dark"]'), css.indexOf('a { color'))];
  for (const block of blocks) {
    const at = Object.fromEntries([...block.matchAll(/--([\w-]+): (#\w{6});/g)].map((m) => [m[1], m[2]]));
    for (const [words, under] of [['fg', 'bg'], ['fg', 'surface'], ['fg', 'honey'], ['muted', 'bg'], ['muted', 'surface'], ['muted', 'raised'], ['ochre', 'honey'], ['ochre', 'bg'], ['green', 'wash'], ['green', 'surface'], ['red', 'rose'], ['red', 'bg'], ['blue', 'bg'], ['on-accent', 'create']])
      assert.ok(contrast(at[words], at[under]) >= 4.5, `${words} on ${under}: ${contrast(at[words], at[under]).toFixed(2)}`);
  }
});

test('inside Smia the board wears the window\'s colours, follows a change, and every text can be read', () => {
  const desk = { bg: '#2d2d2e', side: '#2d2e2c', card: '#1c1c1a', line: '#393937', fg: '#d0d1ce', muted: '#999a98', on: '#909ca3', 'on-bg': '#2d3133', act: '#61717c', warn: '#f67400', bad: '#e17392' };
  const props = {}, attrs = {}, classes = new Set();
  const root = { style: { setProperty(k, v) { props[k] = v; }, removeProperty(k) { delete props[k]; } }, classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) }, setAttribute(k, v) { attrs[k] = v; }, removeAttribute(k) { delete attrs[k]; } };
  let look = { dark: true, font: 'Inter', colours: desk };
  const window = { parent: { smia: { look: () => look } }, addEventListener() {} };
  vm.runInNewContext(script, { document: { readyState: 'loading', addEventListener() {}, getElementById: () => null, documentElement: root }, window, localStorage: { getItem: () => 'system' } });
  assert.equal(attrs['data-theme'], 'dark'); assert.ok(classes.has('housed')); assert.equal(props['--bg'], desk.bg); assert.equal(props['--surface'], desk.card); assert.equal(props['--green'], desk.on); assert.equal(props['--display'], 'Inter');
  const rgb = (v) => v.startsWith('#') ? [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16)) : v.match(/\d+/g).map(Number);
  const light = (v) => { const l = rgb(v).map((x) => (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
  const reads = (a, b, need) => { const [x, y] = [light(props[a] ?? a), light(props[b])].sort((p, q) => q - p); assert.ok((x + 0.05) / (y + 0.05) >= need, `${a} on ${b}`); };
  const pairs = () => { for (const a of ['--fg', '--muted', '--green', '--ochre', '--red']) for (const b of ['--wash', '--hover', '--surface']) reads(a, b, 4.5); }; pairs();
  look = { dark: true, font: '', colours: { ...desk, 'on-bg': '#5a5a30', on: '#e8e070' } }; window.boardLook(); pairs(); // an accent that leaves its background too light for grey text
  look = { dark: true, font: 'Inter', colours: desk }; window.boardLook();
  for (const [a, b] of [['--ochre', '--honey'], ['--red', '--rose'], ['--green', '--wash'], ['--fg', '--honey'], ['--fg', '--hover'], ['--on-accent', '--fg'], ['#ffffff', '--create']]) reads(a, b, 4.5);
  reads('--edge', '--surface', 3);
  look = { dark: false, font: '', colours: { ...desk, bg: '#f7f7f2', card: '#fffefa' } }; window.boardLook(); assert.equal(attrs['data-theme'], 'light'); assert.equal(props['--bg'], '#f7f7f2'); assert.equal(props['--display'], undefined);
  look = { colours: { ...desk, bg: 'red;}' } }; window.boardLook(); assert.deepEqual(props, {}, 'anything else keeps the board as it was'); assert.equal(classes.size, 0);
});

test('inside Smia the window decides light and dark: the board has no switch of its own there', () => {
  const css = readFileSync(new URL('../server/page.html', import.meta.url), 'utf8'), last = [...css.matchAll(/([^{}]*\.theme) \{ display: (\w+);/g)].filter((m) => /\.office/.test(m[1])).map((m) => [m[1].trim(), m[2]]).at(-1);
  assert.deepEqual(last, ['.embedded .office .theme', 'none']);
});

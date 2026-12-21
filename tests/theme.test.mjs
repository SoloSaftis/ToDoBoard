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
  assert.deepEqual(selectors('create'), ['#add-box, #add-toggle']);
  assert.equal(css.match(/--accent: var\(--fg\)/g)?.length, 3);
  assert.deepEqual(selectors('done'), ['.bar .d', '.systems > button .mini i', '.box.done', '.pill.done', '.step .fill', '.step.done', '.flow-stage.done i']);
  assert.deepEqual(selectors('progress'), ['.box.in_progress', '.box.in_progress::after', '.pill.in_progress']);
  assert.deepEqual(selectors('bar-active'), ['.bar .p', '.flow-stage.in_progress i']);
});

test('dark surfaces stay neutral and fields are lighter than cards and canvas', () => {
  const themes = [...page.matchAll(/\{\s*--bg: (#\w+); --surface: (#\w+); --raised: (#\w+);/g)];
  assert.equal(themes.length, 2);
  for (const [, bg, card, field] of themes) {
    for (const color of [bg, card, field]) assert.match(color, /^#([0-9a-f]{2})\1\1$/);
    assert.ok(bg < card && card < field);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../test-support/web-dom.mjs';

const now = Date.parse('2026-12-22T22:00:00Z'), at = (min) => new Date(now - min * 60e3).toISOString();

test('silence counts from the holder\'s own last words, on its own system, not from a renewed claim', () => {
  const { smiaSilence: silence } = run(['silence.js'], {}), claim = { by: 'Kit', at: at(60), until: at(-29) };
  const log = [{ at: at(70), by: 'Kit', text: 'an earlier try' }, { at: at(60), by: 'Kit', text: 'claimed', start: true }, { at: at(26), by: 'Kit', text: 'Testing the map offline.' }, { at: at(1), by: 'owner', text: 'How is it going?' }];
  assert.deepEqual({ ...silence({ claim, log }, now) }, { by: 'Kit', since: now - 26 * 60e3, minutes: 26, quiet: true, words: 'Testing the map offline.' });
  assert.equal(silence({ claim, log: log.slice(0, 2) }, now).minutes, 60, 'never a word since it took the task'); assert.equal(silence({ claim, log: log.slice(0, 2) }, now).words, '');
  assert.equal(silence({ claim, log: [{ at: at(19), by: 'Kit', text: 'Going on' }] }, now).quiet, false);
  assert.equal(silence({ claim, system: 'Linux', log: [{ at: at(2), by: 'Kit', text: 'Windows part', system: 'Windows' }] }, now).minutes, 60);
  assert.equal(silence({ claim: { ...claim, by: 'Kit 2', names: ['Kit'] }, log }, now).minutes, 26, 'the same session under a new name');
  assert.equal(silence({ claim: { ...claim, until: at(1) }, log }, now), null, 'a claim that ran out is nobody\'s silence'); assert.equal(silence({}, now), null);
});

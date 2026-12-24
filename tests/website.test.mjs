// The website in docs/: a browser may keep its style and scripts for a while, so index.html asks for them with the
// first ten signs of their fingerprint. This fails when a file was changed and its address was not.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { test } from 'node:test';

const read = (f) => fs.readFileSync(new URL(`../docs/${f}`, import.meta.url));

test('the website asks for its style and scripts by their fingerprint', () => {
  const page = read('index.html').toString(), asked = [...page.matchAll(/(?:href|src)="([\w./-]+\.(?:css|js))(?:\?v=(\w+))?"/g)];
  assert.ok(asked.length >= 3); for (const [, f, v] of asked) assert.equal(v, createHash('sha256').update(read(f)).digest('hex').slice(0, 10), `docs/${f} was changed: write this fingerprint after ?v= in docs/index.html`);
});

test('every picture and page the website names is there', () => {
  for (const [, f] of read('index.html').toString().matchAll(/(?:href|src|poster)="(?!https?:|mailto:|#|data:)([^"?#]+)/g)) assert.ok(fs.existsSync(new URL(`../docs/${f}`, import.meta.url)), f);
});

// The browser keeps a place of the shape that is written down, until the picture is there.
test('every picture has the shape the website says', () => {
  const sizeOf = (b) => { const kind = b.toString('latin1', 12, 16); return kind === 'VP8X' ? [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)] : kind === 'VP8L' ? [1 + (b.readUInt32LE(21) & 0x3fff), 1 + (b.readUInt32LE(21) >>> 14 & 0x3fff)] : [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff]; };
  const said = [...read('index.html').toString().matchAll(/<img src="([\w-]+)-light\.webp" width="(\d+)" height="(\d+)"/g)]; assert.ok(said.length >= 4);
  for (const [, name, w, h] of said) for (const f of fs.readdirSync(new URL('../docs/', import.meta.url)).filter((n) => n.endsWith('.webp') && n.startsWith(name.split('-')[0] + '-'))) { const [a, b] = sizeOf(read(f)); assert.ok(Math.abs(a / b - w / h) < 0.01, `${f} is ${a} x ${b}, the website says ${w} x ${h}`); }
});

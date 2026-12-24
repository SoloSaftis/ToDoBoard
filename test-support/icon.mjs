// Draws ToDoBoard's icon, with the measures of the mark beside the title on the page (h1 .mark in server/page.html): a
// rounded square, 26 wide, and a check in it, in the green of its buttons. Every size comes from here; nothing is taken from elsewhere.
//   node test-support/icon.mjs FILE [SIZE]
import fs from 'node:fs';
import { deflateSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

const BACK = [0x09, 0x6b, 0x49], CHECK = [0xff, 0xff, 0xff], FINE = 4;
const inSquare = (x, y) => { const a = Math.max(Math.abs(x) - 6, 0), b = Math.max(Math.abs(y) - 6, 0); return Math.abs(x) <= 13 && Math.abs(y) <= 13 && Math.hypot(a, b) <= 7; };
const WIDE = 17, HIGH = 10; // The page draws the check as a box with a left and a lower edge, 3 thick, turned an eighth to the left and moved up by 2.
const inCheck = (x, y) => { const k = Math.SQRT1_2, u = (x - (y + 2)) * k, v = (x + (y + 2)) * k; return Math.abs(u) <= WIDE / 2 && Math.abs(v) <= HIGH / 2 && (u < 3 - WIDE / 2 || v > HIGH / 2 - 3); };

/// A PNG of `data`: red, green, blue and alpha of every pixel, each row with a 0 before it.
export function png(wide, high, data) {
  const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const chunk = (name, data) => { const body = Buffer.concat([Buffer.from(name), data]), out = Buffer.alloc(body.length + 8); let crc = 0xffffffff; for (const byte of body) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(wide, 0); head.writeUInt32BE(high, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(data, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
/// The icon as the bytes of a PNG.
export function icon(size = 512) {
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let square = 0, check = 0;
    for (let k = 0; k < FINE * FINE; k++) { const a = ((x + (k % FINE + 0.5) / FINE) / size - 0.5) * 26, b = ((y + (Math.floor(k / FINE) + 0.5) / FINE) / size - 0.5) * 26; if (inSquare(a, b)) { square++; if (inCheck(a, b)) check++; } }
    const at = y * (size * 4 + 1) + 1 + x * 4, part = square ? check / square : 0;
    for (let c = 0; c < 3; c++) rows[at + c] = Math.round(BACK[c] + (CHECK[c] - BACK[c]) * part);
    rows[at + 3] = Math.round(255 * square / (FINE * FINE));
  }
  return png(size, size, rows);
}
if (process.argv[2] && import.meta.url === pathToFileURL(process.argv[1]).href) fs.writeFileSync(process.argv[2], icon(Number(process.argv[3]) || 512));

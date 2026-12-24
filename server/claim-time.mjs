// A claim lasts as long as the computer is awake. While it sleeps nobody works, the agents of a chat no more than the
// background workers; when it wakes, the time of day has gone on and every claim would have run out at once. The same when
// somebody sets the clock. So each list remembers how far the time of day was ahead of the steady clock when its claims were
// last right, and whoever reads the list moves them by what has changed since: once, whoever comes first, and saved with the
// next change. Time awake counts as ever, so a claim that was left before still runs out.
import fs from 'node:fs';
import { up } from './lock.mjs';

// The steady clock begins anew with the computer, so a list also says which start it means. Only Linux tells, and only there
// does the steady clock stand still in sleep; elsewhere nothing changes.
const START = (() => { try { return fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim().slice(0, 13); } catch { return ''; } })();
const MOST = 240 * 60000, SMALL = 5000; // the longest claim there is; less than this is the clock being put right
const ahead = () => Date.now() - up();

export function moveClaims(data) {
  if (!START) return data;
  const far = ahead(), was = data.clock, by = was?.start === START && Number.isFinite(was.ahead) ? far - was.ahead : null;
  if (by !== null && Math.abs(by) <= SMALL) return data;
  if (by !== null) {
    const at = Date.now();
    for (const [path, doc] of Object.entries(data.docs)) if (path.startsWith('tasks/')) for (const state of [doc, ...Object.values(doc.systems ?? {})]) {
      const claim = state?.claim, end = Date.parse(claim?.until); if (!Number.isFinite(end)) continue;
      if (by < 0) { claim.until = new Date(end + by).toISOString(); if (Date.parse(claim.at) > at) claim.at = new Date(Date.parse(claim.at) + by).toISOString(); }
      else if (end + by > at) claim.until = new Date(Math.max(end, Math.min(end + by, at + MOST))).toISOString(); // one that had run out before stays so
    }
  }
  data.clock = { start: START, ahead: far };
  return data;
}

let first = ahead(), last = first;
/// Differs once the time of day has jumped: what was read before says when claims run out by the old one.
export const sinceJump = () => { const far = ahead(); if (Math.abs(far - last) > SMALL) last = far; return START && last !== first ? `.${last - first}` : ''; };

// The owner's words on a task, so that they reach an agent: on its card, first of all, and once with the next
// answer to whoever holds the task. What an agent was told is marked as read here.
import '../board/silence.js';
import '../board/turn.js';
import { docPath, holds, isClosed, liveClaim, numberOf, rowsOf } from './lists.mjs';
import { findList, transact } from './store.mjs';
import { lens, systemsOf } from './systems.mjs';

export const back = (row) => globalThis.smiaBack(row);
/// An agent lets go of a task with words of the owner that nobody read: it counts as handed back, so it comes first in Ready.
export function givenUp(row) {
  if (row.status !== 'todo') return;
  const note = globalThis.smiaUnread(row).at(-1), b = row.handedBack?.at && !row.handedBack.read ? row.handedBack : note && { at: note.at, what: 'back', text: String(note.text ?? '') };
  if (b) { const { was, ...rest } = b; row.handedBack = { ...rest, taken: false, read: false }; } // `was` is from before the agent worked: Undo must not bring that back
}
const one = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
/// One line for each thing the owner said that no agent has read, oldest first.
export function ownerWords(row) {
  const given = back(row) ?? (row.handedBack?.at && !row.handedBack.read && !isClosed(row) ? row.handedBack : null), at = (v) => globalThis.smiaClock(v);
  const notes = globalThis.smiaUnread(row).filter((c) => !given || c.at !== given.at).map((c) => ({ at: c.at, line: `The owner wrote${c.at ? ` at ${at(c.at)}` : ''}: ${one(c.text)}` }));
  const line = given && (given.what === 'answer' ? `The owner answered at ${at(given.at)}: "${one(given.text)}" to "${one(row.decision?.question)}"`
    : given.what === 'ok' ? `The owner looked at ${at(given.at)} and says it is good${one(given.text) ? `: ${one(given.text)}` : '. Go on from there.'}`
    : `The owner wrote at ${at(given.at)}: ${one(given.text) || 'It is not right yet.'}`);
  return [...notes, ...(line ? [{ at: given.at, line }] : [])].sort((a, b) => String(a.at).localeCompare(String(b.at))).map((x) => x.line);
}
/// The unread words on the tasks this session holds, marked as read in the same step. "" when there are none.
export function deliver(key, by) {
  const views = (row) => (systemsOf(row).length ? systemsOf(row).map((s) => lens(row, s)) : [row]).filter((r) => !isClosed(r) && holds(liveClaim(r), by));
  const news = (row) => views(row).flatMap((r) => (globalThis.smiaUnread(r).length || (r.handedBack?.at && !r.handedBack.read) ? ownerWords(r).map((line) => `${numberOf(row)}: ${line}`) : []));
  const waiting = rowsOf(key, 'all').rows.filter((r) => news(r).length).map((r) => r.id);
  if (!waiting.length) return '';
  return transact(findList(key).file, (data) => waiting.flatMap((id) => {
    const doc = data.docs[docPath(id)]; if (!doc) return [];
    const lines = [...new Set(news(doc))];
    for (const r of lines.length ? views(doc) : []) if (r.handedBack?.at) r.handedBack = { ...r.handedBack, read: true };
    if (lines.length) for (const c of doc.comments ?? []) if (c?.by === 'owner') c.read = true;
    return lines;
  }).join('\n'));
}

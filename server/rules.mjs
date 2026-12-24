// The board's rules for AI sessions: one text every agent is given, and the checks behind it. Nothing
// here counts characters: work is refused only when there is nothing there. What else a task lacks the
// coordinator drafts itself (server/drafts.mjs). The owner's page is not limited by any of it, and the
// owner can switch the checks off for every board with "rules": "off" in projects.json; a session has
// no tool that does so.
import { config } from './store.mjs';

/// Characters nobody sees: colours of a terminal, control characters and those that turn the direction of the text.
export const clean = (v) => String(v ?? '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f\u2028\u2029]/g, ' ').replace(/[\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '');
/// Names that differ only in case, spaces or a dot at the end are one name.
export const sameName = (a, b) => { const f = (v) => clean(v).normalize('NFKC').toLowerCase().replace(/\s+/g, '').replace(/\.+$/, ''); return f(a) === f(b); };
/// Is this name the owner's? Nobody else may bear it, nor one that only looks like it.
export const ownersName = (name) => /^(?:the)?(?:owner|eier(?:en)?|you)$/.test(clean(name).normalize('NFKC').toLowerCase().replace(/0/g, 'o').replace(/[^\p{L}]/gu, ''));

// Letters of other alphabets, and digits, that look like the Latin ones.
const LOOKS = { 'а': 'a', 'α': 'a', 'с': 'c', 'ϲ': 'c', 'ԁ': 'd', 'і': 'i', 'ι': 'i', 'ı': 'i', 1: 'i', 'к': 'k', 'κ': 'k', 'ĸ': 'k', 'ӏ': 'i', 'п': 'n', 'ո': 'n', 'о': 'o', 'ο': 'o', 'օ': 'o', 'σ': 'o', 0: 'o', 'г': 'r', 'т': 't', 'τ': 't' };
/// The one rule for a name, on every way in. The coordinator is the board itself, so no agent speaks or reviews as it,
/// nor under a name with its name in it, or one misspelt. A task's number in front ("t034-coordinator-talk") says who it is.
export function checkName(name) {
  if (!/[\p{L}\p{N}]/u.test(clean(name)) || ownersName(name) || (!/^t\d{3,4}[a-z]?-/i.test(name) && /[ck]oord[il]nat[eo]r/.test([...clean(name).normalize('NFKD').toLowerCase()].map((c) => LOOKS[c] ?? c).join('').replace(/[^\p{L}]/gu, '')))) throw new Error('Say who you are: a name of your own, such as t012. "owner", "you" and "coordinator" are taken.');
}

/// The same words stand in AGENTS.md and in the guide or README.md; tests/rules.test.mjs holds them together.
export const RULES = [
  'Talk to the coordinator in plain words: ask it for work, and tell it what you start, find, get stuck on, leave and finish. It does the paperwork. A task is yours when it says so.',
  'Done means you ran a check. Say which, what it gave, and what you could not check.',
  'Someone else reviews your work, never you.',
  'Only the owner decides what is public, costs money, cannot be undone or is a matter of taste. Ask through the coordinator, with what you would pick and why.',
  'Leave tasks in "Later" and the owner\'s own words as they are.',
];
export const rulesText = () => ['Rules for agents:', ...RULES.map((r, i) => `${i + 1}. ${r}`)].join('\n');
export const rulesOn = () => config().rules !== 'off';

const list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
// Words that say a thing is finished or fine, and nothing about how anybody knows.
const FILLER = /^(?:no|not|nothing|nei|i|we|it|its|it's|is|was|are|the|a|an|and|all|now|this|that|task|row|work|everything|every|thing|yes|ok|okay|good|fine|great|nice|well|done|finished|finish|complete|completed|ready|works|working|worked|looks|look|seems|fixed|solved|perfect|perfectly|lgtm|sure|right|correct|as|expected|should|be|to|me|see|above|below|chat|title|note|same|tbd|tba|todo|do|na|none|unknown|later|fixme|x+|will|would|might|may|probably|i['’]m|ferdig|bra|alt|virker|det|er)$/i;
const HOPED = /\b(?:tests? (?:should|will|would|might|may|ought to)(?: all)? (?:pass|work)\b|testene (?:bør|burde|skal|vil) (?:bestå|virke)(?!\p{L}))/giu;
/// Is there nothing in these words but "done" and "fine"?
export const nothing = (v) => typeof v !== 'string' || !(v.replace(/\bn\/a\b/gi, '').replace(HOPED, '').match(/[\p{L}\p{N}][\p{L}\p{N}'’_.-]*/gu) ?? []).some((w) => !FILLER.test(w.replace(/[.’'-]+$/, '')));
/// Nothing written, or only a placeholder such as "TBD".
export const blank = (v) => !/[\p{L}\p{N}]/u.test(String(v ?? '')) || /^\s*(?:tbd|tba|todo|n\/?a|none|unknown|fixme|x+|see (?:above|below|chat|title|note)|same as (?:above|title))[\s.!]*$/i.test(String(v));
export const empty = (v) => !list(v).some((x) => !blank(x));

// The board does not judge whether evidence is true: the agent that reviews the work does, by running the check. It
// refuses only what numbers say on their own: tests that failed, or an exit code other than 0, not explained beside it.
const FAILS = /(?<![\p{L}\p{N}.,#/"“«-])(?<!\b(?:the|these|those|fixed|mended|line|step|test|case|version|node|de|rettet|linje|steg) )(?:(\d{1,6})(?:\/\d+| (?:of|av) \d+)?\s+(?:tests?\s+|tester\s+)?)?(?:fail(?:ed|s|ing|ures?)?|feil(?:et|er)?)(?![\p{L}\p{N}])(?:\s*[:=]?\s*(\d{1,6})(?![\p{L}\p{N}]|\.\d|\s+(?:times|ganger)))?(?=(\s+(?!(?:tests?|tester|checks?|specs?|and|og|in|i|of|av|with|med|but|men|on|på)(?!\p{L}))\p{L})?)/giu;
const EXITS = /\b(?:exit(?:ed|s)?|avsluttet)(?:\s+(?:with|code|status|med|kode))*\s*[:=]?\s*(-?\d{1,4})(?![\p{L}\p{N}]|\.\d|\s+(?:times|ganger|on|for|when|if|without|as|på|når|ved|uten|som)(?!\p{L}))/giu;
const EXPLAINED = /(?<!\p{L})(?:before|earlier|previous(?:ly)?|old|already|known|unrelated|expected|on purpose|on main|reproduced|without|(?:wrong|bad|invalid|missing|refus\p{L}*)|(?:fixed|mended) (?:it|them|both|that)|før|kjente?|tidligere|gam(?:mel|le)|allerede|forventet|urelatert|med vilje|uten|feil bruk|rettet (?:den|dem|begge))(?!\p{L})/iu;
function failed(text) {
  if (EXPLAINED.test(text)) return '';
  const fails = [...text.matchAll(FAILS)].map((m) => { const n = [m[1], /^feil$/i.test(m[0].match(/\p{L}+/gu)?.at(-1) ?? '') ? undefined : m[2]].filter((x) => x !== undefined); return n.length && (m[2] !== undefined || !m[3]) ? { n: Math.min(...n.map(Number)), said: m[0] } : null; }).filter(Boolean);
  const exits = [...text.matchAll(EXITS)].map((m) => ({ n: Number(m[1]), said: m[0] }));
  return [...fails, exits.at(-1)].find((x) => x?.n)?.said.replace(/\s+/g, ' ').trim() ?? '';
}
/// Why these words finish nothing, or null.
export function whyNot(text) {
  if (nothing(text)) return 'say which check you ran and what it gave, for example "node --test: 41 pass, 0 fail" or "opened the page and saw the new button".';
  const said = failed(text); return said ? `it says "${said}". If that has nothing to do with this task, say so ("known from before").` : null;
}
/// Evidence somebody gave as evidence, and what a reviewer found. Whether it is true, the next agent finds out.
export function checkEvidence(text) { const why = whyNot(text); if (why) throw new Error(`Done needs evidence: ${why}`); }
export function checkReview(verdict, note) {
  const why = verdict === 'passed' ? whyNot(note) : nothing(note) ? 'say what you checked yourself and what it showed.' : null;
  if (why) throw new Error(`A review needs a check of your own: ${why}`);
}

/// What a row still lacks. Never a reason to refuse it: the coordinator drafts it.
export const rowGaps = (row) => [...(row.source === 'owner' ? [] : ['note']), 'acceptance', 'verify', 'files'].filter((k) => empty(row[k]));
/// A change may not empty a field that somebody filled in.
export function checkRowChange(patch) {
  const gone = ['title', 'note', 'acceptance', 'verify', 'files', 'outOfScope'].filter((k) => Object.hasOwn(patch ?? {}, k) && empty(patch[k]));
  if (gone.length) throw new Error(`This would empty ${gone.join(', ')}. Leave out what you do not change, or say what goes there instead.`);
}

// What only the board writes about a task. An agent has a command for each: finish, review, claim, log.
const BOARDS = ['review', 'doneBy', 'doneAt', 'attempts', 'worked', 'touched', 'log', 'claim', 'startedAt', 'evidence'];
/// A state nobody knows would hide a task from everyone.
export function checkStatus(patch) {
  if (patch?.status !== undefined && !['todo', 'in_progress', 'waiting', 'done', 'dropped'].includes(patch.status)) throw new Error('status is todo, in_progress, waiting, done or dropped');
}
/// `add` and `update` without --force change what a task says, not who did it or who checked it.
export function checkBoardsOwn(patch) {
  const keys = [...Object.keys(patch ?? {}), ...Object.keys(patch?.$append ?? {})], bad = keys.find((k) => BOARDS.includes(k)) ?? ['status', 'systems'].find((k) => Object.hasOwn(patch?.$append ?? {}, k));
  if (bad) throw new Error(`"${bad}" is written by the board itself: use finish, review, claim or log (or --force for an owner correction).`);
  if (patch?.status === 'done') throw new Error('Use finish to mark a row done: it needs --evidence of how the work was checked (or --force for an owner correction).');
}

/// What the board adds to the log when an agent says its task touches no files after all.
export const NO_FILES = '(Says now that no file is touched;';
// Lines the board writes itself are not work, nor is the note given with a claim.
const ROUTINE = /^(?:claimed|assigned by coordinator|released(?: on [^:]+)?(?:: .*)?|asked: .*|done: .*|review (?:passed|failed): .*|changed with --force: .*|set from the page: .*)$/s;
/// For finishing many rows at once at a release, where nobody says for each what was checked.
export function checkProgress(doc, no, system, by) {
  const now = by && typeof by === 'object' ? by : { name: by }, own = (l) => (l.session || now.session ? l.session === now.session : l.by === now.name); // a late note counts for the run that wrote it
  const reopened = doc.ownerAction?.what === 'reopened' ? Date.parse(doc.ownerAction.at) || 0 : 0;
  const since = Math.max(Date.parse(doc.startedAt) || 0, reopened);
  const worked = list(doc.log).some((l) => l && !ROUTINE.test(String(l.text)) && !nothing(String(l.text).split(NO_FILES)[0]) && !(Date.parse(l.at) < since)
    && !l.start && !l.aside && !(l.late && !own(l)) && !(system && l.system && l.system !== system));
  if (!worked) throw new Error(`${no} cannot be finished: its log shows no work. Say what you did and found first.`);
}

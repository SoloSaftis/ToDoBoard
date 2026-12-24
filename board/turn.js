// Whose turn it is on a task, in one line. One answer for the rows, the columns, the map, For you and the agents' own tools.
// `row` as one system sees it. `o`: now, blockers (numbers it waits for), name (an agent's friendly name), agent (words for an agent).
(function () {
  const time = (v) => (typeof v === 'number' ? v : Date.parse(v)) || 0, list = (v) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === 'object');
  const asks = (row) => !!(row.decision && row.decision.question && !row.decision.answer), owners = (row) => row.owner === 'owner' || row.owner === 'you';
  const closed = (row) => row.status === 'done' || row.status === 'dropped';
  /// The owner's notes no agent has read yet.
  const unread = globalThis.smiaUnread = (row) => (closed(row) ? [] : list(row.comments).filter((c) => c.by === 'owner' && !c.read));
  /// The owner gave the task back and nobody has taken it since: { at, what, text }, or null.
  const back = globalThis.smiaBack = function (row) {
    if (closed(row) || asks(row) || owners(row)) return null;
    const b = row.handedBack, d = row.decision; if (b && b.at && !b.taken && row.status !== 'waiting') return b;
    if (row.status !== 'waiting') return null;
    // Older lists: the words came, but the task was left waiting.
    if (d && d.blocking && d.answer) return { at: d.answeredAt, what: 'answer', text: String(d.answer) };
    const said = unread(row).at(-1), last = list(row.log).at(-1);
    return said && time(said.at) > Math.max(time(last && last.at), time(row.look && row.look.at)) ? { at: said.at, what: 'back', text: String(said.text || '') } : null;
  };
  const clock = globalThis.smiaClock = function (value, now) {
    const d = new Date(time(value)), two = (n) => String(n).padStart(2, '0'), at = two(d.getHours()) + ':' + two(d.getMinutes());
    return d.toDateString() === new Date(now || Date.now()).toDateString() ? at : d.getDate() + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()] + ' ' + at;
  };
  const ago = (m) => (m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + ' h ago' : Math.floor(m / 1440) + ' d ago');
  globalThis.smiaTurn = function (row, o) {
    o = o || {}; const now = o.now || Date.now(), name = o.name || String, d = row.decision || {}, waits = o.blockers || [];
    const you = o.agent ? 'the owner' : 'you', yours = o.agent ? 'The owner\'s turn: ' : 'Your turn: ', by = (id, other) => (id ? name(String(id)) : other), turn = (need, words, mine) => ({ need, words, yours: !!mine });
    if (row.status === 'dropped') return turn('dropped', 'Not needed any more');
    if (row.status === 'done') {
      const r = row.review || {}, made = by(row.doneBy || r.maker, '');
      return r.state === 'waiting' ? turn('review', 'Finished' + (made ? ' by ' + made : '') + ', nobody else has checked it yet')
        : turn('done', r.state === 'passed' ? 'Done, checked by ' + (r.by === 'owner' ? you : by(r.by, 'another agent')) : 'Done' + (made ? ' by ' + made : ''));
    }
    if (asks(row)) return turn('wait', yours + by(d.from, 'an agent') + ' asks ' + you, true);
    const b = back(row);
    if (row.status === 'waiting' && !b) return turn('wait', owners(row) ? yours + 'say if this may start' : yours + by((row.look && row.look.by) || (list(row.log).at(-1) || {}).by, 'an agent') + ' wants ' + you + ' to look at this', true);
    const s = globalThis.smiaSilence(row, now);
    if (s) return s.quiet ? turn('quiet', name(s.by) + ' has it, but has written nothing for ' + ago(s.minutes).replace(' ago', ''), owners(row)) : turn('work', name(s.by) + ' is on it, last word ' + ago(s.minutes), owners(row));
    if (String(row.section || '').trim().toLowerCase() === 'later') return turn('later', 'Put aside for later', owners(row));
    if (owners(row)) return turn('mine', yours + 'this one is ' + (o.agent ? 'the owner\'s' : 'yours') + ' to do', true);
    if (row.source === 'owner' && !row.triaged) return turn('inbox', 'New, an agent reads it first');
    if (b) return turn(waits.length ? 'blocked' : 'ready', 'Handed back ' + clock(b.at, now) + (waits.length ? ', then waits for ' + waits.join(', ') : ', waiting for an agent'));
    if (waits.length) return turn('blocked', 'Waits for ' + waits.join(', '));
    return turn('ready', row.startRequested ? 'Ready, waiting for an agent to start' : 'Ready, nobody has taken it');
  };
})();

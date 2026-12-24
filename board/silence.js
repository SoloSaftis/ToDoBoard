// How long the agent on a task has been silent. One answer for the board, the office and the agent cards.
// Counted from the last thing the holder wrote since it took the task: a renewed claim is a sign of life, not news.
// Null when nobody holds the task. `row` as one system sees it.
globalThis.smiaSilence = function (row, now) {
  const at = now || Date.now(), claim = row && row.claim, time = (v) => (typeof v === 'number' ? v : Date.parse(v)) || 0;
  if (!claim || !claim.by || time(claim.until) <= at) return null;
  const last = (Array.isArray(row.log) ? row.log : []).filter((l) => l && (l.by === claim.by || (claim.names || []).includes(l.by)) && time(l.at) >= time(claim.at) && !(row.system && l.system && l.system !== row.system)).at(-1);
  const since = time(last ? last.at : claim.at), minutes = Math.max(0, Math.floor((at - since) / 60000));
  return { by: claim.by, since, minutes, quiet: minutes >= 20, words: last && !last.start ? String(last.text || '') : '' };
};

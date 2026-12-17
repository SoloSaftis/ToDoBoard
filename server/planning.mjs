// Local calendar dates stay valid for the whole deadline day.
export function validDate(value) {
  return typeof value === 'string' && /^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}

export function effortFor(t) {
  if (['low', 'medium', 'high'].includes(t.effort)) return t.effort;
  const count = key => Array.isArray(t[key]) ? t[key].length : 0;
  const title = String(t.title || '');
  if (count('files') >= 4 || count('subtasks') >= 5 ||
      /\b(security|auth|encryption|migration|firmware|kernel|boot|recovery|firewall|vpn|rollback|architecture)\b/i.test(title)) return 'high';
  if (t.kind !== 'bug' && count('files') <= 1 && count('subtasks') <= 1 &&
      /\b(typos?|spelling|copyedit|rename|readme|labels?|formatting)\b/i.test(title)) return 'low';
  return 'medium';
}

export function today(at) {
  const date = new Date(at);
  return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
}

export function checkPlan(patch) {
  if (Object.hasOwn(patch, 'deadline') && patch.deadline !== '' && !validDate(patch.deadline)) throw new Error('Use a valid YYYY-MM-DD deadline or clear it.');
  if (Object.hasOwn(patch, 'pace') && !['relaxed','normal','fast'].includes(patch.pace)) throw new Error('Invalid pace.');
  if (Object.hasOwn(patch, 'effort') && !['auto','low','medium','high'].includes(patch.effort)) throw new Error('Invalid effort.');
}

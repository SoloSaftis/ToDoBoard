const SECONDS = { h: 3600, m: 60, s: 1 };

export function parseDuration(text) {
  if (typeof text !== 'string') throw new Error('text must be a string');
  const t = text.trim();
  // Parts are <digits><unit>, with spaces allowed only between parts.
  if (!/^\d+[a-z]( *\d+[a-z])*$/.test(t)) throw new Error(`bad duration "${text}"`);
  let total = 0;
  let last = -1;
  for (const [, digits, unit] of t.matchAll(/(\d+)([a-z])/g)) {
    if (!(unit in SECONDS)) throw new Error(`unknown unit ${unit}`);
    const rank = 'hms'.indexOf(unit);
    if (rank <= last) throw new Error(`unit ${unit} out of order or repeated`);
    last = rank;
    total += Number(digits) * SECONDS[unit];
  }
  return total;
}

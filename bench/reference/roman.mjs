const TABLE = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];

export function toRoman(n) {
  if (!Number.isInteger(n) || n < 1 || n > 3999) throw new RangeError('1 to 3999 only');
  let out = '';
  for (const [value, letters] of TABLE) while (n >= value) { out += letters; n -= value; }
  return out;
}

export function fromRoman(text) {
  if (typeof text !== 'string' || !/^[MDCLXVI]+$/.test(text)) throw new Error('not a roman numeral');
  const values = { M: 1000, D: 500, C: 100, L: 50, X: 10, V: 5, I: 1 };
  let total = 0;
  for (let i = 0; i < text.length; i += 1) {
    const v = values[text[i]];
    total += v < (values[text[i + 1]] ?? 0) ? -v : v;
  }
  // Only the standard form counts: it must read back exactly.
  if (total < 1 || total > 3999 || toRoman(total) !== text) throw new Error('not a standard roman numeral');
  return total;
}

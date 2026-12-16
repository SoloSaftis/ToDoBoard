export function wrapText(text, width) {
  if (!Number.isInteger(width) || width < 1) throw new RangeError('width must be an integer of at least 1');
  const lines = [];
  let line = '';
  for (const word of String(text).split(/ +/).filter(Boolean)) {
    if (word.length > width) {
      if (line) { lines.push(line); line = ''; }
      let rest = word;
      while (rest.length > width) { lines.push(rest.slice(0, width)); rest = rest.slice(width); }
      line = rest;
    } else if (!line) line = word;
    else if (line.length + 1 + word.length <= width) line += ` ${word}`;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
}

export function parseCsvLine(line) {
  const fields = [];
  let i = 0;
  for (;;) {
    let field = '';
    if (line[i] === '"') {
      i += 1;
      for (;;) {
        if (i >= line.length) throw new Error('unclosed quote');
        if (line[i] === '"') {
          if (line[i + 1] === '"') { field += '"'; i += 2; continue; }
          i += 1;
          break;
        }
        field += line[i]; i += 1;
      }
      if (i < line.length && line[i] !== ',') throw new Error('text after a closing quote');
    } else {
      while (i < line.length && line[i] !== ',') { field += line[i]; i += 1; }
    }
    fields.push(field);
    if (i >= line.length) return fields;
    i += 1; // the comma
  }
}

// Where every box and arrow of the board's Flow goes: from left to right, each task after the ones it waits for.
// Only arithmetic: nothing here reads the page or the board, so the same tasks always give the same map.
// items: [{ id, after: [ids], h }] with h the height of the box; room: the width there is.
// Gives { at: Map(id → { x, y, h, col }), w, lines: [{ from, to, d, back }], loose: [ids], width, height }.
globalThis.smiaFlow = function (items, room) {
  const GAP = 46, BETWEEN = 14, cells = new Map(items.map((t) => [t.id, { id: t.id, h: t.h, col: 0, before: [], after: [] }])), back = [];
  for (const t of items) cells.get(t.id).wants = [...new Set(t.after)].map((id) => cells.get(id)).filter(Boolean);
  // How far to the right: one step past the last task it waits for. An arrow that closes a ring is set aside and drawn around.
  const state = new Map(), link = (a, b) => { b.before.push(a); a.after.push(b); };
  for (const start of cells.values()) {
    if (state.has(start)) continue;
    const path = [[start, 0]]; state.set(start, 1);
    while (path.length) {
      const top = path.at(-1), [cell, n] = top, dep = cell.wants[n]; top[1]++;
      if (!dep) { cell.col = cell.before.reduce((m, b) => Math.max(m, b.col + 1), 0); state.set(cell, 2); path.pop(); if (path.length) link(cell, path.at(-1)[0]); }
      else if (state.get(dep) === 1) back.push([dep, cell]);
      else if (state.get(dep) === 2) link(dep, cell);
      else { state.set(dep, 1); path.push([dep, 0]); }
    }
  }
  const ring = new Set(back.flat()), drawn = [], loose = [];
  for (const c of cells.values()) if (c.before.length || c.after.length || ring.has(c)) drawn.push(Object.assign(c, { up: [], down: [] })); else loose.push(c.id);
  // The tasks that belong together start next to each other. An arrow past a column gets a narrow place of its own in it.
  const layers = [], put = (c) => { (layers[c.col] ??= []).push(c); return c; }, placed = new Set(), through = new Map(), routes = [];
  for (const start of drawn) { const next = [start]; while (next.length) { const c = next.pop(); if (placed.has(c)) continue; placed.add(put(c)); next.push(...[...c.after, ...c.before].reverse()); } }
  for (const b of drawn) for (const a of b.before) {
    const way = [a];
    for (let col = a.col + 1; col < b.col; col++) { const key = col + ' ' + a.id; let v = through.get(key); if (!v) through.set(key, v = put({ h: 4, col, up: [], down: [], thin: true })); way.push(v); }
    way.push(b); for (let i = 1; i < way.length; i++) if (!way[i].up.includes(way[i - 1])) { way[i].up.push(way[i - 1]); way[i - 1].down.push(way[i]); }
    routes.push(way);
  }
  // Fewer crossings: each column in the order of what it is tied to, there and back a few times.
  const mean = (list, f, or) => (list.length ? list.reduce((s, x) => s + f(x), 0) / list.length : or);
  layers.forEach((l) => l.forEach((c, i) => { c.i = i; }));
  for (let turn = 0; turn < 6; turn++) for (const layer of turn % 2 ? [...layers].reverse() : layers) { for (const c of layer) c.key = mean(turn % 2 ? c.down : c.up, (x) => x.i / layers[x.col].length, c.i / layer.length); layer.sort((a, b) => a.key - b.key || a.i - b.i); layer.forEach((c, i) => { c.i = i; }); }
  // As near to the middle of its neighbours as the others in the column allow, never on top of one another.
  const settle = (layer, side) => {
    let off = 0, i = 0; const blocks = [];
    layer.forEach((c, n) => {
      if (n) off += layer[n - 1].h + (c.thin || layer[n - 1].thin ? 9 : BETWEEN); c.off = off;
      blocks.push({ at: mean(side ? c[side] : [], (x) => x.y + x.h / 2, side ? c.y + c.h / 2 : off + c.h / 2) - c.h / 2 - off, n: 1 });
      while (blocks.length > 1 && blocks.at(-2).at > blocks.at(-1).at) { const b = blocks.pop(), a = blocks.at(-1); a.at = (a.at * a.n + b.at * b.n) / (a.n + b.n); a.n += b.n; }
    });
    for (const b of blocks) for (let n = 0; n < b.n; n++, i++) layer[i].y = b.at + layer[i].off;
  };
  layers.forEach((l) => settle(l)); for (const side of ['up', 'down', 'up']) (side === 'up' ? layers : [...layers].reverse()).slice(1).forEach((l) => settle(l, side));
  const all = layers.flat(), top = all.reduce((m, c) => Math.min(m, c.y), Infinity), edge = back.length ? 24 : 0, count = layers.length || 1;
  const w = Math.round(Math.max(172, Math.min(330, (room - 2 * edge - GAP * (count - 1)) / count)));
  for (const c of all) { c.y = Math.round(c.y - top); c.x = edge + c.col * (w + GAP); }
  let height = all.reduce((m, c) => Math.max(m, c.y + c.h), 0);
  // Arrows leave from the middle of the right side and arrive side by side on the left.
  const arriving = new Map(), middle = (c) => c.y + c.h / 2, port = new Map();
  for (const way of [...routes, ...back]) { const b = way.at(-1); if (!arriving.has(b)) arriving.set(b, []); arriving.get(b).push(way); }
  for (const [b, ways] of arriving) { ways.sort((p, q) => middle(p.at(-2)) - middle(q.at(-2))); const step = Math.min(13, (b.h - 16) / ways.length); ways.forEach((way, i) => port.set(way, Math.round((middle(b) + (i - (ways.length - 1) / 2) * step) * 10) / 10)); }
  const head = 'm-6 -4.5 6 4.5 -6 4.5', curve = (x, y, X, Y) => `C${(x + X) / 2} ${y} ${(x + X) / 2} ${Y} ${X} ${Y}`;
  const lines = routes.map((way) => {
    let x = way[0].x + w, y = middle(way[0]), d = `M${x} ${y}`; const b = way.at(-1);
    for (const c of way.slice(1, -1)) { d += curve(x, y, c.x, middle(c)); x = c.x + w; y = middle(c); d += `H${x}`; }
    return { from: way[0].id, to: b.id, d: d + curve(x, y, b.x, port.get(way)) + head, back: false };
  });
  back.forEach((way, n) => { // around, below everything
    const [a, b] = way, side = 8 + (n % 4) * 3; height += n ? 9 : 14;
    lines.push({ from: a.id, to: b.id, d: `M${a.x + w} ${middle(a)}H${a.x + w + side}V${height}H${b.x - side - 5}V${port.get(way)}H${b.x}${head}`, back: true });
  });
  return { at: new Map(drawn.map((c) => [c.id, { x: c.x, y: c.y, h: c.h, col: c.col }])), w, lines, loose, width: 2 * edge + count * w + (count - 1) * GAP, height: height + (back.length ? 4 : 0) };
};

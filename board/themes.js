// Which colours Smia and the board wear: the choice, kept on this computer, and what follows from it. The colours
// themselves are in palettes.js. Both run before the page is drawn, so nothing flashes in other colours first.
// With data-paint on its <script> this also paints the page; the board paints itself from what alone() says.
(function () {
  const COLOURS = 'smia-colours', MODE = 'todoboard-theme', DESKTOP = 'smia-desktop-look', DESK = 'desktop';
  const { order, themes } = globalThis.smiaPalettes, NAMES = order.split(' '), HEX = /^#[0-9a-f]{6}$/i, MODES = [['system', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']];
  const night = globalThis.matchMedia?.('(prefers-color-scheme: dark)'), root = globalThis.document?.documentElement, paints = globalThis.document?.currentScript?.hasAttribute('data-paint');

  // ---- What is kept. A private window keeps nothing: then the choice lasts as long as the page.
  const session = new Map();
  const recall = (k) => { try { return localStorage.getItem(k); } catch { return session.get(k) ?? null; } };
  const keep = (k, v) => { session.set(k, v); try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* this page only */ } };

  // ---- Colours: a few are worked out from the twelve of a palette, so that a new palette needs no more than those.
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), hex = (c) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, t) => hex(rgb(a).map((x, i) => x + (rgb(b)[i] - x) * t));
  const light = (h) => { const l = rgb(h).map((x) => (x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const reads = (c, on, need) => on.every((b) => contrast(c, b) >= need);
  /// The colour as wanted, or nearer the words' own colour until it reads on all of these.
  const readable = (want, fg, on, need) => { for (let t = 0; t < 1; t += 0.04) { const c = mix(want, fg, t); if (reads(c, on, need)) return c; } return fg; };
  /// A soft background in this colour, as strong as wanted while all of these words can be read on it.
  const soft = (want, card, words, need, most) => { for (let t = most; t > 0; t -= 0.01) { const c = mix(card, want, t); if (words.every((w) => contrast(w, c) >= need)) return c; } return card; };
  // The sixteen colours of a terminal, as words on a card.
  const ANSI = ['#2e3436', '#cc3333', '#3fa34d', '#c4a000', '#3465a4', '#a347ba', '#2aa1b3', '#d3d7cf', '#6e7375', '#ef5050', '#5fd16d', '#e5c43c', '#6a9eef', '#c27ad6', '#4fd0e0', '#f4f4f2'];
  function full(c, need = 4.5) {
    const dark = light(c.bg) < 0.18, places = [c.bg, c.side, c.card], own = { 'on-act': '#ffffff', ...c };
    own.edge = readable(mix(c.muted, c.card, 0.2), c.fg, places, 3);
    const clear = need > 4.5 ? need + 2 : need; // room for the soft backgrounds under them
    own['hl-k'] = readable(dark ? '#bca2ff' : '#6b3fc4', c.fg, places, clear); own['hl-f'] = readable(dark ? '#69cdd6' : '#0a6978', c.fg, places, clear);
    const words = [c.fg, c.muted, c.on, c.warn, c.bad, own['hl-k'], own['hl-f']];
    own.add = soft('#26a66e', c.card, words, need, 0.18); own.del = soft('#d73c50', c.card, words, need, 0.16); own.hover = soft(c.fg, c.card, words, need, 0.07);
    ANSI.forEach((a, i) => { own['ansi-' + i] = readable(a, c.fg, [c.card], need); });
    return { dark, need, colours: own };
  }
  const made = new Map();
  function palette(id, dark) { const k = id + dark; if (!made.has(k)) { const t = themes[id], hexes = t[dark ? 'dark' : 'light'].split(' '); made.set(k, full(Object.fromEntries(NAMES.map((n, i) => [n, hexes[i]])), t.need)); } return made.get(k); }

  // ---- The desktop's own colours, when Smia can read them. The last ones are kept, to have them before the first picture.
  function desktop() {
    let d; try { d = JSON.parse(recall(DESKTOP)); } catch { return null; }
    const c = d?.desktop && d.colours && Object.fromEntries(Object.entries(d.colours).map(([k, v]) => [k.replace(/^--/, ''), v]));
    if (!c || !NAMES.every((n) => n === 'on-act' || HEX.test(c[n]))) return null;
    return { name: String(d.name || ''), font: /^[\p{L}\p{N} ._-]{1,60}$/u.test(d.font) ? `"${d.font}", system-ui, sans-serif` : '', ...full(Object.fromEntries(Object.entries(c).filter(([, v]) => HEX.test(v)))), dark: Boolean(d.dark) };
  }
  async function readDesktop() {
    try { const r = await fetch('/api/look'); if (!r.ok) return; const d = await r.json(), text = d?.desktop ? JSON.stringify(d) : null; if (text !== recall(DESKTOP)) { keep(DESKTOP, text); tell(); } } catch { /* the server is restarting */ }
  }

  // ---- The choice
  const mode = () => { const m = recall(MODE); return m === 'light' || m === 'dark' ? m : 'system'; };
  const known = (id) => (id === DESK ? Boolean(desktop()) : Boolean(id) && Object.hasOwn(themes, id));
  /// The colours that were chosen. Before anybody chose, or when that theme is gone: the desktop's where Smia follows it, else the green.
  /// A board on its own never followed the desktop, so there it is the green.
  function chosen(alone) { const id = recall(COLOURS); if (known(id)) return id; return !alone && mode() === 'system' && desktop() ? DESK : 'green'; }
  const isDark = () => { const m = mode(); return m === 'system' ? Boolean(night?.matches) : m === 'dark'; };
  const worn = (id) => (id === DESK ? desktop() : { font: '', ...palette(id, isDark()) });
  /// What a window of Smia wears now: { dark, need, font, colours }.
  const look = () => worn(chosen());
  /// The same for a board on its own, or null for its own green, which is in its page.
  const alone = () => { const id = chosen(true); return id === 'green' ? null : worn(id); };
  /// Choose colours, light or dark, or both. The colours worn now are written down too, so that a change of light or dark never changes them.
  function choose({ colours, mode: m }, lone) {
    const id = known(colours) ? colours : chosen(lone); keep(COLOURS, id);
    if (MODES.some(([x]) => x === m)) keep(MODE, m); tell();
  }

  // ---- Everything that shows colours is told, in this window and in every other one.
  const listeners = new Set();
  function tell() { paint(); for (const fn of [...listeners]) fn(); }
  let painted = [];
  function paint() {
    if (!paints) return; const l = look(); for (const k of painted) root.style.removeProperty(k); painted = [];
    const put = (k, v) => { root.style.setProperty(k, v); painted.push(k); };
    for (const [k, v] of Object.entries(l.colours)) put('--' + k, v);
    put('color-scheme', l.dark ? 'dark' : 'light'); if (l.font) put('font-family', l.font); root.setAttribute('data-theme', l.dark ? 'dark' : 'light');
  }
  night?.addEventListener('change', tell);
  globalThis.addEventListener?.('storage', (e) => { if ([null, COLOURS, MODE, DESKTOP].includes(e.key)) tell(); });

  /// For the search (Ctrl+K): each choice as a line of its own.
  const choices = () => [...(desktop() ? [[DESK, { name: 'My desktop', about: 'Follows your desktop theme' }]] : []), ...Object.entries(themes)].map(([id, t]) => ({ id, name: t.name, about: t.about }));
  const commands = () => [...choices().map((c) => ['Colours: ' + c.name, 'Look', () => choose({ colours: c.id })]), ...(chosen() === DESK ? [] : MODES).map(([m, n]) => ['Light or dark: ' + n, 'Look', () => choose({ mode: m })])];
  globalThis.smiaThemes = { DESK, MODES, themes, contrast, palette, choices, commands, chosen, mode, isDark, worn, look, alone, choose, desktop, readDesktop, on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
  paint();
  // The board's own style sheet comes later in its page: until then its window has the right background too.
  if (root && !paints) { root.style.background = (globalThis.parent && globalThis.parent !== globalThis ? look() : alone() ?? worn('green')).colours.bg; document.addEventListener('DOMContentLoaded', () => { root.style.background = ''; }, { once: true }); }
})();

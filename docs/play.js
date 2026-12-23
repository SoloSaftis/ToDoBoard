// The small board on this page: made-up tasks, robots that follow a script, and one loaf of bread.
// Everything happens here. Nothing is sent, and no AI is called.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id), colours = globalThis.boardColours;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const clock = () => new Date().toTimeString().slice(0, 5);

  // ---- The tasks
  const ROBOTS = { Pip: 1, Iris: 5, Kit: 2, Rowan: 0 };
  let tasks, loaf, open, view = 'list', run = 0, draft = '', undo = null, message = '', reading = null;
  const QUESTION = { ask: 'How many orders fit in a quarter of an hour?', why: 'Suggested: 8. The baker packs a bag in under two minutes.', options: ['8', '12'] };
  function fresh() {
    run++; undo = null; draft = ''; message = ''; loaf = {};
    const t = (no, title, need, line, who, x) => ({ no, title, need, line, who, after: [], log: [], ...x });
    tasks = [
      t(3, 'Draw the loaf for the shop sign', 'you', 'Your turn: Pip wants you to look at this', 'Pip', { says: 'Is this the right loaf for the sign?', log: ['A long loaf reads better than a round one when it is small.'] }),
      t(4, 'Choose a time to pick up the bread', 'work', 'Iris is on it, last word 2 min ago', 'Iris', { log: ['Two people can no longer take the last place at once.'] }),
      t(5, 'Say “sold out” when the last loaf is gone', 'work', 'Kit is on it, last word 4 min ago', 'Kit', { log: ['The page changes within a second after the last loaf is sold.'] }),
      t(17, 'Paint the sign over the door', 'blocked', 'Waits for #003', '', { after: [3] }),
      t(8, 'Print a slip for each order', 'blocked', 'Waits for #004', '', { after: [4] }),
      t(13, 'Try a whole order on a phone', 'blocked', 'Waits for #005, #008', '', { after: [5, 8] }),
    ];
    open = 3; place = {}; shelf = 1; render(); say('');
  }
  const get = (no) => tasks.find((t) => t.no === no), num = (no) => '#' + String(no).padStart(3, '0');
  const set = (no, x) => { Object.assign(get(no), x); render(); };
  const work = (no, who, word) => { const t = get(no); t.log.push(word); set(no, { need: 'work', who, line: who + ' is on it, last word just now' }); };
  const later = (ms, f) => { const mine = run; setTimeout(() => { if (mine === run) f(); }, ms); };
  const say = (text) => { $('said').textContent = text; };

  // ---- What Pip can draw. Words are looked for in what the visitor wrote.
  const CAN = [
    ['seeds', /seed|sesame|poppy/i, 'Put seeds on the crust.'], ['smile', /smil|face|happy|eyes|friendl/i, 'Gave it a face.'], ['big', /big|large|huge/i, 'Made it bigger.'],
    ['steam', /steam|hot|warm|fresh/i, 'It is just out of the oven now.'], ['butter', /butter/i, 'Put butter on top.'], ['dark', /dark|brown|crust|burn/i, 'Baked the crust darker.'],
    ['pale', /pale|light/i, 'Baked it for a shorter time.'], ['hat', /hat|cap|baker/i, 'It wears a baker’s hat.'], ['plain', /plain|simple|less|remove|without|start over/i, 'Back to a plain loaf.'],
  ];
  function read(text) {
    const found = CAN.filter(([, r]) => r.test(text));
    if (found.some(([k]) => k === 'plain')) { loaf = {}; return ['Back to a plain loaf.']; }
    for (const [k] of found) { loaf[k] = true; if (k === 'dark') loaf.pale = false; if (k === 'pale') loaf.dark = false; }
    return found.map((f) => f[2]);
  }

  // ---- What you can do
  function sendBack() {
    const text = $('words').value.trim();
    if (!text) { message = 'What should change? Write it here, then press Send back.'; render('words'); return; }
    draft = text; hand('back', text, 'Sent back. An agent takes it in a moment. You can still undo.');
    const mine = undo;
    later(4200, () => { if (undo !== mine) return; undo = null;
      work(3, 'Pip', 'Read what you wrote: “' + text + '”'); say('Pip has taken the task.');
      later(3000, () => { const did = read(text); draft = '';
        if (did.length) get(3).log.push(did.join(' '));
        set(3, { need: 'you', line: 'Your turn: Pip wants you to look at this', says: did.length ? did.join(' ') + ' Better?' : 'On this page I can only draw a few things: seeds, a smile, steam, butter, a hat, a darker crust, bigger. Which one?' }); say('Your turn again. ' + get(3).says); });
    });
  }
  function looksGood() {
    draft = $('words').value.trim(); hand('ok', draft, 'You said: looks good. You can still undo.');
    const mine = undo;
    later(3200, () => { if (undo !== mine) return; undo = null; draft = '';
      work(3, 'Pip', 'Saving the loaf in four sizes.'); say('Pip finishes the task.');
      later(2600, () => { finish(3, 'Pip', 'Opened the loaf at 24, 48, 96 and 400 pixels. It is clear in all four.');
        check(3, 'Pip', 'Printed it on a paper bag. It works in one colour.', () => {
          free(17, 'Ready, nobody has taken it');
          later(1600, () => work(17, 'Pip', 'Measuring the board over the door.'));
          later(2600, () => { set(4, { need: 'you', line: 'Your turn: Iris asks you', says: QUESTION.ask }); if (open === 3) { open = 4; render(); } say('Your turn: Iris asks you. ' + QUESTION.ask); });
        }); });
    });
  }
  function hand(what, text, word) {
    const t = get(3); undo = { need: t.need, line: t.line, says: t.says, text }; message = '';
    set(3, { need: 'ready', line: 'Handed back ' + clock() + ', waiting for an agent', says: what === 'ok' ? 'You said it looks good.' : 'You wrote: “' + text + '”' }); say(word); focus('undo');
  }
  function takeBack() { const u = undo; undo = null; draft = u.text; set(3, { need: u.need, line: u.line, says: u.says }); say('Taken back. It is your turn again.'); focus('words'); }
  function answer(o) {
    get(4).log.push('You answered: ' + o); work(4, 'Iris', 'A quarter of an hour closes after ' + o + ' orders.'); say('Answered. Iris goes on.'); focus('card');
    later(3600, () => { finish(4, 'Iris', 'Placed ' + (Number(o) + 1) + ' orders for ten o’clock. Number ' + (Number(o) + 1) + ' was offered a quarter past.');
      check(4, 'Iris', 'Tried it from two browsers at once. The last place went to one of them.', () => {
        free(8, 'Ready, nobody has taken it'); later(1500, () => { work(8, 'Iris', 'The slips come out sorted by pick-up time.'); say('Nothing needs you now. The agents work on.'); });
      }); });
  }
  function finish(no, who, proof) { set(no, { need: 'review', line: 'Finished by ' + who + ', nobody else has checked it yet', proof, who: '', says: '' }); say(num(no) + ' is finished by ' + who + '. Rowan checks it.'); }
  function check(no, who, note, then) {
    later(1000, () => { reading = who; aim(); });
    later(4200, () => { reading = null; shelf++; set(no, { need: 'done', line: 'Done, checked by Rowan', note }); say(num(no) + ' is done, checked by Rowan.'); then(); });
  }
  function free(no, line) { const t = get(no); if (t.after.every((n) => !get(n) || get(n).need === 'done')) set(no, { need: 'ready', line }); }

  // ---- Drawing the board
  const NEEDS = [['you', 'Needs you'], ['work', 'At work'], ['ready', 'Ready'], ['blocked', 'Blocked'], ['review', 'Not checked'], ['done', 'Done']], label = Object.fromEntries(NEEDS);
  let wanted = null; const focus = (key) => { wanted = key; render(); };
  function row(t) {
    const b = el('button', 'row ' + t.need); b.type = 'button'; b.dataset.key = 'row' + t.no; if (t.no === open) b.setAttribute('aria-current', 'true');
    b.append(el('span', 'num', num(t.no)), el('span', 'title', t.title), el('span', 'who', t.need === 'work' && view !== 'list' ? 'At work: ' + t.who : t.need === 'work' ? t.who : label[t.need]), el('span', 'line', t.need === 'work' && view === 'list' ? t.log.at(-1) : t.line));
    b.addEventListener('click', () => { open = t.no; render(); const r = $('card').getBoundingClientRect(); $('card').focus({ preventScroll: true }); if (r.bottom < 200 || r.top < -80) $('card').scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' }); });
    return b;
  }
  function group(name, list) { const g = el('div', 'group'), ol = el('ol'); g.append(el('h3', '', name + ' · ' + list.length)); for (const t of list) { const li = el('li'); li.append(row(t)); ol.append(li); } g.append(list.length ? ol : el('p', 'none', 'Nothing')); return g; }
  function board() {
    const box = $('tasks'), of = (...n) => tasks.filter((t) => n.includes(t.need));
    if (view === 'list') return box.replaceChildren(...NEEDS.map(([n, name]) => [name, of(n)]).filter(([, l]) => l.length).map((g) => group(...g)));
    if (view === 'columns') { const c = el('div', 'cols'); c.append(group('Needs you', of('you')), group('At work', of('work')), group('Ready', of('ready')), group('Blocked', of('blocked')), group('Finished', of('review', 'done'))); return box.replaceChildren(c); }
    const f = el('div', 'flow'); for (const col of [[3, 4, 5], [17, 8], [13]]) { const d = el('div'); d.append(...col.map((n) => row(get(n)))); f.append(d); }
    box.replaceChildren(f); arrows(f);
  }
  function arrows(f) {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), o = f.getBoundingClientRect(), at = (no) => { const r = f.querySelector(`[data-key=row${no}]`).getBoundingClientRect(); return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top, x: (r.left + r.right) / 2 - o.left, y: (r.top + r.bottom) / 2 - o.top }; };
    const down = innerWidth <= 720; svg.setAttribute('aria-hidden', 'true');
    for (const t of tasks) t.after.forEach((n, i) => {
      const a = at(n), b = at(t.no), off = (i - (t.after.length - 1) / 2) * 16; let d;
      if (down) { const x = b.x + off, m = (a.b + b.t) / 2; d = n === 5 ? `M${a.x} ${a.b}V${a.b + 14}H${o.width - 1}V${b.t - 18}H${x}V${b.t}` : `M${a.x} ${a.b}C${a.x} ${m} ${x} ${m} ${x} ${b.t}`; d += 'm-5 -7l5 7 5 -7'; }
      else { const y = b.y - off, m = (a.r + b.l) / 2, low = o.height - 8; d = n === 5 ? `M${a.r} ${a.y}C${a.r + 40} ${a.y} ${a.r + 40} ${low} ${a.r + 80} ${low}H${b.l - 90}C${b.l - 40} ${low} ${b.l - 50} ${y} ${b.l} ${y}` : `M${a.r} ${a.y}C${m} ${a.y} ${m} ${y} ${b.l} ${y}`; d += 'm-8 -5l8 5 -8 5'; }
      const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); svg.append(p);
      if (get(n).need === 'work') { const q = p.cloneNode(); q.setAttribute('d', d.replace(/m-\S+ -\S+ .*$/, '')); q.setAttribute('class', 'run'); svg.append(q); }
    });
    f.prepend(svg);
  }
  function card() {
    const t = get(open), box = $('card'), head = el('header'), h = el('h2', '', t.title), put = (...n) => box.append(...n), button = (cls, text, key, f) => { const b = el('button', cls, text); b.type = 'button'; b.dataset.key = key; b.addEventListener('click', f); return b; };
    h.id = 'card-title'; head.append(el('span', 'num', num(t.no)), h); box.replaceChildren(head, el('p', 'turn ' + (t.need === 'done' ? 'good' : t.need), t.line));
    if (t.no === 3) { const m = el('div', 'made'), c = el('canvas'); c.width = 260; c.height = 71; c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'A pixel drawing of a loaf' + (Object.keys(loaf).filter((k) => loaf[k]).length ? ': ' + CAN.filter(([k]) => loaf[k]).map((x) => x[2]).join(' ') : ' with three cuts')); drawLoaf(c.getContext('2d')); m.append(c); put(m); }
    if (t.says) put(el('p', t.no === 4 ? 'says ask' : 'says', t.says)); if (t.need === 'you' && t.no === 4) put(el('p', 'try', QUESTION.why));
    if (t.no !== 3 || ['work', 'review', 'done'].includes(t.need)) {
      const l = el('ol', 'log'); for (const x of t.no === 3 ? t.log.slice(-1) : t.log) l.append(el('li', '', x));
      if (t.proof) { const p = el('li'); p.append(el('b', '', 'Proof: '), t.proof); l.append(p); } if (t.note) { const p = el('li'); p.append(el('b', '', 'Rowan: '), t.note); l.append(p); }
      if (!l.children.length) l.append(el('li', '', t.need === 'blocked' ? 'No agent can take this before ' + t.after.map(num).join(' and ') + (t.after.length > 1 ? ' are' : ' is') + ' done.' : 'Any agent can take this now.')); put(l);
    }
    if (t.need === 'you' && t.no === 3) {
      const f = el('form'), i = el('input'); i.id = 'words'; i.dataset.key = 'words'; i.maxLength = 120; i.autocomplete = 'off'; i.placeholder = 'What do you think?'; i.setAttribute('aria-label', 'What do you think?'); i.value = draft; i.addEventListener('input', () => { draft = i.value; });
      f.append(i, button('main', 'Looks good', 'good', looksGood), button('', 'Send back', 'back', sendBack)); f.addEventListener('submit', (e) => { e.preventDefault(); sendBack(); }); put(f);
      const p = el('p', 'try', 'Try: '); for (const w of ['Give it a smile', 'More seeds', 'Bigger, with steam']) p.append(button('', w, w, () => { draft = w; message = ''; focus('words'); })); put(p);
      const m = el('p', 'msg', message); m.setAttribute('role', 'status'); if (message) put(m);
    }
    if (t.need === 'you' && t.no === 4) { const f = el('form'); QUESTION.options.forEach((o, i) => f.append(button(i ? '' : 'main', o + ' orders', 'opt' + o, () => answer(o)))); put(f); }
    if (undo && t.no === 3) { const p = el('p', 'try', 'The next agent sees this first. '); p.append(button('', 'Undo', 'undo', takeBack)); put(p); }
    const mine = tasks.find((x) => x.need === 'you'); if (mine && mine !== t) { const p = el('p'); p.append(button('link', 'Go to the task that needs you', 'mine', () => { open = mine.no; focus('card'); })); put(p); }
  }
  function render(key) {
    const had = document.activeElement, k = key || wanted || had?.dataset?.key || (had === $('card') ? 'card' : null), inside = $('card').contains(had) || $('tasks').contains(had), at = had?.id === 'words' ? had.selectionStart : null, moved = key || wanted; wanted = null;
    card(); board(); aim();
    $('nudge').textContent = tasks.some((t) => t.need === 'you') ? (get(3).need === 'you' ? 'Try it: Pip has drawn a loaf and wants your opinion.' : 'Iris has a question for you.') : 'It is not your turn. Get a coffee.';
    if (k && (inside || moved)) { const n = k === 'card' ? $('card') : document.querySelector(`[data-key="${k}"]`) || $('card'); n.focus({ preventScroll: true }); if (at !== null && n.id === 'words') n.setSelectionRange(at, at); }
  }

  // ---- The loaf, 260 by 71 pixels
  function drawLoaf(g) {
    const p = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), w, h); };
    const [ink, edge, body, shine, crumb] = loaf.dark ? ['#2b1512', '#5b2a18', '#8a431f', '#b5652c', '#e6b877'] : loaf.pale ? ['#5a3418', '#c98a45', '#edbf78', '#fbe0a8', '#fff3d2'] : ['#3a1c14', '#97501f', '#cf7f34', '#eda953', '#ffe0a0'];
    const big = loaf.big ? 1.3 : 1, W = 42 * big, H = 18 * big, X = 130, Y = 58 - H * .8; g.clearRect(0, 0, 260, 71);
    p(0, 58, 260, 13, '#7b4a35'); p(0, 58, 260, 1, '#b97a4f'); for (const [x, y] of [[8, 62], [52, 66], [96, 62], [139, 66], [183, 62], [226, 66]]) p(x, y, 24, 1, '#623827'); p(X - W + 6, 59, W * 2 - 12, 1, '#4d2a20');
    const inside = (x, y, k = 0) => { const a = Math.abs(x + .5 - X) / (W - k), b = (y + .5 - Y) / (y < Y ? H - k : H * .8 - k); return a ** 2.6 + Math.abs(b) ** 2.2 <= 1; };
    for (let y = 0; y < 60; y++) for (let x = 0; x < 260; x++) if (inside(x, y)) p(x, y, 1, 1, !inside(x, y, 1.6) ? ink : y > Y + H * .42 ? edge : inside(x + 1, y + 2, 3.4) || y > Y - H * .3 ? body : shine);
    for (const c of [-1, 0, 1]) for (let k = -6; k < 6; k++) { const x = X + c * W * .5 + k * .9, y = Y - H * .46 - k * .8, w = 5 - Math.abs(k + .5) / 3; p(x - 1, y, w + 2, 1, edge); p(x, y, w, 1, crumb); }
    if (loaf.seeds) for (const [a, b] of [[-.8, -.15], [-.66, .22], [-.5, .05], [-.27, -.62], [-.72, -.45], [.24, -.6], [.5, .12], [.72, .2], [.84, -.12], [.66, -.5], [-.26, -.2], [.27, -.22], ...(loaf.smile ? [] : [[-.12, .2], [.12, .05], [.3, .3], [-.3, .3]])]) { p(X + a * W, Y + b * H, 3, 1, '#fff3cf'); p(X + a * W + 1, Y + b * H + 1, 2, 1, ink); }
    if (loaf.smile) { for (const s of [-1, 1]) { p(X + s * 11 - 2, Y - 2, 4, 6, ink); p(X + s * 11 - 1, Y - 1, 1, 2, '#fff'); p(X + s * 18 - 2, Y + 5, 4, 2, '#ee7a62'); } p(X - 5, Y + 4, 2, 2, ink); p(X + 3, Y + 4, 2, 2, ink); p(X - 3, Y + 6, 6, 2, ink); }
    if (loaf.butter) { const y = Y - H - 1; p(X - 7, y, 14, 5, ink); p(X - 6, y + 1, 12, 3, '#ffe27a'); p(X - 6, y + 1, 12, 1, '#fff6c0'); p(X - 5, y + 5, 3, 3, '#ffe27a'); p(X + 3, y + 5, 2, 5, '#ffe27a'); }
    if (loaf.hat) { const y = Y - H - 10; p(X - 9, y, 18, 7, ink); p(X - 7, y + 6, 14, 6, ink); p(X - 8, y + 1, 16, 5, '#fff'); p(X - 6, y + 6, 12, 5, '#fff'); p(X - 6, y + 9, 12, 1, '#c9d3de'); p(X - 3, y + 2, 1, 4, '#c9d3de'); p(X + 3, y + 2, 1, 4, '#c9d3de'); }
    if (loaf.steam) for (const s of [-18, 14, 22]) for (let k = 0; k < 9; k++) p(X + s + [0, 1, 2, 2, 1, 0, -1, -1, 0][k], Y - H - 3 - k, 2, 1, '#ffffff');
  }

  // ---- The room: a counter under a sign that is lit when it is your turn, a desk for each robot, a shelf for what is done.
  const BODY = [['#ff8756', '#ffda94', '#bd443b'], ['#49debf', '#c5ffdc', '#138687'], ['#a983ff', '#ecd2ff', '#6744b6'], ['#76b8ff', '#dbefff', '#355dba'], ['#ffcb4c', '#fff5bb', '#c16a29'], ['#f789a6', '#fff1f6', '#b04168']], INK = '#211d36', H = 82;
  const LETTERS = { Y: '10001 10001 01010 00100 00100 00100 00100', O: '01110 10001 10001 10001 10001 10001 01110', U: '10001 10001 10001 10001 10001 10001 01110', R: '11110 10001 10001 11110 10100 10010 10001', T: '11111 00100 00100 00100 00100 00100 00100', N: '10001 11001 10101 10101 10011 10001 10001' };
  const scene = $('scene'), g = scene.getContext('2d'); let W = 0, scale = 3, place = {}, shelf = 1, still = calm.matches, frame = 0, last = 0, tick = 0, seen = true, desks = [], sides = [];
  const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };
  function measure() {
    const wide = $('room').clientWidth, big = Math.max(3, Math.round(parseFloat(getComputedStyle(document.documentElement).fontSize) / 6)); document.documentElement.style.setProperty('--px', big + 'px'); scale = innerWidth <= 720 ? 2 : big; W = Math.ceil(wide / scale); scene.width = W; scene.height = H; scene.style.width = W * scale + 'px'; scene.style.height = H * scale + 'px';
    small = W < 300; const names = Object.keys(ROBOTS).filter((n) => !small || n !== 'Kit'), inner = $('tasks').clientWidth / scale, edge = small ? 0 : (W - inner) / 2; // the room is as wide as the text under it
    counter = Math.round(edge) + (small ? 4 : 0); const from = small ? 74 : counter + 25, step = ((small ? W : edge + inner - 28) - from) / names.length;
    desks = names.map((n, i) => ({ n, x: Math.round(small ? from + step * i + step / 2 - 6 : from + step * (i + 1)) }));
    sides = []; if (!small) for (let k = 1; k < 9; k++) sides.push({ x: Math.round(from - step * k) }, { x: Math.round(desks.at(-1).x + step * k) });
    $('names').replaceChildren(...desks.map((d) => { const s = el('span', '', d.n); s.style.left = (d.x + 5) * scale + 'px'; return s; })); aim(true);
  }
  let counter = 8, small = false;
  function aim(jump) { // where each robot should stand
    if (!desks.length) return;
    for (const d of desks) {
      const mine = tasks.find((t) => t.need === 'you' && t.who === d.n), rowan = desks.at(-1).x, p = place[d.n] ??= { x: mine ? counter + 25 : d.x };
      p.to = mine ? counter + 25 : reading === d.n ? rowan - 24 : d.x; p.home = p.to === d.x; p.asks = !!mine; p.busy = d.n === 'Rowan' ? !!reading : tasks.some((t) => t.need === 'work' && t.who === d.n); if (jump || still) p.x = p.to;
    }
    wake();
  }
  function robot(x, y, i, o) { // x: the middle, y: the feet
    const [body, shine, shade] = BODY[i], r = (a, b, w, h, c) => px(x + a, y + b, w, h, c), step = o.walk ? (tick >> 2) % 2 : 0;
    r(-6, -5 + step, 5, 5 - step, INK); r(1, -5, 5, 5 - (o.walk ? 1 - step : 0), INK);
    r(-8, -14, 16, 11, INK); r(-7, -13, 14, 9, shade); r(-6, -12, 12, 6, body); r(-2, -11, 5, 3, INK); r(-1, -10, 3, 1, shine);
    r(-1, -34, 2, 5, INK); r(-2, -36, 4, 4, INK); r(-1, -35, 2, 2, shine); r(-13, -25, 26, 7, INK); r(-12, -24, 24, 5, shade);
    r(-10, -30, 20, 17, INK); r(-9, -29, 18, 15, body); r(-9, -29, 18, 1, shine); r(-9, -28, 2, 2, shine); r(-9, -16, 18, 2, shade); r(-7, -26, 14, 10, INK);
    const blink = !still && (tick + i * 31) % 90 < 3; for (const a of [-4, 3]) r(a, blink ? -21 : -24, 2, blink ? 1 : 5, shine); r(-1, -19, 2, 1, shine);
    const tap = o.busy && !still ? (tick >> 1) % 2 : 0;
    if (o.asks) { r(-14, -23, 3, 12, INK); r(-15, -26, 6, 6, INK); r(-14, -25, 4, 4, body); r(9, -13, 3, 5, INK); }
    else { r(-12, -12, 4, 7 - tap, INK); r(-11, -9 - tap, 3, 3, body); r(8, -12, 4, 6 + tap, INK); r(8, -9 + tap, 3, 3, body); }
  }
  function smallLoaf(x, y) { px(x, y, 11, 6, INK); px(x + 1, y - 1, 9, 1, INK); px(x + 1, y, 9, 5, '#cf7f34'); px(x + 1, y, 9, 2, '#eda953'); for (const a of [2, 5, 8]) px(x + a, y, 1, 3, '#ffe0a0'); }
  function draw() {
    const dark = colours.dark(), wall = dark ? '#382a49' : '#75506b', plank = dark ? '#2f2340' : '#69465f', wood = dark ? '#5b3b41' : '#a8674a', line = dark ? '#472d37' : '#8c5340', yours = tasks.some((t) => t.need === 'you');
    px(0, 0, W, 54, wall); for (let x = 0; x < W; x += 12) px(x, 0, 1, 54, plank); px(0, 0, W, 3, INK); px(0, 48, W, 6, plank); px(0, 48, W, 1, dark ? '#544063' : '#93708a');
    px(0, 54, W, 28, wood); for (let y = 54; y < H; y += 6) { px(0, y, W, 1, line); for (let x = (y * 7) % 34; x < W; x += 34) px(x, y, 1, 6, line); }
    [...desks.slice(0, -1), ...sides].forEach((d, i) => { // the street outside
      const x = d.x - 13; px(x - 2, 9, 40, 30, INK); px(x, 11, 36, 26, dark ? '#1d2b5c' : '#8fd0e6');
      if (dark) { for (const [a, b] of [[4, 3], [12, 8], [22, 4], [31, 9], [27, 2]]) px(x + a, 11 + b, 1, 1, '#fff6d0'); if (i === 1) { px(x + 25, 14, 5, 5, '#fff1b8'); px(x + 24, 15, 7, 3, '#fff1b8'); } }
      else { const c = i % 3 * 5; px(x + 4 + c, 15, 11, 3, '#fff'); px(x + 7 + c, 13, 5, 2, '#fff'); if (i === 1) px(x + 28, 13, 5, 5, '#ffe27a'); }
      for (let k = 0; k < 4; k++) { const h = [9, 13, 7, 11][(k + i) % 4]; px(x + k * 9, 37 - h, 9, h, dark ? ['#2a3a6d', '#33457c'][k % 2] : ['#d98f77', '#c9786a'][k % 2]); px(x + k * 9 + 3, 40 - h, 2, 3, dark ? '#ffd66e' : '#ffeec2'); px(x + k * 9 + 6, 40 - h, 2, 3, dark && k % 2 ? '#22305c' : dark ? '#ffd66e' : '#ffeec2'); }
      px(x + 17, 11, 2, 26, INK); px(x, 22, 36, 1, INK); px(x - 3, 38, 42, 3, dark ? '#6c4a50' : '#c98a5e');
    });
    if (desks.length) { const x = desks.at(-1).x - 16; px(x - 1, 21, 44, 4, INK); px(x, 22, 42, 2, dark ? '#9a6150' : '#d39a66'); px(x + 4, 25, 2, 3, INK); px(x + 36, 25, 2, 3, INK); for (let k = 0; k < Math.min(3, shelf); k++) smallLoaf(x + 2 + k * 14, 15); }
    // the sign and the counter
    const s = counter; px(s + 8, 3, 1, 5, INK); px(s + 55, 3, 1, 5, INK); px(s, 7, 64, 15, INK); px(s + 1, 8, 62, 13, yours ? '#5a2a10' : '#2c2740'); if (yours) { g.globalAlpha = .13; for (let y = 22, k = 0; y < 76; y += 6, k++) px(s + 6 - k * 1.5, y, 52 + k * 3, 6, '#ffcb4c'); g.globalAlpha = 1; }
    [...'YOUR TURN'].forEach((c, i) => LETTERS[c]?.split(' ').forEach((r, y) => [...r].forEach((b, x) => { if (b === '1') px(s + 5 + i * 6 + x, 11 + y, 1, 1, yours ? '#ffe27a' : '#6d6685'); })));
    const all = desks.map((d) => ({ ...d, p: place[d.n] })), away = (a) => !a.p.home || Math.abs(a.p.x - a.x) > 1;
    for (const a of all) if (!away(a)) robot(a.x, 66, ROBOTS[a.n], a.p);
    for (const a of all) { const x = a.x; px(x - 13, 58, 38, 5, INK); px(x - 12, 58, 36, 2, dark ? '#b06a48' : '#e39a5c'); px(x - 12, 60, 36, 2, dark ? '#7d4638' : '#b5683f'); px(x - 10, 63, 4, 8, INK); px(x + 18, 63, 4, 8, INK);
      px(x + 9, 45, 15, 11, INK); px(x + 15, 56, 3, 2, INK); const lit = a.p.busy && !away(a); px(x + 10, 46, 13, 9, lit ? '#1b3a55' : '#2a2742'); if (lit) for (let k = 0; k < 3; k++) px(x + 12, 48 + k * 2, 3 + ((k * 5 + (still ? 0 : tick >> 3)) % 7), 1, ['#6fe3c2', '#ffcb4c', '#ff9ec0'][k]); }
    px(s - 1, 62, 17, 12, INK); px(s, 62, 15, 3, dark ? '#b06a48' : '#e39a5c'); px(s, 66, 15, 7, dark ? '#7d4638' : '#b5683f'); smallLoaf(s + 2, 56);
    for (const a of all) if (away(a)) { const p = a.p; robot(p.x, 74, ROBOTS[a.n], { asks: p.asks && p.x === p.to, walk: p.x !== p.to });
      if (p.asks && p.x === p.to) { const x = p.x + 13; px(x, 42, 19, 15, INK); px(x + 1, 43, 17, 13, '#fff7dd'); if (a.n === 'Pip') smallLoaf(x + 4, 47); else { px(x + 7, 45, 5, 2, '#9a4a00'); px(x + 10, 46, 2, 3, '#9a4a00'); px(x + 8, 49, 2, 2, '#9a4a00'); px(x + 8, 53, 2, 2, '#9a4a00'); } } }
  }
  function loop(now) {
    frame = 0; if (now - last > 90) { last = now; tick++; for (const n in place) { const p = place[n], far = p.to - p.x, by = Math.max(4, W / 70); p.x = Math.abs(far) <= by ? p.to : p.x + Math.sign(far) * by; } draw(); }
    if (seen && !still && !document.hidden) frame = requestAnimationFrame(loop);
  }
  function wake() { if (still || !seen) { if (still) for (const n in place) place[n].x = place[n].to; draw(); } else if (!frame) frame = requestAnimationFrame(loop); }
  function move(on) { still = !on; $('play').classList.toggle('moves', on); $('still').setAttribute('aria-pressed', String(still)); wake(); }

  // ---- Start
  for (const id of ['card', 'play', 'mode', 'nudge', 'follows']) $(id).hidden = false;
  for (const [id, [name]] of Object.entries(colours.themes)) {
    const l = el('label'), i = el('input'); i.type = 'radio'; i.name = 'theme'; i.value = id; i.checked = id === 'green'; i.setAttribute('aria-label', name); l.title = name; l.dataset.theme = id;
    i.addEventListener('change', () => colours.choose(id)); l.append(i); $('colours').append(l);
  }
  function dress() {
    const dark = colours.dark(), m = dark ? 'dark' : 'light', wide = colours.id();
    for (const l of $('colours').children) if (l.dataset.theme) { const c = colours.themes[l.dataset.theme][dark ? 2 : 1].split(' '); l.style.background = `linear-gradient(135deg, ${c[0]} 50%, ${c[8]} 50%)`; }
    $('mode').textContent = dark ? 'Light' : 'Dark'; $('mode').setAttribute('aria-label', dark ? 'Change to light' : 'Change to dark');
    // The pictures follow the page, not only the system.
    for (const img of document.querySelectorAll('.shot img, .phone img')) { const pic = img.parentElement, base = img.getAttribute('src').replace(/-(light|dark)\.webp$/, '').replace(/^board-\w+/, 'board-' + wide), src = `${base}-${m}.webp`; pic.querySelector('source')?.remove(); if (img.getAttribute('src') !== src) img.src = src; const a = img.closest('a'); if (a) a.href = src; }
    if (desks.length) draw();
  }
  colours.on(dress); dress();
  $('mode').addEventListener('click', () => colours.choose(null, colours.dark() ? 'light' : 'dark'));
  $('play').querySelector('.views').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; view = b.dataset.view; for (const o of b.parentElement.children) o.setAttribute('aria-pressed', String(o === b)); board(); });
  $('again').addEventListener('click', () => { reading = null; fresh(); aim(true); say('Started over. Your turn: Pip wants you to look at this.'); });
  $('still').addEventListener('click', () => move(still)); calm.addEventListener('change', () => move(!calm.matches));
  fresh(); measure(); move(!calm.matches);
  let w = $('room').clientWidth; new ResizeObserver(() => { const now = $('room').clientWidth; if (now !== w) { w = now; measure(); board(); } }).observe($('room'));
  addEventListener('resize', () => { measure(); if (view === 'flow') board(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) wake(); }).observe($('room'));
})();

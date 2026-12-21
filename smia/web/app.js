// Smia: one window around ToDoBoard. The same page runs in the browser and in the desktop app; the
// board in the middle is ToDoBoard's own page, so both always show the same thing.
(function () {
  const $ = (id) => document.getElementById(id), VIEWS = ['board', 'agents', 'context', 'plugins', 'ai'];
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  let problem = '', key = null, view = 'board', boards = [], docs = null, seen = null, saving = false;
  const remember = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };
  const recall = (k) => { try { return localStorage.getItem(k); } catch { return null; } };

  // ---- Talking to the board server
  async function get(path) { const r = await fetch(path, { cache: 'no-store' }); if (r.status === 204) return null; if (!r.ok) throw new Error('The board server answered ' + r.status); return r.json(); }
  async function post(path, body) {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-todo': '1' }, body: JSON.stringify(body) }), out = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(out.error || (r.status === 409 ? 'It was changed meanwhile; look again.' : 'Could not save.'));
    return out;
  }

  // ---- Desktop window (the Rust app gives the page `ipc`; a browser has its own frame)
  if (window.ipc) {
    $('win').hidden = false;
    const send = (m) => window.ipc.postMessage(m);
    document.querySelectorAll('[data-win]').forEach((b) => b.addEventListener('click', () => send(b.dataset.win)));
    $('title').addEventListener('mousedown', (e) => { if (e.button === 0 && !e.target.closest('button')) send(e.detail === 2 ? 'maximize' : 'drag'); });
    for (const side of ['n', 's', 'e', 'w', 'se']) { const d = el('div', 'edge ' + side); d.addEventListener('mousedown', (e) => { if (e.button === 0) send('resize-' + side); }); document.body.appendChild(d); }
  }

  // ---- Appearance: the same setting the board uses, so both change together
  function theme(mode) {
    if (mode === 'light' || mode === 'dark') document.documentElement.dataset.theme = mode; else delete document.documentElement.dataset.theme;
    document.querySelectorAll('.seg button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.theme === (mode || 'system'))));
  }
  theme(recall('todoboard-theme') || 'system');
  document.querySelectorAll('.seg button').forEach((b) => b.addEventListener('click', () => { remember('todoboard-theme', b.dataset.theme); theme(b.dataset.theme); }));
  addEventListener('storage', (e) => { if (e.key === 'todoboard-theme') theme(e.newValue || 'system'); });

  // ---- Which project and which part
  function go(k, v) {
    if (dirty() && (k !== key || v !== view) && !leaving()) return;
    if (k !== key) { key = k; docs = null; seen = null; remember('smia-project', k); $('board').src = '/' + encodeURIComponent(k); draft = null; ctx = null; paint(); pull(); }
    view = VIEWS.includes(v) ? v : 'board'; remember('smia-view', view);
    if (location.hash !== '#' + key + '/' + view) history.replaceState(null, '', '#' + key + '/' + view);
    VIEWS.forEach((x) => { $('view-' + x).hidden = x !== view; });
    document.querySelectorAll('[data-view]').forEach((b) => { if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (view === 'plugins') loadPlugins(); else if (view === 'ai') loadAi();
    if (view === 'context' && !draft) loadContext(); // files may have been changed in an editor
    paintProjects(); if (!$('chat').hidden) window.smia.chat?.show(key);
  }
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => go(key, b.dataset.view)));
  addEventListener('hashchange', () => { const [k, v] = location.hash.slice(1).split('/'); if (boards.some((b) => b.key === k)) go(k, v); });
  const panel = (side, width) => () => { const c = document.body.classList; c.toggle((innerWidth <= width ? 'show-' : 'no-') + side); remember('smia-' + side, c.contains('no-' + side) ? '0' : '1'); };
  $('toggle-left').addEventListener('click', panel('left', 820)); $('toggle-right').addEventListener('click', panel('right', 1080));
  $('project-name').addEventListener('click', () => { document.body.classList.remove('no-left'); document.body.classList.add('show-left'); $('project-filter').focus(); });
  $('project-filter').addEventListener('input', paintProjects);

  function paintProjects() {
    const q = $('project-filter').value.trim().toLowerCase(), box = $('projects'), focus = document.activeElement?.dataset?.key; box.replaceChildren();
    $('project-count').textContent = boards.length;
    for (const b of boards.filter((x) => (x.label + x.key).toLowerCase().includes(q))) {
      const n = el('button', 'item'), all = b.open + b.done; n.type = 'button'; n.dataset.key = b.key; n.setAttribute('aria-current', String(b.key === key));
      n.append(el('b', null, b.label.replace(/ To-Do$/, '')), el('small', null, b.broken ? 'The list cannot be read' : b.open + ' open · ' + b.done + ' done' + (b.working ? ' · ' + b.working + ' under way' : '') + (b.paused ? ' · paused' : b.nonStop ? ' · non-stop' : '')));
      const t = el('span', 'track'), i = el('i'); i.style.width = (all ? 100 * b.done / all : 0) + '%'; t.append(i); n.append(t);
      n.addEventListener('click', () => { document.body.classList.remove('show-left'); go(b.key, view); }); box.append(n); if (focus === b.key) n.focus();
    }
    if (!boards.length) { const n = el('div', 'empty'); n.append(el('p', 'muted', 'No projects yet.'), button('Start your first project', () => window.smia.start(), 'main')); box.append(n); }
    const now = boards.find((b) => b.key === key); $('project-name').textContent = now ? now.label.replace(/ To-Do$/, '') : 'No project'; document.title = (now ? now.label.replace(/ To-Do$/, '') + ' · ' : '') + 'Smia';
  }

  // ---- The project's live state
  const rows = () => Object.entries(docs || {}).filter(([p]) => p.startsWith('tasks/')).flatMap(([p, d]) => {
    const base = { ...d, id: p.slice(6) }, systems = d.systems && typeof d.systems === 'object' ? Object.entries(d.systems) : [];
    return systems.length ? systems.map(([system, own]) => ({ ...base, claim: null, ...own, system })) : [base];
  });
  const closed = (r) => r.status === 'done' || r.status === 'dropped', no = (r) => r.label || String(r.no ?? '').padStart(3, '0');
  const live = (r) => r.claim?.by && Date.parse(r.claim.until) > Date.now(), clock = (t) => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  function paint() {
    if (showing('plugins')) paintBoardTools();
    const meta = docs?.['meta/summary'] || {}, all = rows();
    $('nonstop').disabled = $('pause').disabled = !docs || saving;
    $('nonstop').setAttribute('aria-checked', String(meta.nonStop === true)); $('pause').setAttribute('aria-pressed', String(meta.dispatchPaused === true)); $('pause').textContent = meta.dispatchPaused ? 'Paused · resume' : 'Pause';
    // For you: questions first, then tools to decide on, then what else waits.
    const cards = new Map();
    for (const r of all) if (!closed(r)) {
      if (r.decision?.question && !r.decision.answer) cards.set(r.id, [0, no(r) + ' ' + r.title, r.decision.question]);
      else if (!cards.has(r.id) && (r.owner === 'owner' || r.owner === 'you')) cards.set(r.id, [2, no(r) + ' ' + r.title, 'Yours to do']);
      else if (!cards.has(r.id) && r.status === 'waiting') cards.set(r.id, [2, no(r) + ' ' + r.title, String((r.log || []).at(-1)?.text || 'Waiting').slice(0, 200)]);
    }
    for (const [name, t] of Object.entries(meta.tools || {})) if (t && (t.status === 'asked' || (t.status === 'allowed' && t.unattended === 'asked'))) cards.set('tool ' + name, [1, 'Tool: ' + (t.title || name), 'May the agents use it?']);
    const list = [...cards.values()].sort((a, b) => a[0] - b[0]), box = $('you'); $('you-count').textContent = list.length; box.replaceChildren();
    if (problem) box.append(el('p', 'err', problem));
    if (!list.length) box.append(el('p', 'muted', docs ? 'Nothing waits for you.' : 'Loading…'));
    for (const [, head, text] of list) { const c = el('button', 'card'); c.type = 'button'; c.append(el('b', null, head), el('p', null, text)); c.addEventListener('click', () => go(key, head.startsWith('Tool: ') ? 'plugins' : 'board')); box.append(c); }
    // Agents
    const busy = all.filter(live), agents = $('agents'); agents.className = 'cards'; agents.replaceChildren();
    $('agents-line').textContent = busy.length ? busy.length + (busy.length === 1 ? ' agent is working.' : ' agents are working.') : 'No agent is working right now.';
    for (const r of busy) { const c = el('div', 'card'), b = el('b'); b.append(el('span', 'live'), document.createTextNode(r.claim.by)); c.append(b, el('p', null, no(r) + ' ' + r.title + (r.system ? ' (' + r.system + ')' : '')), el('small', null, 'Since ' + clock(r.claim.at))); agents.append(c); }
    const work = $('work'); work.replaceChildren(); const lines = new Map();
    for (const r of all) for (const l of Array.isArray(r.log) ? r.log : []) if (l?.at) lines.set(r.id + l.at + l.text, [l.at, no(r), l]);
    for (const [at, n, l] of [...lines.values()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 40)) { const d = el('div', 'line'), t = el('span'); t.append(el('b', null, n + ' ' + l.by + ' '), document.createTextNode(l.text)); d.append(el('small', null, clock(at)), t); work.append(d); }
    if (!lines.size) work.append(el('p', 'muted', 'No work logged yet.'));
  }
  async function pull() {
    const k = key; if (!k) return;
    if (docs) paint(); // claims run out by the clock, not by a change
    try { const s = await get('/api/' + encodeURIComponent(k) + '/state' + (seen ? '?since=' + encodeURIComponent(seen) : '')); if (k !== key) return; if (s) { docs = s.docs; seen = s.version; paint(); } $('offline').hidden = true; } catch { if (k === key) $('offline').hidden = false; }
  }
  async function change(data) {
    if (!docs || saving) return; saving = true; problem = ''; paint();
    try { await post('/api/' + encodeURIComponent(key) + '/write', { op: docs['meta/summary'] ? 'update' : 'set', path: 'meta/summary', data }); } catch (e) { problem = e.message; }
    saving = false; seen = null; await pull(); paint(); overview();
  }
  $('nonstop').addEventListener('click', () => { const on = !docs['meta/summary']?.nonStop; change({ nonStop: on, nonStopAt: new Date().toISOString(), ...(on ? { dispatchPaused: false } : {}) }); });
  $('pause').addEventListener('click', () => change({ dispatchPaused: !docs['meta/summary']?.dispatchPaused }));

  // ---- Context: what agents know, as plain files the owner can find and edit
  const PLACE = { personal: ['About you', 'Every project. For example how you like things done.'], project: ['This project', 'Only here. Decisions, rules, words that need explaining.'] };
  let ctx = null, draft = null; // draft: { scope, id, title, text, on, seen, was }
  const dirty = () => Boolean(draft) && (draft.title !== draft.was.title || draft.text !== draft.was.text);
  let leaveArmed = 0;
  function leaving() { // no dialog box: a second press within four seconds leaves without saving
    if (Date.now() - leaveArmed < 4000) { draft = null; return true; }
    leaveArmed = Date.now(); note('Not saved yet. Save, or press again to leave without saving.', true); return false;
  }
  addEventListener('beforeunload', (e) => { if (dirty()) e.preventDefault(); });
  function note(text, bad) { const n = $('ctx-note'); if (n) { n.textContent = text; n.className = bad ? 'err' : 'muted'; } }
  async function loadContext(message) {
    const k = key; try { const c = await get('/api/' + encodeURIComponent(k) + '/context'); if (k !== key) return; ctx = c; paintContext(); if (message) note(message); } catch (e) { $('view-context').replaceChildren(el('p', 'pad err', e.message)); }
  }
  function open(scope, e) { if (dirty() && !leaving()) return; const was = { title: e?.title || '', text: e?.text || '' }; draft = { scope, id: e?.id, on: e ? e.on : true, seen: e?.stamp, editable: !e || e.editable, ...was, was }; paintContext(); if (!e) $('ctx-title').focus(); }
  function paintContext() {
    const box = $('view-context'), list = el('div', 'ctx-list'), edit = el('div', 'ctx-edit'); box.replaceChildren(list, edit);
    const pre = el('button', 'item'); pre.type = 'button'; pre.setAttribute('aria-current', String(!draft)); pre.append(el('b', null, 'What agents get')); pre.addEventListener('click', () => { if (dirty() && !leaving()) return; draft = null; paintContext(); }); list.append(pre);
    for (const p of ctx.places) {
      list.append(el('h2', null, PLACE[p.scope][0]), el('small', null, PLACE[p.scope][1]));
      for (const e of p.entries) { const b = el('button', 'item' + (e.on ? '' : ' off')); b.type = 'button'; b.setAttribute('aria-current', String(draft?.scope === p.scope && draft.id === e.id)); b.append(el('b', null, e.title), el('small', null, e.on ? 'Used' : 'Not used')); b.addEventListener('click', () => open(p.scope, e)); list.append(b); }
      const add = el('button', 'add', 'Add'); add.type = 'button'; add.setAttribute('aria-label', 'Add to ' + PLACE[p.scope][0]); add.addEventListener('click', () => open(p.scope)); list.append(add, el('small', null, p.folder));
    }
    if (ctx.own.length) { list.append(el('h2', null, 'Read by agents anyway')); ctx.own.forEach((f) => list.append(el('small', null, f))); }
    if (!draft) {
      edit.append(el('h1', null, 'What agents get'), el('p', 'muted', 'Exactly this text goes to every agent that starts a task here, followed by the task itself. It goes to the AI service that agent uses, so leave out passwords and private details.'), el('small', null, ctx.preview.length + ' of ' + ctx.limit + ' characters'), el('pre', null, ctx.preview || 'Nothing yet. Add something about you or this project on the left.')); return;
    }
    const title = el('input'), text = el('textarea'); title.type = 'text'; title.id = 'ctx-title'; title.maxLength = 100; title.placeholder = 'Title'; title.setAttribute('aria-label', 'Title'); title.value = draft.title; text.value = draft.text; text.setAttribute('aria-label', 'Text'); text.placeholder = 'Write it as you would tell a new colleague.';
    title.readOnly = text.readOnly = !draft.editable; title.addEventListener('input', () => { draft.title = title.value; }); text.addEventListener('input', () => { draft.text = text.value; });
    const btns = el('div', 'btns'), act = (label, cls, fn) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', () => fn(b)); btns.append(b); };
    const save = async (extra, done) => { const d = draft; d.was = { title: extra.title ?? d.title, text: extra.text ?? d.text }; const before = d.was; try { const r = await post('/api/' + encodeURIComponent(key) + '/context', { scope: d.scope, id: d.id, seen: d.seen, ...extra }); if (draft !== d) return;
      if (dirty() && r.id) { // typed on while it was saved: keep that, on top of what is stored now
        ctx = await get('/api/' + encodeURIComponent(key) + '/context'); const now = ctx.places.find((p) => p.scope === d.scope).entries.find((x) => x.id === r.id); d.id = r.id; d.seen = now?.stamp; d.on = now?.on ?? d.on; note('Saved. What you typed since is not saved yet.'); return;
      }
      draft = null; await loadContext(); const e = r.id && ctx.places.find((p) => p.scope === d.scope).entries.find((x) => x.id === r.id); if (e) open(d.scope, e); note(done); } catch (e) { if (d.was === before) d.was = { title: null, text: null }; note(e.message, true); } };
    if (draft.editable) {
      act('Save', 'main', () => save({ title: draft.title, text: draft.text }, 'Saved. The next agent gets it.'));
      if (draft.id) {
        act(draft.on ? 'Stop using' : 'Use again', '', () => save({ title: draft.title, text: draft.text, on: !draft.on }, draft.on ? 'Kept, but agents no longer get it.' : 'Agents get it again.'));
        let armed = 0; act('Remove', '', (b) => { if (Date.now() - armed > 4000) { armed = Date.now(); b.textContent = 'Press again to remove'; setTimeout(() => { b.textContent = 'Remove'; }, 4000); return; } save({ remove: true }, 'Removed. The file is in the folder "removed".'); });
      }
    }
    const n = el('p', 'muted', draft.editable ? '' : 'This file\'s name has signs this page cannot handle; change it with a text editor.'); n.id = 'ctx-note'; n.setAttribute('role', 'status'); edit.append(title, text, btns, n);
  }

  // ---- Small building blocks for the two pages below
  const button = (label, fn, cls) => { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', () => fn(b)); return b; };
  const toggle = (label, on, fn) => { const b = button(label, () => fn(!on), 'switch'); b.setAttribute('role', 'switch'); b.setAttribute('aria-checked', String(on)); b.append(el('i')); return b; };
  const twice = (label, fn) => { let at = 0; return button(label, (b) => { if (Date.now() - at > 4000) { at = Date.now(); b.textContent = 'Press again to ' + label.toLowerCase(); setTimeout(() => { b.textContent = label; }, 4000); } else fn(); }); };
  const rowOf = (title, lines, ...ends) => { const r = el('div', 'row'), d = el('div'); d.append(el('b', null, title)); for (const l of lines) if (l) d.append(typeof l === 'string' ? el('p', 'muted', l) : l); r.append(d, ...ends.filter(Boolean)); return r; };
  const source = (url) => { if (!/^https:\/\/(github|gitlab)\.com\//.test(url || '')) return null; const a = el('a', null, 'Look at its source'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };

  // ---- Plugins: tools of this project, finding more, and what the agent programs have
  let plug = null, found = null, plugNote = '', toolsShown = '';
  async function loadPlugins() { if (!plug) { paintPlugins(); try { plug = await get('/api/plugins'); } catch (e) { plugNote = e.message; } } if (showing('plugins')) paintPlugins(); }
  const decide = (name, patch) => change({ tools: { [name]: { decidedAt: new Date().toISOString(), ...patch } } });
  function paintBoardTools() {
    const box = $('board-tools'), tools = docs?.['meta/summary']?.tools || {}, sign = JSON.stringify([key, tools, saving, problem]); if (!box || (sign === toolsShown && box.childNodes.length)) return; toolsShown = sign; box.replaceChildren();
    if (problem) box.append(el('p', 'err', problem));
    const list = Object.entries(tools).filter(([, t]) => t);
    if (!list.length) box.append(el('p', 'muted', 'No tools yet. Add one below, or let the agents ask when they need one.'));
    for (const [name, t] of list) {
      const alone = t.status === 'allowed' && t.unattended === 'asked', ask = t.status === 'asked', on = t.status === 'allowed', ends = [];
      if (ask) ends.push(button('Allow', () => decide(name, { status: 'allowed', decidedBy: 'owner' }), 'main'), button('Do not allow', () => decide(name, { status: 'refused', decidedBy: 'owner' })));
      else if (alone) ends.push(button('Allow for background workers', () => decide(name, { unattended: 'allowed' })), button('Only while I watch', () => decide(name, { unattended: 'refused' })));
      else if (t.verdict !== 'no') ends.push(toggle(on ? 'Allowed' : 'Off', on, (yes) => decide(name, { status: yes ? 'allowed' : 'refused', decidedBy: 'owner' })));
      for (const b of ends) b.disabled = saving;
      box.append(rowOf(t.title || name, [t.description, (ask ? 'Waits for you: ' : '') + (t.why || []).join('; '), t.reason && (t.askedBy || 'An agent') + ' wants it for: ' + t.reason, source(t.repo)], ...ends));
    }
  }
  async function find(what) {
    found = { busy: true }; paintPlugins();
    try { found = await post('/api/plugins', { action: 'find', ...what }); } catch (e) { found = { tools: [], error: e.message }; }
    if (showing('plugins')) paintPlugins();
  }
  function paintPlugins() {
    const box = $('view-plugins'), typed = $('tool-words')?.value || '', focus = document.activeElement?.id === 'tool-words', page = el('div', 'narrow'); box.replaceChildren(page);
    page.append(el('h1', null, 'Plugins'), el('p', 'muted', 'Tools make agents faster: a browser, a document reader, up-to-date library docs. They run shut in, in a container.'));
    page.append(el('h2', null, 'Tools for this project')); const mine = el('div'); mine.id = 'board-tools'; page.append(mine); toolsShown = '';
    page.append(el('h2', null, 'Find a tool'), el('p', 'muted', 'Searches Docker\'s reviewed tools and the official MCP registry. Only the words you give are sent.'));
    const chips = el('div', 'chips'); for (const n of plug?.needs || []) chips.append(button(n.what.charAt(0).toUpperCase() + n.what.slice(1), () => find({ need: n.need }))); page.append(chips);
    const field = el('form', 'field'), words = el('input'); words.type = 'text'; words.id = 'tool-words'; words.placeholder = 'Or a few words, for example: image resize'; words.setAttribute('aria-label', 'Words to search for'); words.value = typed; const go1 = el('button', null, 'Search'); field.append(words, go1);
    field.addEventListener('submit', (e) => { e.preventDefault(); if (words.value.trim()) find({ query: words.value.trim() }); }); page.append(field);
    if (found?.busy) page.append(el('p', 'muted', 'Searching and checking…'));
    if (found?.error) page.append(el('p', 'err', found.error));
    if (found?.tools && !found.error && !found.tools.length) page.append(el('p', 'muted', 'Nothing suitable found. Try other words.'));
    for (const t of found?.tools || []) {
      const have = docs?.['meta/summary']?.tools?.[t.name], tag = el('span', 'tag ' + (t.verdict === 'safe' ? 'good' : 'ask'), t.verdict === 'safe' ? 'Checked: safe' : 'Look before you add');
      page.append(rowOf(t.title || t.name, [t.description, t.why.join('; '), source(t.repo)], tag, have?.status === 'allowed' ? el('span', 'muted', 'Added') : button('Add', async (b) => { b.disabled = true; const k = key; try { await post('/api/plugins', { action: 'add', board: k, name: t.name }); seen = null; await pull(); paintPlugins(); } catch (e) { b.disabled = false; b.after(el('span', 'err', e.message)); } })));
    }
    page.append(el('h2', null, 'Claude Code plugins'));
    if (plugNote) page.append(el('p', 'err', plugNote));
    if (!plug) page.append(el('p', 'muted', 'Loading…'));
    else if (!plug.claude) page.append(el('p', 'muted', 'Claude Code was not found on this computer.'));
    else {
      page.append(el('p', 'muted', 'For every project on this computer. A change counts from the next Claude session.'));
      for (const p of plug.claude.filter((x) => !x.id.endsWith('@builtin'))) page.append(rowOf(p.id.split('@')[0], [p.from === 'synced' ? 'From your Claude account; change it there' : p.version && 'Version ' + p.version], p.change ? toggle(p.enabled ? 'On' : 'Off', p.enabled, async (on) => { try { Object.assign(plug, await post('/api/plugins', { action: 'switch', id: p.id, on })); plugNote = ''; } catch (e) { plugNote = e.message; } paintPlugins(); }) : el('span', 'muted', p.enabled ? 'On' : 'Off')));
    }
    if (plug?.codex) { page.append(el('h2', null, 'Codex tools')); page.append(el('p', 'muted', 'Shown only; change them in Codex.')); for (const p of plug.codex) page.append(rowOf(p.id, [], el('span', 'muted', p.enabled ? 'On' : 'Off'))); }
    paintBoardTools(); if (focus) words.focus();
  }

  // ---- The coordinator's AI
  let ai = null, aiNote = '', aiBusy = '';
  const size = (b) => (b / 1e9).toFixed(1) + ' GB', nice = (f) => f.replace(/\.gguf$/, '');
  async function loadAi() { try { ai = await get('/api/ai'); } catch (e) { aiNote = e.message; } if (showing('ai')) paintAi(); }
  async function setAi(body, busy) { aiBusy = busy || 'Saving…'; aiNote = ''; paintAi(); try { ai = await post('/api/ai', body); } catch (e) { aiNote = e.message; try { ai = await get('/api/ai'); } catch { /* the note says it */ } } aiBusy = ''; paintAi(); }
  function paintAi() {
    const box = $('view-ai'), held = {}; for (const i of box.querySelectorAll('input[type="text"]')) held[i.id] = i.value; const focus = document.activeElement?.id;
    const page = el('div', 'narrow'); box.replaceChildren(page);
    page.append(el('h1', null, 'Coordinator AI'), el('p', 'muted', 'A small AI on this computer that helps the board: it fills in thin tasks, picks an agent and an order, and checks whether work is really proven. It only suggests. Nothing it reads leaves this computer.'));
    if (!ai) { page.append(el('p', aiNote ? 'err' : 'muted', aiNote || 'Loading…')); return; }
    const s = ai.settings, on = ai.boards.filter((b) => b.on), up = on.filter((b) => b.running), bad = on.find((b) => b.error), who = s.source === 'address' ? s.name || s.url : nice(s.model || '');
    page.append(el('p', 'big', s.source === 'off' ? 'Turned off' : !on.length ? 'Not used yet: switch it on for a project below' : up.length ? (bad ? 'Running, with a problem' : 'Ready') + ': ' + who : 'Not running'));
    if (bad && s.source !== 'off') page.append(el('p', 'err', bad.error));
    if (aiBusy || aiNote) { const n = el('p', aiNote ? 'err' : 'muted', aiNote || aiBusy); n.setAttribute('role', 'status'); page.append(n); }
    const pick = (value, title, line) => { const r = el('label', 'row' + (s.source === value ? ' on' : '')), i = el('input'), d = el('div'); i.type = 'radio'; i.name = 'source'; i.id = 'source-' + value; i.checked = s.source === value; i.disabled = Boolean(aiBusy); i.addEventListener('change', () => setAi({ action: 'set', source: value })); d.append(el('b', null, title), el('p', 'muted', line)); r.append(i, d); return r; };
    page.append(el('h2', null, 'Which AI'), pick('model', 'A model on this computer', 'Smia starts it when there is something to think about, and frees the memory afterwards.'), pick('address', 'Another AI program on this computer', 'For example Ollama or LM Studio, which you start yourself.'), pick('off', 'None', 'The board works without it.'));
    if (s.source === 'model') {
      page.append(el('h2', null, 'Models'));
      if (!ai.program) page.append(el('p', 'err', 'The program that runs models, llama-server from llama.cpp, was not found on this computer.'));
      if (!ai.models.length) page.append(el('p', 'muted', 'No model yet. Get one below.'));
      for (const m of ai.models) { const t = ai.results[m.file], used = m.file === s.model, r = rowOf(nice(m.file), [size(m.bytes) + (t ? ' · ' + t.right + ' of ' + t.of + ' right in ' + t.seconds + ' s' : ' · not tried yet')], used ? el('span', 'tag good', 'In use') : button('Use', () => setAi({ action: 'set', model: m.file })), used ? null : twice('Delete', () => setAi({ action: 'remove', model: m.file }))); if (used) r.classList.add('on'); page.append(r); }
      if (ai.download) { const d = ai.download, p = el('progress'); p.max = d.bytes; p.value = d.done; page.append(rowOf('Getting ' + nice(d.file), [d.error || size(d.done) + ' of ' + size(d.bytes), d.error ? null : p], button(d.error ? 'Close' : 'Cancel', () => setAi({ action: 'cancel' })))); }
      const f = el('form', 'field'), link = el('input'); link.type = 'text'; link.id = 'model-link'; link.placeholder = 'https://huggingface.co/…/model.gguf'; link.setAttribute('aria-label', 'Address of a model on Hugging Face'); link.value = held['model-link'] || ''; f.append(link, el('button', null, 'Get model')); f.addEventListener('submit', (e) => { e.preventDefault(); if (link.value.trim()) setAi({ action: 'download', link: link.value.trim() }, 'Asking Hugging Face…'); });
      const tip = el('p', 'muted', 'Paste the address of a .gguf file. Small ones of 1 to 4 GB fit this job. The download is compared with its checksum. You can also put files in ' + ai.folder); page.append(f, tip);
      if (ai.devices.length) { const l = el('label', 'row'), sel = el('select'); sel.append(new Option('Choose by itself', '')); for (const d of ai.devices) sel.append(new Option(d.name + ' (' + Math.round(d.megabytes / 1024) + ' GB)', d.id)); sel.value = s.device; sel.disabled = Boolean(aiBusy); sel.addEventListener('change', () => setAi({ action: 'set', device: sel.value })); const d = el('div'); d.append(el('b', null, 'Graphics card')); l.append(d, sel); page.append(l); }
    }
    if (s.source === 'address') {
      const f = el('form', 'field'), url = el('input'), name = el('input'); for (const [i, id, hint, v] of [[url, 'ai-url', 'Address, for example http://127.0.0.1:11434', s.url], [name, 'ai-name', 'Model name in that program', s.name]]) { i.type = 'text'; i.id = id; i.placeholder = hint; i.setAttribute('aria-label', hint); i.value = held[id] ?? v; }
      f.append(url, name, el('button', null, 'Save')); f.addEventListener('submit', (e) => { e.preventDefault(); setAi({ action: 'set', url: url.value, name: name.value.trim() }); }); page.append(f);
    }
    if (s.source !== 'off') {
      const t = ai.results[s.source === 'address' ? (s.url + ' ' + s.name).trim() : s.model], b = button('Try it', () => setAi({ action: 'check' }, 'Asking it seven questions with known answers…')); b.disabled = Boolean(aiBusy) || ai.checking;
      page.append(el('h2', null, 'Is it good enough?'), rowOf(t ? t.right + ' of ' + t.of + ' right in ' + t.seconds + ' seconds' : 'Not tried yet', ['Seven questions with known answers. Six or seven right is good; fewer means its suggestions often mislead.', t && 'Tried ' + clock(t.at)], b));
      page.append(el('h2', null, 'Projects it helps'));
      for (const p of ai.boards) page.append(rowOf(p.label.replace(/ To-Do$/, ''), [p.on ? p.error || (p.running ? (p.last ? 'Last worked ' + clock(p.last.at) : 'Watching the board') : 'Starting…') : ''], toggle(p.on ? 'On' : 'Off', p.on, (yes) => setAi({ action: 'set', board: p.key, on: yes }))));
      page.append(el('p', 'muted', 'Settings are kept in ' + ai.file));
    }
    for (const b of page.querySelectorAll('button')) if (aiBusy) b.disabled = true;
    if (focus && $(focus)) $(focus).focus();
  }
  // Fresh while it is looked at; never while somebody is typing or choosing.
  setInterval(() => { if (showing('ai') && !aiBusy && !document.activeElement?.matches('#view-ai input[type="text"], #view-ai select, #view-ai button')) loadAi(); else if (showing('ai') && ai?.download && !ai.download.error && !aiBusy) loadAi(); }, 3000);

  // ---- What the chat and the settings window build on
  const showing = (v) => view === v || window.smia.lent === v;
  let zoom = Number(recall('smia-size')) || 100;
  function scale(n) { if (n) { zoom = Math.min(200, Math.max(70, n)); remember('smia-size', String(zoom)); document.documentElement.style.setProperty('--size', zoom / 100); } return zoom; }
  scale(zoom);
  addEventListener('keydown', (e) => { if (!(e.ctrlKey || e.metaKey) || !['+', '=', '-', '0'].includes(e.key)) return; e.preventDefault(); scale(e.key === '0' ? 100 : zoom + (e.key === '-' ? -10 : 10)); });
  for (const side of ['left', 'right']) if (recall('smia-' + side) === '0') document.body.classList.add('no-' + side);
  window.smia = { reload: () => overview(), $, el, button, toggle, twice, rowOf, get, post, clock, remember, recall, theme, scale, change, lent: '', view: () => view, meta: () => docs?.['meta/summary'] || {}, problem: () => problem, project: () => $('project-name').textContent, open: async (k) => { await overview(); go(k, 'board'); }, showChat: (on) => showChat(on), dirty, key: () => key, refresh: (v) => (v === 'ai' ? loadAi() : v === 'context' ? (draft ? null : loadContext()) : loadPlugins()) };
  function showChat(on) { $('chat').hidden = !on; $('toggle-chat').setAttribute('aria-pressed', String(on)); remember('smia-chat', on ? '1' : '0'); if (on && key) window.smia.chat.show(key); }
  $('toggle-chat').addEventListener('click', () => { showChat($('chat').hidden); if (!$('chat').hidden) $('chat').querySelector('textarea').focus(); });

  // ---- Start
  async function overview() {
    try { boards = await get('/api/boards'); $('offline').hidden = true; } catch { $('offline').hidden = false; return; }
    if (key && !boards.some((b) => b.key === key)) { key = null; docs = null; $('board').removeAttribute('src'); }
    if (!key && boards.length) { const [k, v] = location.hash.slice(1).split('/'), has = (x) => boards.some((b) => b.key === x), last = recall('smia-project'); go(has(k) ? k : has(last) ? last : boards[0].key, v || recall('smia-view') || 'board'); } else paintProjects();
  }
  const wantsNew = location.hash === '#new';
  addEventListener('DOMContentLoaded', async () => { showChat(recall('smia-chat') === '1'); await overview(); if (wantsNew) window.smia.start(); });
  addEventListener('hashchange', () => { if (location.hash === '#new') window.smia.start(); }); setInterval(overview, 10000); setInterval(pull, 2500);
})();

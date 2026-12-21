// The settings window: every option in one place, by subject.
(function () {
  const { $, el, button, toggle, twice, rowOf, get, post, clock, remember, recall, theme, scale } = window.smia;
  const ICON = { general: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19 12a7 7 0 0 0-.1-1.200l2-1.5-2-3.5-2.4 1a7 7 0 0 0-2-1.200L14 3h-4l-.5 2.600a7 7 0 0 0-2 1.200l-2.4-1-2 3.5 2 1.500a7 7 0 0 0 0 2.400l-2 1.5 2 3.5 2.4-1a7 7 0 0 0 2 1.200L10 21h4l.5-2.600a7 7 0 0 0 2-1.200l2.4 1 2-3.5-2-1.500c.1-.4.1-.8.1-1.2',
    engines: 'M7 7h10v10H7zM10 3v4m4-4v4m-4 10v4m4-4v4M3 10h4m-4 4h4m10-4h4m-4 4h4', chat: 'M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5', ai: 'M12 3v3M6 8h12v11H6zM9.5 13v1m5-1v1M3 12v3m18-3v3', agents: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M2 20c0-4 2.5-6 6-6s6 2 6 6M16 5.500a3 3 0 0 1 0 5M18 14.500c2.5.5 4 2.5 4 5.5', context: 'M12 7v14M3 18V4h5a4 4 0 0 1 4 3 4 4 0 0 1 4-3h5v14h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z', memory: 'M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V6a3 3 0 0 0-3-2M15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1', mcp: 'M4 5h16v5H4zM4 14h16v5H4zM8 7.500v0M8 16.500v0', plugins: 'M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3', safety: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', about: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 11v5M12 8v0' };
  const SECTIONS = [['general', 'General'], ['engines', 'Engines'], ['chat', 'Chat'], ['ai', 'Coordinator AI'], ['context', 'Context'], ['memory', 'AI memory'], ['agents', 'Agents'], ['mcp', 'MCP servers'], ['plugins', 'Plugins'], ['safety', 'Safety'], ['about', 'About']];
  const LENT = ['ai', 'plugins', 'context'];
  const dialog = $('settings'), pane = $('settings-pane'), nav = $('settings-nav'); let now = 'general', info = null, engines = null, mcp = null, memory = null, page = null, note = '';
  for (const [id, name] of SECTIONS) { const b = button('', () => show(id)); b.dataset.id = id; const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', ICON[id]); s.append(p); b.append(s, name); if (id === 'about') nav.append(el('span', 'grow')); nav.append(b); }
  $('open-settings').addEventListener('click', () => open()); $('close-settings').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  // The Coordinator AI and Plugins pages are shown here too: the same page, lent to this window.
  function giveBack() { for (const id of LENT) { const v = $('view-' + id); if (v.parentNode === pane) { document.querySelector('main').append(v); v.hidden = window.smia.view() !== id; } } }
  dialog.addEventListener('close', () => { giveBack(); window.smia.lent = ''; if (LENT.includes(window.smia.view())) window.smia.refresh(window.smia.view()); });
  function open(id) { if (page?.text === page?.was) page = null; memory = null; if (!dialog.open) dialog.showModal(); show(id || now); }

  const option = (title, line, ...controls) => { const d = el('div', 'option'), l = el('div'); l.append(el('b', null, title)); if (line) l.append(el('p', 'muted', line)); const c = el('div', 'control'); c.append(...controls); d.append(l, c); return d; };
  const choose = (label, value, options, fn) => { const s = el('select'); s.setAttribute('aria-label', label); for (const [v, n] of options) s.append(new Option(n, v)); s.value = value; s.addEventListener('change', () => fn(s.value)); return s; };
  const seg = (label, value, options, fn) => { const g = el('div', 'seg'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label); for (const [v, n] of options) { const b = button(n, () => fn(v)); b.setAttribute('aria-pressed', String(v === value)); g.append(b); } return g; };
  const number = (label, value, min, max, fn) => { const i = el('input'); i.type = 'number'; i.min = min; i.max = max; i.defaultValue = i.value = value; i.setAttribute('aria-label', label); i.addEventListener('change', () => { const v = Number(i.value); if (Number.isInteger(v) && v >= min && v <= max) fn(v); else { note = 'A whole number from ' + min + ' to ' + max; paint(); } }); return i; };
  const typed = (label, value, hint, fn) => { const i = el('input'); i.type = 'text'; i.defaultValue = i.value = value; i.placeholder = hint; i.setAttribute('aria-label', label); i.addEventListener('change', () => fn(i.value.trim())); return i; };
  const link = (text, href) => { const a = el('a', null, text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
  async function save(change) { note = ''; try { info = await post('/api/settings', change); window.smia.chat?.defaults(info.settings); } catch (e) { note = e.message; } paint(); }
  const sw = (name, on, fn) => toggle(on ? 'On' : 'Off', on, fn);

  async function show(id) {
    now = id; note = ''; giveBack(); for (const b of nav.querySelectorAll('button')) { if (b.dataset.id === id) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
    window.smia.lent = LENT.includes(id) ? id : ''; pane.scrollTop = 0;
    if (window.smia.lent) { const v = $('view-' + id); pane.replaceChildren(v); v.hidden = false; window.smia.refresh(id); return; }
    paint();
    try { if (!info) info = await get('/api/settings'); if (id === 'engines' && !engines) engines = await get('/api/engines'); if (id === 'memory' && !page) memory = await get('/api/' + encodeURIComponent(window.smia.key()) + '/memory'); if (id === 'mcp') mcp = await get('/api/mcp'); } catch (e) { note = e.message; }
    if (now === id) paint();
  }
  const PAINT = {
    general() {
      return [option('Theme', '', seg('Theme', recall('todoboard-theme') || 'system', [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']], (v) => { remember('todoboard-theme', v); theme(v); paint(); })),
        option('Size of everything', 'Also with Ctrl and + or -. Ctrl and 0 sets it back.', choose('Size', String(scale()), [80, 90, 100, 110, 125, 150, 175].map((n) => [String(n), n + '%']), (v) => { scale(Number(v)); paint(); })),
        ...(info ? [option('New projects go in', 'Empty: Smia chooses the usual place.', typed('New projects go in', info.settings.projectsFolder, 'Found by itself', (v) => save({ projectsFolder: v })))] : []),
        option('Projects panel', 'The list on the left.', sw('Projects', !document.body.classList.contains('no-left'), (on) => { document.body.classList.toggle('no-left', !on); remember('smia-left', on ? '1' : '0'); paint(); })),
        option('For you panel', 'What waits for you, on the right.', sw('For you', !document.body.classList.contains('no-right'), (on) => { document.body.classList.toggle('no-right', !on); remember('smia-right', on ? '1' : '0'); paint(); }))];
    },
    engines() {
      const out = [el('p', 'muted', 'What agents can use on this computer. Smia finds these by itself and tells the agents about them. It never installs anything; "Get" opens the maker\'s own page.')];
      if (!engines) return [...out, el('p', 'muted', 'Looking…')];
      for (const [group, name] of [['agents', 'Agents'], ['models', 'AI models'], ['containers', 'Containers'], ['games', 'Game engines and 3D'], ['building', 'Building']]) {
        out.push(el('h2', null, name));
        for (const e of engines.filter((x) => x.group === group)) {
          const own = el('details'); own.append(el('summary', null, 'Use my own copy')); own.append(typed('Full path to ' + e.name, e.path, 'Full path, empty = found by itself', async (path) => { note = ''; try { engines = await post('/api/engines', { id: e.id, path }); } catch (x) { note = x.message; } paint(); })); own.open = Boolean(e.path);
          const r = rowOf(e.name, [e.use, own], el('span', e.ready ? 'tag good' : 'tag', e.ready ? 'Ready' + (e.version ? ' · ' + e.version : '') : 'Not here'), e.ready ? null : link('Get', e.link)); out.push(r);
        }
      }
      out.push(el('div', 'btns')); out.at(-1).append(button('Look again', async () => { engines = null; paint(); engines = await post('/api/engines', {}).catch(() => []); paint(); }));
      out.push(option('Tell agents what is here', 'One line in their context, so they build with what you have.', sw('hints', info.settings.engineHints, (v) => save({ engineHints: v }))));
      return out;
    },
    chat() {
      const s = info.settings, levels = [['', 'As the program is set'], ['low', 'Quick'], ['medium', 'Medium'], ['high', 'Careful']];
      return [el('p', 'muted', 'For new chats. Claude and Codex are the programs you are signed in to, so chats count towards your plan there. The local AI is free and stays on this computer.'),
        option('Who answers', '', choose('Who answers', s.chatEngine, [['claude', 'Claude'], ['codex', 'Codex'], ['local', 'Local AI']], (v) => save({ chatEngine: v }))),
        option('What it may do', '"Look and plan" reads the project and uses the board. "Work" may also change the project\'s files.', choose('What it may do', s.chatMode, [['look', 'Look and plan'], ['work', 'Work: change files']], (v) => save({ chatMode: v }))),
        option('How carefully it thinks', '', choose('How carefully', s.chatEffort, levels, (v) => save({ chatEffort: v }))),
        option('Claude model', 'For example opus, sonnet or haiku.', typed('Claude model', s.claudeModel, 'As Claude Code is set', (v) => save({ claudeModel: v }))),
        option('Codex model', '', typed('Codex model', s.codexModel, 'As Codex is set', (v) => save({ codexModel: v })))];
    },
    agents() {
      const s = info.settings, meta = window.smia.meta(), set = async (c) => { await window.smia.change(c); note = window.smia.problem(); paint(); };
      return [el('h2', null, 'This project: ' + window.smia.project()),
        option('Work non-stop', 'Background workers do every task until all are done. The screen may lock.', sw('non-stop', meta.nonStop === true, (on) => set({ nonStop: on, nonStopAt: new Date().toISOString(), ...(on ? { dispatchPaused: false } : {}) }))),
        option('Pause', 'Agents finish the task they are on and start no new one.', sw('pause', meta.dispatchPaused === true, (on) => set({ dispatchPaused: on }))),
        option('Agents at the same time', '', number('Agents at the same time', Number.isInteger(meta.dispatchLimit) ? meta.dispatchLimit : 4, 1, 8, (v) => set({ dispatchLimit: v }))),
        el('h2', null, 'Every project'),
        option('Tries before you are asked', 'After this many tries without a right answer, agents stop and ask you.', number('Tries', s.tries, 1, 10, (v) => save({ tries: v }))),
        option('Minutes for one task', 'More time rarely helps; a smaller task does.', number('Minutes', s.minutes, 5, 120, (v) => save({ minutes: v }))),
        option('Check background work', 'A second, fresh agent checks each result before it counts.', sw('review', s.review, (v) => save({ review: v }))),
        option('Model of background workers', 'A Codex model.', typed('Worker model', s.workerModel, 'As Codex is set', (v) => save({ workerModel: v })))];
    },
    memory() {
      const where = '/api/' + encodeURIComponent(window.smia.key()) + '/memory';
      if (page) { // one file: { file, title, text, was, stamp, note }
        const t = el('textarea'), b = el('div', 'btns'); t.className = 'memory-text'; t.value = page.text; t.setAttribute('aria-label', page.title); t.addEventListener('input', () => { page.text = t.value; });
        const p = page, send = async (body, done) => { note = 'Saving…'; paint(); try { memory = await post(p.where, { file: p.file, seen: p.stamp, ...body }); note = done; const now = memory.flatMap((g) => g.entries).find((e) => e.file === p.file); if (body.remove || !now) page = null; else { p.stamp = now.stamp; p.was = body.text; } } catch (e) { note = e.message; } paint(); };
        b.append(button('Save', () => send({ text: p.text }, 'Saved. It counts from the next session.'), 'main')); if (p.note) b.append(twice('Remove', () => send({ remove: true }, 'Removed. A copy is kept in ' + (info?.folder || 'the settings folder') + '.')));
        const back = p.text === p.was ? button : twice; b.append(back('Back', () => { page = null; note = ''; paint(); }));
        return [el('h2', null, p.title), el('p', 'muted', p.file), t, b];
      }
      const out = [el('p', 'muted', 'What Claude and Codex remember by themselves for ' + window.smia.project() + ', and the files they read in each session. What you write for all agents is under Context. Codex keeps its own learned memories in a database, which cannot be shown here.')];
      if (!memory) return [...out, el('p', 'muted', 'Loading…')];
      let head = ''; for (const g of memory) { if (g.name !== head) out.push(el('h2', null, head = g.name)); for (const e of g.entries) out.push(rowOf(e.title, [g.who + (e.about ? ' · ' + e.about : e.missing ? ' · not written yet' : e.locked ? ' · cannot be shown here' : ''), e.at ? 'Changed ' + clock(e.at) : ''], e.locked ? null : button(e.missing ? 'Write' : 'Open', () => { page = { ...e, was: e.text, where }; note = ''; paint(); }))); }
      return out;
    },
    mcp() {
      const out = [el('p', 'muted', 'MCP servers give agents new abilities. The ones here belong to Claude Code and Codex, and run with your own rights, not shut in. Add only what you trust; tools under Plugins are the safer way.')];
      if (!mcp) return [...out, el('p', 'muted', 'Loading…')];
      const act = async (body) => { note = 'Saving…'; paint(); try { mcp = await post('/api/mcp', body); note = ''; if (body.line && body.line !== 'board') for (const x of [$('mcp-name'), $('mcp-line')]) if (x) x.value = ''; } catch (e) { note = e.message; } paint(); };
      for (const [where, name] of [['claude', 'Claude Code'], ['codex', 'Codex']]) {
        out.push(el('h2', null, name)); const list = mcp[where]; if (!list) { out.push(el('p', 'muted', 'Not found on this computer.')); continue; }
        if (!list.some((x) => x.board)) out.push(rowOf('ToDoBoard', ['Lets ' + name + ' see and work your boards in every session.'], button('Add', () => act({ action: 'add', where, name: 'todoboard', line: 'board' }), 'main')));
        for (const x of list) out.push(rowOf(x.name, [x.what], el('span', x.on ? 'tag good' : 'tag', x.board ? 'Your board' : x.on ? 'On' : 'Off'), twice('Remove', () => act({ action: 'remove', where, name: x.name }))));
      }
      out.push(el('h2', null, 'Add one')); const f = el('form', 'field'), where = choose('For', 'claude', [['claude', 'Claude Code'], ['codex', 'Codex']], () => {}), name = el('input'), line = el('input'), go = el('button', null, 'Add');
      for (const [i, id, hint] of [[name, 'mcp-name', 'Name'], [line, 'mcp-line', 'https:// address, or the command that starts it']]) { i.type = 'text'; i.id = id; i.placeholder = hint; i.setAttribute('aria-label', hint); }
      where.dataset.keep = '1'; f.append(where, name, line, go); f.addEventListener('submit', (e) => { e.preventDefault(); act({ action: 'add', where: where.value, name: name.value.trim(), line: line.value.trim() }); }); out.push(f, el('p', 'muted', 'A change counts from the next session of that program.')); return out;
    },
    safety() {
      const s = info.settings, fixed = (t, l) => option(t, l, el('span', 'tag good', 'Always on'));
      return [option('Use checked tools without asking', 'Tools reviewed and built by Docker, fixed to one version, without passwords, shut in a container. Off: you are asked about each.', sw('auto', s.autoTools, (v) => save({ autoTools: v }))),
        fixed('Ask about every other tool', 'Anything the checks cannot settle waits for your yes.'), fixed('Background agents and the internet', 'They use a tool that reaches the internet only after your yes.'),
        fixed('Your files or the internet', 'A checked tool never gets both without asking.'), fixed('Nothing is published by itself', 'Background work stays on this computer, on its own branch.'), fixed('Only this computer', 'Smia\'s server answers this computer alone.')];
    },
    about() {
      const out = [rowOf('Smia', ['The window around your agents\' work.']), rowOf('ToDoBoard ' + info.version, ['Node ' + info.node + ' · port ' + info.port]), rowOf('Your settings and context', [info.folder]), rowOf('ToDoBoard\'s own folder', [info.board]), el('h2', null, 'Where your boards are')];
      for (const b of info.boards) out.push(rowOf(b.label, [b.file], twice('Take off the list', async () => { note = ''; try { await post('/api/projects', { action: 'forget', key: b.key }); info = await get('/api/settings'); await window.smia.reload(); note = b.label + ' is off the list. Its files are untouched.'; } catch (e) { note = e.message; } paint(); }))); return out;
    },
  };
  function paint() {
    if (window.smia.lent) return; const at = pane.scrollTop, body = el('div', 'settings-body'), was = document.activeElement, label = pane.contains(was) ? was.getAttribute('aria-label') || was.textContent : '', caret = was?.selectionStart;
    // Words typed but not saved yet, and lists chosen for "Add one", outlive a new drawing.
    const kept = new Map([...pane.querySelectorAll('input, select[data-keep]')].filter((x) => x.dataset.keep || x.value !== x.defaultValue).map((x) => [x.getAttribute('aria-label'), x.value])), opened = new Set([...pane.querySelectorAll('details[open]')].map((d) => d.querySelector('input')?.getAttribute('aria-label')));
    body.append(el('h1', null, SECTIONS.find((s) => s[0] === now)[1])); if (note) { const n = el('p', note === 'Saving…' ? 'muted' : 'err', note); n.setAttribute('role', 'status'); body.append(n); }
    if (info || now === 'general') body.append(...PAINT[now]()); else body.append(el('p', 'muted', 'Loading…'));
    const same = pane.firstChild?.dataset?.section === now; body.dataset.section = now; pane.replaceChildren(body); if (!same) return;
    for (const x of pane.querySelectorAll('input, select[data-keep]')) { const v = kept.get(x.getAttribute('aria-label')); if (v !== undefined) x.value = v; }
    for (const d of pane.querySelectorAll('details')) if (opened.has(d.querySelector('input')?.getAttribute('aria-label'))) d.open = true;
    pane.scrollTop = at; if (label) { const x = [...pane.querySelectorAll('[aria-label], button')].find((y) => (y.getAttribute('aria-label') || y.textContent) === label); x?.focus(); if (x?.type === 'text' && Number.isInteger(caret)) x.setSelectionRange(caret, caret); }
  }
  window.smia.settings = { open };
})();

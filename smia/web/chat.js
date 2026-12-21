// The chat on the left: the owner talks to Claude, Codex or the local AI about the chosen project.
(function () {
  const { $, el, button, twice, get, post, clock, remember, recall } = window.smia;
  const NAMES = { claude: 'Claude', codex: 'Codex', local: 'Local AI' };
  let key = null, list = [], chat = null, fresh = { engine: '', mode: '' }, defaults = null, note = '', timer = 0, drafts = {};
  const url = (id) => '/api/' + encodeURIComponent(key) + '/chat' + (id ? '?id=' + id : '');

  const box = $('chat'), head = el('div', 'chat-head'), pick = el('select'), log = el('div', 'chat-log'), form = el('form', 'chat-form'), text = el('textarea'), bar = el('div', 'chat-bar');
  pick.setAttribute('aria-label', 'Chats'); text.setAttribute('aria-label', 'Message'); text.rows = 3; log.setAttribute('role', 'log'); log.tabIndex = 0;
  const startNew = () => { keepDraft(); asked++; chat = null; note = ''; text.value = drafts[key + '/'] || ''; paint(); text.focus(); };
  head.append(pick, button('New', startNew));
  form.append(text, bar); box.append(head, log, form);
  pick.addEventListener('change', () => { if (pick.value) open(pick.value); else startNew(); });
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
  form.addEventListener('submit', (e) => { e.preventDefault(); send(); });
  function keepDraft() { if (key) drafts[key + '/' + (chat?.id || '')] = text.value; }

  // Code blocks, inline code and bold; everything else stays plain text. Never as HTML.
  function rich(value) {
    const out = el('div', 'said');
    value.split(/```[^\n]*\n?/).forEach((part, i) => {
      if (i % 2) { out.append(el('pre', null, part.replace(/\n$/, ''))); return; }
      for (const p of part.split(/\n{2,}/)) { if (!p.trim()) continue; const n = el('p'); for (const bit of p.trim().split(/(`[^`\n]+`|\*\*[^*\n]+\*\*)/)) n.append(/^`.+`$/.test(bit) ? el('code', null, bit.slice(1, -1)) : /^\*\*.+\*\*$/.test(bit) ? el('b', null, bit.slice(2, -2)) : document.createTextNode(bit)); out.append(n); }
    });
    return out;
  }
  const drawn = []; let picked = '', noted = ''; const foot = el('div'), hello = el('p', 'muted', 'Ask about this project, or say what you want done. The agent sees the project\'s files, its board and your context.');
  log.append(foot);
  function message(m, live) {
    const mine = m.by === 'you', d = el('div', mine ? 'msg mine' : 'msg'); d.append(el('small', null, (mine ? 'You' : NAMES[m.by] || m.by) + ' · ' + clock(m.at)));
    if (m.steps?.length) { const x = el('details'); x.append(el('summary', null, live ? m.steps.at(-1) : m.steps.length + (m.steps.length === 1 ? ' step' : ' steps'))); for (const t of m.steps) x.append(el('p', 'step', t)); d.append(x); }
    if (m.text) d.append(rich(m.text)); else if (live) d.append(el('p', 'muted', 'Thinking…'));
    if (m.stopped) d.append(el('p', 'muted', 'Stopped.')); if (m.error) d.append(el('p', 'err', m.error)); return d;
  }
  // Only what changed is drawn again, so selected text and open lists stay while an answer comes in.
  function paint() {
    const names = JSON.stringify([list.map((c) => [c.id, c.title, c.busy])]);
    if (names !== picked && document.activeElement !== pick) { picked = names; pick.replaceChildren(new Option(list.length ? 'New chat' : 'No chats yet', '')); for (const c of list) pick.append(new Option((c.busy ? '● ' : '') + c.title, c.id)); }
    if (pick.value !== (chat?.id || '') && document.activeElement !== pick) pick.value = chat?.id || '';
    const low = log.scrollHeight - log.scrollTop - log.clientHeight < 60, messages = chat?.messages || [];
    messages.forEach((m, n) => { const live = Boolean(chat.busy) && n === messages.length - 1, sign = JSON.stringify([chat.id, m, live]); if (drawn[n]?.sign === sign) return; const node = message(m, live), old = drawn[n]?.node; if (old) { if (old.querySelector('details')?.open && node.querySelector('details')) node.querySelector('details').open = true; old.replaceWith(node); } else log.insertBefore(node, foot); drawn[n] = { sign, node }; });
    while (drawn.length > messages.length) drawn.pop().node.remove();
    const sign = String(!chat) + note; if (sign !== noted) { noted = sign; foot.replaceChildren(...(chat ? [] : [hello]), ...(note ? [el('p', 'err', note)] : [])); }
    if (low) log.scrollTop = log.scrollHeight;
    paintBar();
  }
  let barSign = '';
  function paintBar() {
    const engine = chat?.engine || fresh.engine || defaults?.chatEngine || 'claude', mode = chat?.mode || fresh.mode || defaults?.chatMode || 'look', busy = Boolean(chat?.busy), sign = [engine, mode, busy, chat?.id].join(); if (sign === barSign) return; barSign = sign;
    const who = el('select'); who.setAttribute('aria-label', 'Who answers'); for (const [v, n] of Object.entries(NAMES)) who.append(new Option(n, v)); who.value = engine; who.disabled = Boolean(chat); who.title = chat ? 'A chat stays with one AI. Press New to talk to another.' : ''; who.addEventListener('change', () => { fresh.engine = who.value; paint(); });
    const how = el('select'); how.setAttribute('aria-label', 'What it may do'); how.append(new Option('Look and plan', 'look'), new Option('Work: change files', 'work')); how.value = engine === 'local' ? 'look' : mode; how.disabled = busy || engine === 'local'; how.addEventListener('change', () => { if (chat) chat.mode = how.value; else fresh.mode = how.value; paint(); });
    bar.replaceChildren(who, how, el('span', 'grow'));
    if (chat && !busy) bar.append(twice('Delete', async () => { const id = chat.id; await post(url(), { action: 'remove', id }).catch(() => {}); if (chat?.id === id) { asked++; chat = null; } await reload(); paint(); }));
    if (busy) bar.append(button('Stop', () => post(url(), { action: 'stop', id: chat.id }).then(pull, () => {}))); else { const b = el('button', 'main', 'Send'); bar.append(b); }
    text.placeholder = mode === 'work' && engine !== 'local' ? 'Say what to do. It may change files in this project.' : 'Write to ' + NAMES[engine] + '…';
  }
  let sending = false, asked = 0;
  async function send() {
    const say = text.value.trim(); if (!say || chat?.busy || sending) return; note = ''; sending = true;
    const k = key, old = chat?.id, body = { action: 'send', text: say, ...(chat ? { id: chat.id, mode: chat.mode } : { ...(fresh.engine ? { engine: fresh.engine } : {}), ...(fresh.mode ? { mode: fresh.mode } : {}) }) };
    const from = k + '/' + (old || ''), here = () => k === key && (chat?.id || '') === (old || ''); text.value = ''; delete drafts[from];
    try {
      const { id } = await post('/api/' + encodeURIComponent(k) + '/chat', body); if (!here()) return;
      const more = text.value; if (more) drafts[k + '/' + id] = more; await open(id, true); await reload();
    } catch (e) { // the words are never lost
      if (here()) { note = e.message; text.value = text.value ? say + '\n' + text.value : say; paint(); } else drafts[from] = say;
    } finally { sending = false; }
  }
  async function open(id, moved) {
    const k = key, mine = ++asked; if (chat?.id !== id && !moved) keepDraft();
    let c = null; try { c = await get(url(id)); } catch { /* removed */ }
    if (k !== key || mine !== asked) return;
    if (chat?.id !== id) text.value = drafts[k + '/' + id] || ''; if (moved) delete drafts[k + '/'];
    chat = c; if (c) remember('smia-chat-' + k, id); paint(); log.scrollTop = log.scrollHeight; plan();
  }
  async function pull() {
    const id = chat?.id, k = key, mine = asked; if (!id) return;
    try { const c = await get(url(id) + '&rev=' + (chat.rev || '')); if (!c || chat?.id !== id || k !== key || mine !== asked) return; const mode = chat.mode, done = chat.busy && !c.busy; chat = c; if (!c.busy) chat.mode = mode; if (done) reload(); paint(); } catch { /* the page says when the server is gone */ }
  }
  async function reload() { const k = key; try { const l = await get(url()); if (k === key) { list = l; paint(); } } catch { /* later */ } }
  function plan() { clearTimeout(timer); if (box.hidden || !key) return; timer = setTimeout(async () => { if (chat?.busy) await pull(); plan(); }, chat?.busy ? 700 : 1500); }
  window.smia.chat = {
    async show(k) {
      if (!defaults) try { defaults = (await get('/api/settings')).settings; } catch { /* its defaults */ }
      if (k !== key) { keepDraft(); asked++; key = k; chat = null; list = []; note = ''; text.value = drafts[k + '/'] || ''; paint(); await reload(); const last = recall('smia-chat-' + k); if (k === key && list.some((c) => c.id === last)) await open(last); }
      paint(); plan();
    },
    /// Puts words in the empty message box; the owner sends them.
    suggest(k, words) { drafts[k + '/'] ||= words; if (key === k && !chat && !text.value.trim()) text.value = words; text.focus(); },
    defaults(d) { defaults = d; barSign = ''; paint(); },
  };
})();

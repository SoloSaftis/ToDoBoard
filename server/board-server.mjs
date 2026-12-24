// The board's page server: every list on this computer with its page, and what that page and the agents ask
// of it. It listens on this computer only. ToDoBoard is this and no more (server.mjs there); in Smia,
// server.mjs puts the window around it. `around` is what may be added:
//   home            what the start page says besides the projects (start-page.mjs)
//   web             a folder whose files come before the board's own under /app/; without it no page leads to Smia
//   route(...)      an address of its own; NEXT when it is not one
//   project(...)    the same below /api/<key>/
//   agents(...)     what agents ask of a project besides tools; null when it is not that
//   ready()         when it listens
//   leave(agreed)   stops the rest and says when it has; nothing but it sets how long that may take
//   whileLeaving(...)   what may still be changed meanwhile, as `parts` of the address
//   atSignal(signal, leaving)   a word before it leaves
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Conflict, HERE, config, findList, load, version } from './store.mjs';
import { RULES } from './rules.mjs';
import { Awake } from './awake.mjs';
import { statsOf } from './attempts.mjs';
import { box, dropRefused, toolRequest } from './toolservice.mjs';
import { isNonStop, isPaused, liveClaim, pageWrite, workWaits, rowList } from './lists.mjs';
import { systemsOf } from './systems.mjs';
import { FOOT, NAME } from './program.mjs';
import { html, startPage } from './start-page.mjs';
import { agentUse, choice, shortOfMemory } from './capacity.mjs';

let registry; try { registry = config(); } catch (e) { console.error(e.message); process.exit(1); }
export const port = Number(process.env.TODO_PORT) || registry.port;
export const HOSTS = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
export const ORIGINS = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
/// Which list a page was made for: a name can be given to another project while the page is open.
export const listId = (list) => createHash('sha256').update(String(list.file)).digest('hex').slice(0, 16);
const PAGE = path.join(HERE, 'page.html');

// Stands in for the page's hosted database: same calls, backed by this server.
const adapter = (key, made) => `<script src="/app/theme-picker.js" defer></script><script src="/app/silence.js"></script><script src="/app/turn.js"></script><script src="/app/names.js"></script><script src="/app/flowmap.js"></script><script src="/app/workshop-art.js" defer></script><script src="/app/workshop.js" defer></script><script>
(function () {
  var base = "/api/${key}", made = "${made}", docs = {}, seen = null, listeners = [], loaded = false;
  function snap(p) { var body = docs[p]; return { id: p.split("/").pop(), exists: !!body, data: function () { return body ? JSON.parse(JSON.stringify(body)) : undefined; }, metadata: { fromCache: false, hasPendingWrites: false } }; }
  function fire() { listeners.forEach(function (f) { try { f(); } catch (e) {} }); }
  var sequence = 0, applied = 0, waiting = false;
  function pull() {
    var request = ++sequence;
    return fetch(base + "/state" + (seen ? "?since=" + encodeURIComponent(seen) : ""), { cache: "no-store", signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined }).then(function (r) {
      if (r.status === 422) return r.text().then(function (words) { if (request >= applied) window.todoBroken = words; throw new Error("Damaged"); });
      window.todoBroken = ""; if (!r.ok) throw new Error("Board unavailable");
      if (request >= applied) { window.todoCodex = r.headers.get('X-ToDo-Codex'); window.todoMemory = r.headers.get('X-ToDo-Memory') || ''; }
      return r.status === 204 ? null : r.json();
    }).then(function (state) {
      if (request < applied) return;
      if (state && (!state.docs || typeof state.docs !== "object")) throw new Error("Invalid board");
      applied = request;
      window.todoSync = { last: Date.now(), online: true };
      if (state) { docs = state.docs; seen = state.version; loaded = true; fire(); }
    }).catch(function () {
      if (request >= applied) window.todoSync = { last: window.todoSync?.last, rest: window.todoSync?.rest, online: false };
    });
  }
  function send(op, p, data, changes) {
    return fetch(base + "/write", { method: "POST", headers: { "content-type": "application/json", "x-todo": "1" }, body: JSON.stringify({ op: op, path: p, data: data, changes: changes, list: made }) })
      .then(function (r) { if (!r.ok) throw { code: r.status === 409 ? "conflict" : "invalid_argument" }; seen = null; return pull(); });
  }
  function doc(p) { return { id: p.split("/").pop(), path: p,
    set: function (d) { return send("set", p, d); }, update: function (d) { return send("update", p, d); }, delete: function (d) { return send("delete", p, d); },
    onSnapshot: function (next) { var f = function () { next(snap(p)); }; listeners.push(f); if (loaded) f(); return function () {}; } }; }
  var db = { doc: doc, all: function (list) { return send("all", undefined, undefined, list); }, collection: function (c) { return { doc: function (id) { return doc(c + "/" + id); },
    onSnapshot: function (next) { var f = function () { var all = Object.keys(docs).filter(function (p) { return p.indexOf(c + "/") === 0; }).sort().map(snap); next({ docs: all, size: all.length, empty: !all.length, metadata: { fromCache: false, hasPendingWrites: false } }); }; listeners.push(f); if (loaded) f(); return function () {}; } }; } };
  window.claude = { use: function (n) { return Promise.resolve(n === "db" ? db : null); } };
  window.todoRoom = function () { return fetch('/api/room?key=${key}', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('No answer'); return r.json(); }); };
  // Only while someone can see it: not while the window is hidden, nor while Smia shows another page over it.
  var inView = function () { try { return !document.hidden && (!window.frameElement || window.frameElement.offsetParent !== null); } catch (e) { return !document.hidden; } };
  // One question at a time: while an answer is slow, the next turns wait for it.
  // "rest": until when nobody looked, so a quiet time of its own is not taken for a lost server.
  var shown = true, look = function () { var now = inView(); if (window.todoSync && (!now || !shown)) window.todoSync.rest = Date.now(); shown = now; if (now && !waiting) { waiting = true; pull().then(function () { waiting = false; }); } };
  pull(); setInterval(look, 2000); document.addEventListener("visibilitychange", look);
})();
</script>`;

const ALONE = '<script>window.todoAlone = true;</script>'; // there is no Smia here to lead to
const SHELL_HEAD = '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;box-sizing:border-box}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style></head><body>';
// The board's colours are there before anything of it is drawn.
const BOARD_HEAD = SHELL_HEAD.replace('</head>', '<script src="/app/palettes.js"></script><script src="/app/themes.js"></script></head>');

export function send(res, status, body, type = 'text/plain; charset=utf-8', policy = "frame-ancestors 'self'") {
  res.writeHead(status, {
    'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer', 'x-frame-options': 'SAMEORIGIN', 'content-security-policy': policy, // only our own workbench may show the board inside itself
  });
  res.end(body);
}

export function readBody(req, max = 300000, raw = false) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (chunk) => { size += chunk.length; if (size <= max) { chunks.push(chunk); return; } chunks.length = 0; reject(new Error('too large')); }); // the rest is let through unread: a line that is cut gets no answer
    req.on('end', () => resolve(raw ? Buffer.concat(chunks) : Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/// What an added route answers when an address is not its own.
export const NEXT = Symbol('next');
const TYPES = { json: 'application/json', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', wasm: 'application/wasm', html: 'text/html' };
/// A file the page asks for: the window's own, or one of the board's.
export function sendFile(res, name, web) {
  const type = TYPES[name.split('.').pop()], file = [...(web ? [web] : []), path.join(HERE, '../board')].map((dir) => path.join(dir, name)).find((f) => fs.existsSync(f));
  return file ? send(res, 200, fs.readFileSync(file), `${type}${/png|wasm/.test(type) ? '' : '; charset=utf-8'}`) : send(res, 404, 'Not found');
}

export function serveBoards(around = {}) {
  const awake = new Awake();
  const server = http.createServer(async (req, res) => {
    try {
      // Only this machine's own pages may talk to it (blocks other sites and DNS tricks).
      if (!HOSTS.has(String(req.headers.host))) return send(res, 403, 'Forbidden');
      const url = new URL(req.url, `http://127.0.0.1:${port}`);
      const parts = url.pathname.split('/').filter(Boolean);

      // While it stops, nothing new begins, but for what the window around it lets through.
      if (leaving && !['GET', 'HEAD'].includes(req.method) && !around.whileLeaving?.(parts)) return send(res, 503, JSON.stringify({ error: `${NAME} is stopping. Try again when it is back.` }), 'application/json');

      // Another website may not even make us look something up.
      if (parts[0] === 'api' && ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) return send(res, 403, 'Forbidden');

      if (req.method === 'GET' && parts.length === 0) {
        return send(res, 200, startPage(NAME, config().projects.filter((l) => l.file), around.home), 'text/html; charset=utf-8');
      }
      if (req.method === 'GET' && parts[0] === 'app' && parts.length === 2 && /^[a-z0-9-]+\.(js|css|svg|png|wasm)$|^languages\.json$|^(tool|helper)\.html$/.test(parts[1])) return sendFile(res, parts[1], around.web?.());
      if (around.route && await around.route(req, res, url, parts) !== NEXT) return;
      if (req.method === 'GET' && parts.length === 2 && parts[0] === 'api' && parts[1] === 'boards') {
        return send(res, 200, JSON.stringify(config().projects.filter((l) => l.file && fs.existsSync(l.file)).map((l) => {
          try {
            const data = load(l.file), rows = rowList(data), n = (f) => rows.filter(f).length;
            return { key: l.key, list: listId(l), label: l.label, open: n((r) => !['done', 'dropped'].includes(r.status)), done: n((r) => r.status === 'done'), working: n((r) => r.status === 'in_progress'), nonStop: isNonStop(data), paused: isPaused(data) };
          } catch { return { key: l.key, list: listId(l), label: l.label, broken: true }; }
        })), 'application/json');
      }
      if (req.method === 'GET' && parts.length === 2 && parts[0] === 'api' && parts[1] === 'room') { // how many agents there is room for, and what the owner's number means
        const list = config().projects.find((l) => l.file && l.key === url.searchParams.get('key'));
        return send(res, 200, JSON.stringify(choice(list && load(list.file).docs['meta/summary'], list ? poolOf(list.key) : null)), 'application/json');
      }
      if (req.method === 'GET' && parts.length === 1) {
        const list = findList(parts[0]);
        const page = fs.readFileSync(PAGE, 'utf8').replaceAll('__LIST_LABEL__', () => html(list.label)).replace(/ToDoBoard v[\d.]+/, (was) => FOOT || was)
          .replace('__AGENT_RULES__', () => RULES.map((rule) => `<li>${html(rule)}</li>`).join(''));
        return send(res, 200, `${BOARD_HEAD}${around.web ? '' : ALONE}${adapter(list.key, listId(list))}${page}</body></html>`, 'text/html; charset=utf-8');
      }
      if (parts[0] === 'api' && parts.length === 3) {
        const list = findList(parts[1]);
        if (req.method === 'POST' && req.headers['x-todo-list'] !== undefined && req.headers['x-todo-list'] !== listId(list)) return send(res, 409, JSON.stringify({ error: 'Another project has this name now. Load the page again.' }), 'application/json');
        if (req.method === 'GET' && parts[2] === 'state') {
          if (/^[a-z0-9-]{2,40}$/.test(list.key)) {
            const { pulse, stat } = heartbeat(list.key);
            if (stat) {
              const live = Date.now() - stat.mtimeMs < 15000;
              let auto = false;
              if (live && stat.isFile() && stat.size < 32) {
                try { auto = fs.readFileSync(pulse, 'utf8').startsWith('auto '); } catch { /* service restarted */ }
              }
              res.setHeader('X-ToDo-Codex', !live ? 'offline' : auto ? 'automatic' : 'online');
            }
          }
          const short = shortOfMemory({ working: agentUse().running }); if (short) res.setHeader('X-ToDo-Memory', short);
          const current = version(list.file);
          if (url.searchParams.get('since') === current) { res.writeHead(204, { 'cache-control': 'no-store' }); return res.end(); }
          let docs; try { ({ docs } = load(list.file)); } catch (error) { if (error.code) throw error; return send(res, 422, `The file with this board's tasks is damaged, so nothing is shown and nothing is written to it: ${list.file}. Put back a copy of it, or mend it by hand.`); }
          return send(res, 200, JSON.stringify({ version: current, docs }), 'application/json');
        }
        if (req.method === 'POST' && parts[2] === 'write') {
          if (req.headers['x-todo'] !== '1' || !ORIGINS.has(String(req.headers.origin))) return send(res, 403, 'Forbidden');
          const { op, path: docPath, data, changes, list: made } = JSON.parse(await readBody(req));
          if (made !== undefined && made !== listId(list)) return send(res, 409, 'Another project has this address now');
          if (op === 'all') { if (!Array.isArray(changes) || changes.length > 2000 || changes.some((c) => c?.op !== 'update' || !String(c.path).startsWith('tasks/'))) return send(res, 400, 'Bad request'); pageWrite(list.file, changes); return send(res, 200, JSON.stringify({ ok: true, version: version(list.file) }), 'application/json'); }
          pageWrite(list.file, [{ op, path: docPath, body: data }]);
          if (docPath === 'meta/summary' && data?.tools) dropRefused(list.file);
          return send(res, 200, JSON.stringify({ ok: true, version: version(list.file) }), 'application/json');
        }
        if (around.project && await around.project(req, res, url, parts, list) !== NEXT) return;
        if (req.method === 'GET' && parts[2] === 'stats') return send(res, 200, JSON.stringify(statsOf(rowList(load(list.file)))), 'application/json');
        if (req.method === 'POST' && parts[2] === 'tools') {
          // Agents on this computer, never a web page: a page always sends its origin.
          if (req.headers['x-todo'] !== '1' || req.headers.origin !== undefined) return send(res, 403, 'Forbidden');
          const request = JSON.parse(await readBody(req));
          try { return send(res, 200, JSON.stringify(await (around.agents?.(list.key, request ?? {}) ?? toolRequest(list.key, request ?? {}))), 'application/json'); }
          catch (error) { return send(res, 422, JSON.stringify({ error: String(error.message).slice(0, 600) }), 'application/json'); }
        }
      }
      return send(res, 404, 'Not found');
    } catch (error) {
      if (error instanceof Conflict) return send(res, 409, 'Changed since you saw it');
      return send(res, 400, 'Request refused');
    }
  });

  /// How many workers a board's background service was set up with; null when none runs.
  function poolOf(key) {
    const { pulse, stat } = heartbeat(key); if (!stat?.isFile() || stat.size >= 32 || Date.now() - stat.mtimeMs >= 15000) return null;
    try { const said = fs.readFileSync(pulse, 'utf8'); return Number(/^(?:auto )?\d+ (\d+)$/.exec(said)?.[1]) || (said.startsWith('auto ') ? 2 : 8); } catch { return null; }
  }
  function heartbeat(key) {
    const pulse = path.join(process.env.TODO_HOME ? path.join(process.env.TODO_HOME, 'state') : path.join(os.homedir(), '.local/state/todoboard'), key, 'heartbeat');
    return { pulse, stat: fs.statSync(pulse, {throwIfNoEntry:false}) };
  }

  /// Non-stop work is under way on a board: an agent is on a task, or a background worker is there to
  /// take the next one.
  function busyNonStop(list) {
    const data = load(list.file);
    if (!isNonStop(data)) return false;
    const views = [null, ...new Set(Object.values(data.docs).flatMap((d) => systemsOf(d)))].map((s) => rowList(data, s));
    if (views.some((rows) => rows.some((r) => liveClaim(r)))) return true;
    const { stat } = heartbeat(list.key);
    return !isPaused(data) && Boolean(stat) && Date.now() - stat.mtimeMs < 15000 && workWaits(list.key);
  }
  let lastBusy = 0;
  function watch() {
    if (leaving) return;
    let lists = []; try { lists = config().projects; } catch { /* projects.json is being changed or is damaged: look again soon */ }
    for (const list of lists) {
      if (!list.file || !fs.existsSync(list.file)) continue;
      try { if (busyNonStop(list)) lastBusy = Date.now(); } catch { /* busy or damaged list: look again soon */ }
    }
    awake.set(Date.now() - lastBusy < 120000); // short gaps between two tasks do not count
  }

  let leaving = false;
  const leave = (agreed = false) => { if (leaving) return; leaving = true; box.stopAll(); awake.set(false); Promise.resolve().then(() => around.leave?.(agreed)).catch(() => {}).finally(() => setTimeout(() => process.exit(0), 300)); };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { around.atSignal?.(signal, leaving); leave(); });
  for (const out of [process.stdout, process.stderr]) out.on('error', () => {}); // a terminal that is closed takes no more words

  let waits = 0;
  server.on('error', async (error) => {
    if (error.code === 'EADDRINUSE') {
      // Another session already runs it: nothing to do. Any other program can hold the port for a
      // moment with a connection of its own: then try again for a while.
      if (await fetch(`http://127.0.0.1:${port}/api/boards`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok || r.status === 400, () => false)) { console.log(`already running on ${port}`); process.exit(0); }
      if (++waits <= 20) { setTimeout(() => server.listen(port, '127.0.0.1'), 500); return; }
      console.error(`Another program uses port ${port}. Change "port" in projects.json, or stop that program.`); process.exit(1);
    }
    console.error(error.message); process.exit(1);
  });
  server.once('listening', () => { if (!leaving) around.ready?.(); console.log(`to-do lists on http://127.0.0.1:${port}/`); setInterval(watch, 10000).unref(); watch(); });
  server.listen(port, '127.0.0.1');
  return { server, leave, isLeaving: () => leaving };
}

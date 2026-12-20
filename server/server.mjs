#!/usr/bin/env node
// Local to-do page server. Serves each local list at http://127.0.0.1:<port>/<key> from a
// JSON file on this PC: no account, no sign-in, nothing leaves the machine.
// Loopback only. Exits quietly if another copy already holds the port.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { Conflict, HERE, config, findList, load, version, write } from './store.mjs';

const { port, projects: lists } = config();
const HOSTS = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
const ORIGINS = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`]);
const PAGE = path.join(HERE, 'page.html');
// Registry text goes into HTML: escape it.
const html = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Stands in for the page's hosted database: same calls, backed by this server.
const adapter = (key) => `<script>
(function () {
  var base = "/api/${key}", docs = {}, seen = null, listeners = [], loaded = false;
  function snap(p) { var body = docs[p]; return { id: p.split("/").pop(), exists: !!body, data: function () { return body ? JSON.parse(JSON.stringify(body)) : undefined; }, metadata: { fromCache: false, hasPendingWrites: false } }; }
  function fire() { listeners.forEach(function (f) { try { f(); } catch (e) {} }); }
  var sequence = 0, applied = 0;
  function pull() {
    var request = ++sequence;
    return fetch(base + "/state" + (seen ? "?since=" + encodeURIComponent(seen) : ""), { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("Board unavailable");
      if (request >= applied) window.todoCodex = r.headers.get('X-ToDo-Codex');
      return r.status === 204 ? null : r.json();
    }).then(function (state) {
      if (request < applied) return;
      if (state && (!state.docs || typeof state.docs !== "object")) throw new Error("Invalid board");
      applied = request;
      window.todoSync = { last: Date.now(), online: true };
      if (state) { docs = state.docs; seen = state.version; loaded = true; fire(); }
    }).catch(function () {
      if (request >= applied) window.todoSync = { last: window.todoSync?.last, online: false };
    });
  }
  function send(op, p, data) {
    return fetch(base + "/write", { method: "POST", headers: { "content-type": "application/json", "x-todo": "1" }, body: JSON.stringify({ op: op, path: p, data: data }) })
      .then(function (r) { if (!r.ok) throw { code: r.status === 409 ? "conflict" : "invalid_argument" }; seen = null; return pull(); });
  }
  function doc(p) { return { id: p.split("/").pop(), path: p,
    set: function (d) { return send("set", p, d); }, update: function (d) { return send("update", p, d); }, delete: function () { return send("delete", p); },
    onSnapshot: function (next) { var f = function () { next(snap(p)); }; listeners.push(f); if (loaded) f(); return function () {}; } }; }
  var db = { doc: doc, collection: function (c) { return { doc: function (id) { return doc(c + "/" + id); },
    onSnapshot: function (next) { var f = function () { var all = Object.keys(docs).filter(function (p) { return p.indexOf(c + "/") === 0; }).sort().map(snap); next({ docs: all, size: all.length, empty: !all.length, metadata: { fromCache: false, hasPendingWrites: false } }); }; listeners.push(f); if (loaded) f(); return function () {}; } }; } };
  window.claude = { use: function (n) { return Promise.resolve(n === "db" ? db : null); } };
  pull(); setInterval(pull, 2000);
})();
</script>`;

const SHELL_HEAD = '<!doctype html><html><head><meta charset=utf8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover"><style>:root{color-scheme:light;box-sizing:border-box}body{margin:0;padding:0;font:14px -apple-system,BlinkMacSystemFont,sans-serif}img{max-width:100%}[hidden]:not([hidden=until-found i]){display:none!important}</style></head><body>';

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (chunk) => { size += chunk.length; if (size > 300000) { reject(new Error('too large')); req.destroy(); } else chunks.push(chunk); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    // Only this machine's own pages may talk to it (blocks other sites and DNS tricks).
    if (!HOSTS.has(String(req.headers.host))) return send(res, 403, 'Forbidden');
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const parts = url.pathname.split('/').filter(Boolean);

    if (req.method === 'GET' && parts.length === 0) {
      const links = config().projects.filter((l) => l.file).map((l) => `<p><a href="/${encodeURIComponent(l.key)}">${html(l.label)}</a></p>`).join('');
      return send(res, 200, `${SHELL_HEAD}<main style="padding:24px"><h1>To-do lists on this PC</h1>${links}</main></body></html>`, 'text/html; charset=utf-8');
    }
    if (req.method === 'GET' && parts.length === 1) {
      const list = findList(parts[0]);
      const page = fs.readFileSync(PAGE, 'utf8').replaceAll('__LIST_LABEL__', () => html(list.label));
      return send(res, 200, `${SHELL_HEAD}${adapter(list.key)}${page}</body></html>`, 'text/html; charset=utf-8');
    }
    if (parts[0] === 'api' && parts.length === 3) {
      const list = findList(parts[1]);
      if (req.method === 'GET' && parts[2] === 'state') {
        if (/^[a-z0-9-]{2,40}$/.test(list.key)) {
          const pulse = path.join(os.homedir(), '.local/state/todoboard', list.key, 'heartbeat');
          const stat = fs.statSync(pulse, {throwIfNoEntry:false});
          if (stat) {
            const live = Date.now() - stat.mtimeMs < 15000;
            let auto = false;
            if (live && stat.isFile() && stat.size < 32) {
              try { auto = fs.readFileSync(pulse, 'utf8').startsWith('auto '); } catch { /* service restarted */ }
            }
            res.setHeader('X-ToDo-Codex', !live ? 'offline' : auto ? 'automatic' : 'online');
          }
        }
        const current = version(list.file);
        if (url.searchParams.get('since') === current) { res.writeHead(204, { 'cache-control': 'no-store' }); return res.end(); }
        return send(res, 200, JSON.stringify({ version: current, docs: load(list.file).docs }), 'application/json');
      }
      if (req.method === 'POST' && parts[2] === 'write') {
        if (req.headers['x-todo'] !== '1' || !ORIGINS.has(String(req.headers.origin))) return send(res, 403, 'Forbidden');
        const { op, path: docPath, data } = JSON.parse(await readBody(req));
        write(list.file, op, docPath, data);
        return send(res, 200, JSON.stringify({ ok: true, version: version(list.file) }), 'application/json');
      }
    }
    return send(res, 404, 'Not found');
  } catch (error) {
    if (error instanceof Conflict) return send(res, 409, 'Changed since you saw it');
    return send(res, 400, 'Request refused');
  }
});

server.on('error', (error) => {
  // Another session already runs it: nothing to do.
  if (error.code === 'EADDRINUSE') { console.log(`already running on ${port}`); process.exit(0); }
  console.error(error.message); process.exit(1);
});
server.listen(port, '127.0.0.1', () => console.log(`to-do lists on http://127.0.0.1:${port}/`));

#!/usr/bin/env node
// ToDoBoard's page server: the boards on this computer, at http://127.0.0.1:<port>/<project>.
// Loopback only. Exits quietly if another copy already holds the port.
//   node server/server.mjs
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { NEXT, send, serveBoards } from './board-server.mjs';
import { command, say } from './start-page.mjs';
import { HERE, config } from './store.mjs';

// This program keeps the code it started with in memory, but reads the page from disk each time. After an update
// the two would not fit together, so then the page only says what to do.
const code = () => { const h = createHash('sha256'); for (const f of fs.readdirSync(HERE).filter((n) => n.endsWith('.mjs')).sort()) h.update(f).update(fs.readFileSync(path.join(HERE, f))); return h.digest('hex'); };
const started = code();
const updated = () => { try { return code() !== started; } catch { return true; } }; // in the middle of an update

const ADD = command('node bin/todo.mjs register "/path/to/MyApp"');
serveBoards({
  home: {
    first: `<p>Begin with a project of yours. Run this in the ToDoBoard folder, with the path of the project:</p>${ADD}<p class="quiet">The project shows here by itself. Its list is kept in the project's own folder, in <code>.todo</code>.</p>`,
    more: `<details><summary>Add a project</summary><p>Run this in the ToDoBoard folder, with the path of the project:</p>${ADD}</details>`,
    links: '<a href="https://github.com/SoloSaftis/ToDoBoard/blob/main/docs/guide.md" target="_blank" rel="noopener noreferrer">Read the guide</a>',
  },
  route(req, res, url, parts) {
    if (req.method !== 'GET') return NEXT;
    const [name] = parts;
    if (parts.length === 1 && name === 'favicon.ico') return send(res, 200, fs.readFileSync(path.join(HERE, '../addon/.claude-plugin/icon.png')), 'image/png');
    if (parts.length === 1 && name === 'app') { res.writeHead(302, { location: '/', 'cache-control': 'no-store' }); return res.end(); } // the start page of 2.0.0
    if (url.pathname === '/api/look') return send(res, 200, '{"desktop":""}', 'application/json'); // the colours of the desktop are not read
    if (parts.length !== 1) return NEXT;
    if (updated()) return send(res, 503, say('ToDoBoard was updated', `<p>The program that shows this page is still the old one. Stop it and start it again, then load this page again:</p><div class="command"><code>node server/server.mjs</code></div><p>Your tasks are safe in their own files.</p>`, true), 'text/html; charset=utf-8');
    if (!config().projects.some((p) => p.key === name)) return send(res, 404, say('There is no board here', '<p>No project has this name. <a href="/">See the boards on this computer</a>.</p>'), 'text/html; charset=utf-8');
    return NEXT;
  },
});

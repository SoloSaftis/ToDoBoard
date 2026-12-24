// The start page, at /: the projects on this computer, and with none yet, how to begin. It wears the colours and the font
// that were chosen for the board, and has the board's room on top. Everything a list says is escaped here.
import fs from 'node:fs';
import path from 'node:path';
import { HERE, load } from './store.mjs';
import { rowList, turnOf } from './lists.mjs';

export const html = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ago = (at) => { const m = Math.max(0, Math.floor((Date.now() - at) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : m < 2880 ? 'yesterday' : `${Math.floor(m / 1440)} days ago`; };
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

// The colours and how they are chosen are the board's own: read out of its page, so there is one place to change them.
function dress() {
  const page = fs.readFileSync(path.join(HERE, 'page.html'), 'utf8'), css = page.indexOf(':root {'), end = page.indexOf('\na { color', css), theme = /<script id="board-theme">[\s\S]*?<\/script>/.exec(page)?.[0] ?? '';
  return { theme, css: css < 0 || end < 0 ? '' : page.slice(css, end) };
}
const CSS = `
* { box-sizing: border-box; } body { margin: 0; background: var(--bg); color: var(--fg); font: 15px/1.5 var(--body, system-ui, sans-serif); } [hidden] { display: none !important; }
.wrap { width: 100%; max-width: calc(32px + max(1180px, min(92vw, 1500px), min(1500px + (100vw - 1920px) * .4664, 1840px))); margin: 0 auto; padding: 16px 16px 56px; display: flex; flex-direction: column; gap: 18px; }
header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; } h1 { font-size: 24px; letter-spacing: -.035em; line-height: 1.15; margin: 0; display: flex; align-items: center; gap: 12px; } h1 img { width: 26px; height: 26px; border-radius: 6px; } header p { margin: 0 auto 0 0; color: var(--muted); font-size: 13.5px; }
.theme { display: inline-flex; gap: 3px; padding: 3px; border: 1px solid var(--line); border-radius: 10px; background: var(--raised); } .theme button { border: 0; border-radius: 8px; background: none; color: var(--muted); font: inherit; font-size: 13px; font-weight: 600; padding: 5px 9px; cursor: pointer; } .theme button[aria-pressed="true"] { background: var(--surface); color: var(--green); box-shadow: inset 0 0 0 1px var(--line); text-decoration: underline; text-underline-offset: 4px; }
#studio { border-radius: 13px; overflow: hidden; background: #48507c; } #room { display: block; width: 100%; image-rendering: pixelated; }
h2 { font-size: 15px; font-weight: 680; margin: 0; overflow-wrap: anywhere; } .projects { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 330px), 1fr)); }
.project { display: flex; flex-direction: column; gap: 8px; height: 100%; padding: 14px 16px; border: 1px solid var(--line); border-radius: 12px; background: var(--surface); color: inherit; text-decoration: none; } .project:hover { background: var(--hover); border-color: var(--edge); } .project h2 { font-size: 17px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.project p { margin: 0; font-size: 13.5px; color: var(--muted); } .project .now { color: var(--fg); } .project .yours { color: var(--ochre); background: var(--honey); border-radius: 6px; padding: 2px 8px; font-weight: 600; } .bar { height: 4px; border-radius: 5px; background: var(--track); overflow: hidden; } .bar i { display: block; height: 100%; background: var(--done); } .project .when { margin-top: auto; font-size: 13px; }
.begin { border: 1px solid var(--line); border-radius: 12px; background: var(--surface); padding: 32px 20px; display: flex; flex-direction: column; align-items: center; gap: 14px; text-align: center; } .begin h2 { font-size: 22px; } .begin p { margin: 0; max-width: 64ch; text-wrap: balance; } .begin .quiet { color: var(--muted); font-size: 14px; }
.command { display: flex; gap: 8px; align-items: stretch; max-width: 100%; } .command code { flex: 0 1 auto; min-width: 0; overflow-wrap: anywhere; text-align: left; background: var(--raised); border: 1px solid var(--line); border-radius: 9px; padding: 9px 13px; font: 14px/1.5 ui-monospace, "Cascadia Mono", Consolas, monospace; }
.button { display: inline-flex; align-items: center; justify-content: center; min-height: 40px; border: 1px solid var(--edge); border-radius: 9px; background: var(--surface); color: var(--fg); padding: 0 14px; font: inherit; font-size: 14px; font-weight: 600; text-decoration: none; cursor: pointer; } .button.main { background: var(--create); border-color: var(--create); color: var(--on-create, var(--on-accent)); }
.links { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 20px; } a { color: var(--green); text-underline-offset: 3px; } details { color: var(--muted); font-size: 14px; } details summary { cursor: pointer; width: max-content; min-height: 32px; } details .command { margin: 8px 0; }
:is(a, button, summary):focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
@media (pointer: coarse), (max-width: 640px) { .theme { width: 100%; } .theme button { flex: 1; min-height: 44px; } .button { min-height: 44px; } details summary { min-height: 44px; align-content: center; } header p { flex: 1 1 100%; } }
@media (max-width: 560px) { .wrap { padding-inline: 10px; gap: 12px; } .begin { padding: 24px 14px; } .command { flex-direction: column; } }`;

/// A page of this program that is not a board, in the board's colours.
export function shell(title, body, { icon = '/favicon.ico', still = false } = {}) {
  const { theme, css } = dress();
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>${html(title)}</title><link rel="icon" href="${icon}">${still ? '' : '<script src="/app/palettes.js"></script><script src="/app/themes.js"></script>'}<style>${css}${CSS}</style>${still ? '' : theme}</head><body>${body}</body></html>`;
}
const THEMES = `<div class="theme" role="group" aria-label="Light or dark">${['System', 'Light', 'Dark'].map((n) => `<button type="button" id="theme-${n.toLowerCase()}" aria-pressed="false">${n}</button>`).join('')}</div>`;
/// A few words on a page of their own. still: without any script, for when those on the disk are not to be trusted.
export const say = (title, text, still = false) => shell(title, `<div class="wrap"><header><h1><img src="/favicon.ico" alt="">${html(title)}</h1><p></p>${still ? '' : THEMES}</header><div class="begin">${text}</div></div>`, { still });

function card(list) {
  const at = `/${encodeURIComponent(list.key)}`, make = (inside) => `<li><a class="project" href="${at}"><h2 title="${html(list.label)}">${html(list.label)}</h2>${inside}</a></li>`;
  let rows, used; try { used = fs.statSync(list.file).mtimeMs; rows = rowList(load(list.file)); } catch (e) { return { used: 0, yours: 0, html: make(`<p>${e.code === 'ENOENT' ? 'Its list is not there yet, or was moved.' : 'Its list can not be read.'}</p>`) }; }
  const all = rows.filter((r) => r.status !== 'dropped'), open = all.filter((r) => r.status !== 'done'), turns = open.map((r) => turnOf(r, rows)), yours = turns.filter((t) => t.yours).length, work = turns.filter((t) => t.need === 'work').length, done = all.length - open.length;
  const now = !all.length ? 'No tasks yet' : !open.length ? 'Every task is done' : [`${open.length} open`, work ? `${work} at work` : ''].filter(Boolean).join(' · ');
  return { used, yours, html: make(`<p class="now">${yours ? `<span class="yours">${yours} for you</span> ` : ''}${now}</p>${all.length ? `<div class="bar" role="img" aria-label="${done} of ${all.length} tasks done"><i style="width:${100 * done / all.length}%"></i></div>` : ''}<p class="when">${all.length ? `${done} of ${all.length} done · ` : ''}Last change ${ago(used)}</p>`) };
}
// The empty room, in today's light, as wide as the page.
const ROOM = `<div id="studio" hidden><canvas id="room" aria-hidden="true"></canvas></div><script src="/app/workshop.js"></script><script src="/app/workshop-art.js"></script><script>(function () {
  var box = document.getElementById('studio'), room = document.getElementById('room'), was = ''; if (!window.smiaRoom || !window.smiaWorkshop) return; box.hidden = false;
  function draw() { var o = window.smiaWorkshop.officeOf(0, box.clientWidth), plain = false, dark = document.documentElement.getAttribute('data-theme'); try { plain = JSON.parse(localStorage.getItem('smia-office') || '{}').plain === true; } catch (e) {}
    dark = dark ? dark === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; var key = [o.kind, o.desks, dark, plain].join(); if (key === was) return; was = key;
    window.smiaRoom.paint(room, { layout: o.kind, desks: o.desks, cast: [], scene: window.smiaWorkshop.sceneAt(new Date(), plain), dark: dark }); }
  draw(); addEventListener('resize', draw); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw); new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
})();</script>`;
// Shown again after a while away, or once the first project is there: what it says is new then.
const FRESH = (none) => `<script>(function () { var left = 0; document.addEventListener('visibilitychange', function () { if (document.hidden) left = Date.now(); else if (left && Date.now() - left > 20000) location.reload(); });
  document.querySelectorAll('[data-copy]').forEach(function (b) { b.addEventListener('click', function () { var code = b.parentElement.querySelector('code'); navigator.clipboard.writeText(code.textContent).then(function () { b.textContent = 'Copied'; }, function () { getSelection().selectAllChildren(code); b.textContent = 'Press Ctrl+C'; }); }); });
  ${none ? "setInterval(function () { if (!document.hidden) fetch('/api/boards', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (all) { if (all.length) location.reload(); }, function () {}); }, 3000);" : ''} })();</script>`;
/// The command that does something, with a button to copy it.
export const command = (text) => `<div class="command"><code>${html(text)}</code><button type="button" class="button" data-copy>Copy</button></div>`;

/// projects: from projects.json. home: { icon, first: how to begin, more: how to add another, links }, all of it HTML.
export function startPage(name, projects, home = {}) {
  const cards = projects.map(card).sort((a, b) => b.used - a.used), yours = cards.reduce((n, c) => n + c.yours, 0), none = !cards.length, icon = home.icon || '/favicon.ico';
  const words = none ? '' : many(cards.length, 'project', 'projects') + ' on this computer' + (yours ? ` · ${many(yours, 'task waits', 'tasks wait')} for you` : '');
  return shell(name, `<div class="wrap"><header><h1><img src="${icon}" alt="">${html(name)}</h1><p>${words}</p>${THEMES}</header>${ROOM}<main>${none
    ? `<div class="begin"><h2>One to-do list for you and your AI agents</h2><p>Agents take the tasks, do them and show proof. The board tells you when it is your turn.</p>${home.first ?? ''}${home.links ? `<p class="links">${home.links}</p>` : ''}</div>`
    : `<ul class="projects">${cards.map((c) => c.html).join('')}</ul>`}</main>${none ? '' : `<footer>${home.more ?? ''}${home.links ? `<p class="links" style="justify-content:flex-start">${home.links}</p>` : ''}</footer>`}</div>${FRESH(none)}`, { icon });
}

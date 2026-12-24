// Choosing the colours: small live samples, used in Settings (General) and on a board that is open on its own.
(function () {
  const T = globalThis.smiaThemes; if (!T) return;
  const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const STYLE = `.tp { border: 0; margin: 0; padding: 0; min-width: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); gap: 10px; }
.tp.tp label { position: relative; display: block; margin: 0; padding: 0; min-height: 0; white-space: normal; cursor: pointer; font-size: 13px; line-height: 1.35; font-weight: 400; } .tp input { position: absolute; opacity: 0; width: 100%; height: 100%; inset: 0; margin: 0; cursor: pointer; }
.tp-look { display: block; padding: 9px 9px 0; height: 84px; overflow: hidden; border: 1px solid var(--edge); border-radius: 10px; margin-bottom: 5px; }
.tp-card { display: grid; grid-template-columns: 1fr auto; gap: 5px 8px; align-items: center; height: 100%; align-content: start; border: 1px solid; border-bottom: 0; border-radius: 7px 7px 0 0; padding: 8px 9px; } .tp-card b { font-size: 17px; line-height: 1; font-weight: 650; display: inline; } .tp-card i { font-style: normal; font-size: 11px; line-height: 1.5; border-radius: 5px; padding: 1px 6px; } .tp-card u { grid-column: 1 / -1; text-decoration: none; font-size: 11px; line-height: 1.3; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tp-name { display: flex; justify-content: space-between; gap: 6px; font-weight: 600; } .tp-name em { font-style: normal; font-weight: 500; } .tp-about { display: block; color: var(--muted); font-size: 12px; }
.tp input:checked + .tp-look { outline: 2px solid var(--fg); outline-offset: 1px; } .tp input:focus-visible + .tp-look { outline: 3px solid var(--fg); outline-offset: 3px; } .tp label:hover .tp-look { border-color: var(--fg); }
.tp-row > .control { display: block; width: 100%; margin-top: 10px; } .option.tp-row { display: block; } .tp-mode button:disabled { opacity: .55; }
.tp-open { position: relative; } .tp-open:not(.office *) > summary { cursor: pointer; list-style: none; border: 1px solid var(--edge); border-radius: 10px; background: var(--surface); padding: 7px 12px; font-size: 13px; font-weight: 600; } .tp-open > summary::-webkit-details-marker { display: none; }
.tp-open > div { position: absolute; right: 0; top: calc(100% + 6px); z-index: 7; width: min(520px, calc(100vw - 32px)); box-sizing: border-box; max-height: 70vh; overflow: auto; background: var(--surface); border: 1px solid var(--edge); border-radius: 12px; padding: 14px; box-shadow: 0 8px 26px #0004; }
@media (pointer: coarse), (max-width: 640px) { .tp-open:not(.office *) > summary { padding-block: 12px; } .tp-open { width: 100%; } .tp-open > div { left: 0; right: 0; width: auto; } }
/* In a menu they unfold in place, and the menu scrolls. */
.office .tp-open { margin: 0; } .office .tp-open > div { position: static; width: auto; max-height: none; border: 0; box-shadow: none; padding: 12px 3px 3px; } .office .tp { grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); }`;
  let styled = false; const style = () => { if (!styled) { styled = true; document.head.append(make('style', '', STYLE)); } };
  let turn = 0; const drawn = new Set();
  // One listener for every place that shows the choice; a place that is gone is forgotten.
  T.on(() => { for (const d of [...drawn]) if (d.box.isConnected) d.paint(); else drawn.delete(d); });

  /// The samples. `lone` is a board on its own, which starts in green and not in the desktop's colours.
  function colours(lone = false) {
    style(); const box = make('fieldset', 'tp'), name = 'smia-colours-' + ++turn; box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', 'Colours'); let sign = '';
    function paint() {
      const list = T.choices(), now = T.chosen(lone), next = list.map((c) => c.id).join();
      if (next !== sign) { // the desktop's colours came or went
        const held = document.activeElement?.name === name; sign = next;
        box.replaceChildren(...list.map((c) => {
          const l = make('label'), i = make('input'), look = make('span', 'tp-look'), card = make('span', 'tp-card'), words = make('b', '', 'Aa'), chip = make('i', '', 'Accent'), quiet = make('u', '', 'Quiet words'), title = make('span', 'tp-name'), said = make('em');
          i.type = 'radio'; i.name = name; i.value = c.id; i.addEventListener('change', () => { if (i.checked) T.choose({ colours: c.id }, lone); });
          look.setAttribute('aria-hidden', 'true'); card.append(words, chip, quiet); look.append(card); title.append(make('span', '', c.name), said); l.append(i, look, title, make('span', 'tp-about', c.about)); return l;
        })); if (held) [...box.querySelectorAll('input')].find((i) => i.value === now)?.focus();
      }
      [...box.querySelectorAll('label')].forEach((l, n) => {
        const { id } = list[n], c = T.worn(id).colours, [look, card, words, chip, quiet] = ['.tp-look', '.tp-card', 'b', 'i', 'u'].map((q) => l.querySelector(q)), set = (e, k, v) => { e.style[k] = v; };
        l.querySelector('input').checked = id === now; l.querySelector('em').textContent = id === now ? 'Chosen' : '';
        set(look, 'background', c.bg); set(card, 'background', c.card); set(card, 'borderColor', c.line); set(words, 'color', c.fg); set(quiet, 'color', c.muted); set(chip, 'background', c.act); set(chip, 'color', c['on-act']);
      });
    }
    paint(); drawn.add({ box, paint }); return box;
  }
  /// Automatic, Light, Dark. The desktop's own colours are one or the other by themselves.
  function mode(say) {
    style(); const box = make('div', 'seg tp-mode'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Light or dark');
    const buttons = T.MODES.map(([m, n]) => { const b = make('button', '', n); b.type = 'button'; b.addEventListener('click', () => T.choose({ mode: m })); box.append(b); return [m, b]; });
    function paint() { const desk = T.chosen() === T.DESK; for (const [m, b] of buttons) { b.disabled = desk; b.setAttribute('aria-pressed', String(m === (desk ? 'system' : T.mode()))); } say(desk ? 'Your desktop theme decides this.' : 'Automatic follows this computer.'); }
    paint(); drawn.add({ box, paint }); return box;
  }
  /// Both, as two options of the settings window.
  T.options = (option) => {
    let words = '', line = null; const say = (t) => { words = t; if (line) line.textContent = t; }, seg = mode(say);
    const a = option('Colours', 'Changes everything at once, in every open window.', colours()), b = option('Light or dark', words, seg); a.classList.add('tp-row'); line = b.querySelector('p'); return [a, b];
  };

  // ---- A board on its own: beside its System, Light and Dark. In Smia the window decides.
  function board() {
    let inside; try { inside = window.parent !== window && window.parent.smia; } catch { inside = false; }
    const modes = document.querySelector('.theme'); if (inside || !modes || document.querySelector('.tp-open')) return;
    const d = make('details', 'tp-open'), s = make('summary', '', 'Colours'), box = make('div'); d.append(s, box); modes.after(d);
    d.addEventListener('toggle', () => { if (d.open) { T.readDesktop(); if (!box.firstChild) box.append(colours(true)); box.querySelector('input:checked')?.focus(); } });
    d.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !d.closest('.office')) { e.stopPropagation(); d.open = false; s.focus(); } }); document.addEventListener('pointerdown', (e) => { if (d.open && !d.contains(e.target) && !d.closest('.office')) d.open = false; });
    const desk = () => { const on = T.chosen(true) === T.DESK; for (const b of modes.querySelectorAll('button')) { b.disabled = on; b.title = on ? 'Your desktop theme decides this' : ''; } }; desk(); T.on(desk);
    const read = () => { if (T.chosen(true) === T.DESK) T.readDesktop(); }; read(); addEventListener('focus', read);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', board, { once: true }); else board();
})();

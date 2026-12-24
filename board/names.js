// A friendly name for every agent, in place of codes such as "t017" or "codex-3". One answer for the board and the window.
// The name comes from the board's own record alone, so it is the same in every window and after a restart: each agent has
// a name it would like, and whoever was seen first in the project gets it. No two agents of a project ever share one.
// Only what a person reads changes. The id in the data, the claims and the tools stays as it is.
(function () {
  const NAMES = ('Iris Juniper Pip Kit Rowan Ada Birch Cleo Aster Ola Freya Moss Flint Erik Lina Finn Vera Sage Siri Ash Nora Eli Siv Olive Brook Skye Fern Arne Liv Robin '
    + 'Alma Alva Amber Anton Arlo Astrid Aurora Axel Basil Bea Bella Bjorn Blake Briar Bruno Cedar Celia Clara Clay Clover Coral Dahlia Dale Daisy Dora Edda Edvin Eira Elin Ella Elmer Elm Elsa Emil Emma Ester Eva Filip Flora Frida '
    + 'Gale Gaia Greta Gus Hanna Hazel Heather Hedda Henrik Holly Hugo Ida Ines Inga Isak Ivar Ivy Jade Jasper Jens Jonas June Karin Kaja Kim Kira Lark Lars Laurel Leif Lena Leo Lily Linus Lotte Lou Lucas Luna Lykke '
    + 'Mabel Maja Maple Marin Mathea Maya Mika Mila Milo Mina Mira Nell Nils Noah Noel Nova Oda Odin Olaf Oliver Oscar Otis Otto Pearl Penny Perry Petra Piper Poppy Quinn Ravn Reed Remy Ronja Rosa Ruby Rune Runa '
    + 'Selma Signe Silas Skylar Sol Solveig Sonja Stella Sten Stig Storm Sunniva Svea Sverre Sylvie Tara Terra Thea Theo Tilde Tiril Toby Tora Tove Trym Tuva Ulla Ulrik Una Vega Vidar Viggo Vilja Vilma Viola Wilma Willow Wren Ylva Yrsa Zara Zoe').split(' ');
  const OWNER = /^(owner|you)$/, list = (v) => (Array.isArray(v) ? v : v ? [v] : []);
  const stamp = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v) ? v : Date.parse(v) ? new Date(v).toISOString() : '~');
  function wish(id) { const own = NAMES.findIndex((n) => n.toLowerCase() === id.toLowerCase()); if (own >= 0) return own; let n = 7; for (const c of id) n = (n * 31 + c.codePointAt(0)) % 999983; return n % NAMES.length; }
  /// tasks: the rows as they are stored. Gives a function from an agent's id to its name.
  globalThis.smiaNames = function (tasks) {
    const first = new Map(), see = (id, at) => { if (id == null || id === '') return; const k = String(id), t = stamp(at), had = first.get(k); if (had === undefined || t < had) first.set(k, t); };
    for (const task of tasks || []) for (const r of [task, ...(task?.systems && typeof task.systems === 'object' ? Object.values(task.systems) : [])]) {
      if (!r || typeof r !== 'object') continue;
      see(r.claim?.by, r.claim?.at); see(r.doneBy, r.doneAt); see(r.stopped?.by); see(r.review?.maker, r.review?.at); see(r.review?.by, r.review?.at);
      for (const a of list(r.attempts)) see(a?.by, a?.from); // kept when old log lines go, so a long log changes no name
      for (const l of list(r.log)) see(l?.by, l?.at);
      for (const d of [r.decision, ...list(r.pastDecisions)]) see(d?.from, d?.askedAt);
    }
    const names = new Map(), taken = new Set(), n = NAMES.length;
    for (const [id] of [...first].filter(([k]) => !OWNER.test(k)).sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[0] < b[0] ? -1 : 1))) {
      // Its own wish, else the next free name; when all are given out, "Iris 2" and on. An id that is a name already keeps to it.
      const at = wish(id), own = NAMES[at].toLowerCase() === id.toLowerCase(); let k = 0, name;
      do { const round = own ? k : Math.floor(k / n); name = NAMES[own ? at : (at + k) % n] + (round ? ' ' + (round + 1) : ''); k++; } while (taken.has(name));
      taken.add(name); names.set(id, name);
    }
    return (id) => (OWNER.test(id) ? 'You' : names.get(String(id)) || String(id));
  };
  globalThis.smiaNames.list = NAMES;
})();

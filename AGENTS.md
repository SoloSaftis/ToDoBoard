# ToDoBoard — instructions for any AI agent (Codex, ChatGPT, Claude)

ToDoBoard is the owner's local to-do board for every project on this PC, and it is **agentic**: AI
sessions do the work on it themselves, from start to finish; the owner sets scope and order on the
page and answers only what is put in front of them. Read `docs/guide.md` for the full picture.

## Use the board, never a copy of it

- Work through the **todoboard MCP server** (`node <ToDoBoard>/mcp/server.mjs`), or the
  command line `node <ToDoBoard>/bin/todo.mjs <key> ...` when your tool has no MCP.
  Codex: register the server once (`docs/guide.md`, "Use with Codex / ChatGPT").
- Show the owner the real page at the address `todo_projects` (or `todo.mjs projects`) reports, for
  example `http://127.0.0.1:47615/<key>`. Never draw your own version of the board, never edit
  `server/page.html` to change how it looks, and never write a list file by hand: the page, the
  tools and the lock keep every agent and the owner in step.
- If the page does not load, start the server: `node <ToDoBoard>/server/server.mjs`.

## Work loop (every session)

`todo_inbox` (act on the owner's items first, then `todo_ack`) → `todo_next` with `claim: true` →
do the work, `todo_update` with a log line at each milestone → run the row's verify →
`todo_finish` with evidence (commands, exit codes, result lines) → back to `todo_inbox`.
Several ready rows: be the coordinator with `todo_coordinate` — one sub-agent per START NOW brief,
FOR YOU in front of the owner, an independent review of every changed row before it is committed.

Rules: the board refuses half-filled work. Read them with `todo.mjs <key> rules` (MCP sends them
at the start). A new task needs title, note, two or more acceptance checks, verify, files,
outOfScope, priority, kind, effort, and systems when the project has them; finishing needs a work
log and evidence. Look the details up or ask; never invent them to get past a check. `--force` and
`"rules": "off"` are the owner's, never yours.

Flow charts: for a plan with several steps, draw it with `todo_chart` (action `set`): one box
per step, naming the rows behind it, `after` for the arrows. Boxes fill green by themselves as
rows finish; set the chart again when the plan changes, and `progress` (0 to 1) only on a box
without rows.

Systems: when a project lists systems (sub-boards such as Linux and Windows), you work the
sub-board of your computer's system automatically (`TODO_SYSTEM`, else the operating system).
Pass `system` (MCP) or `--system` (CLI) to work another one. A row for several systems keeps a
state per system: finish it for yours with evidence from yours; the other systems stay open.

Never work a row another session holds. Ask with `todo_ask` (options and the one you recommend) and
carry on with other ready work. Before you stop with a row unfinished, release it with a handoff
note. The board is the owner's wish for scope and order, never approval for anything irreversible or
public (merging, pushing, publishing, sending, buying): ask the owner in chat.

- Do not stop while tasks are ready, unless the owner paused the board or asked for only this. After
  three failed tries, ask the owner instead of trying again.
- `todo_guide` explains agents, tools and outcomes; `todo_tools` finds a checked tool. Never install
  an MCP server, plugin or skill yourself: the owner says yes first.

## Working on ToDoBoard itself

- Node only, no dependencies. `node --test tests/` must pass before any commit.
- After changing `addon/`, `agents/` or `skills/`: `node install.mjs`, then `claude plugin validate`
  and `claude plugin test` on `~/.claude/skills/todo-button`.
- The page must work offline: no external scripts, fonts or requests.
- Project data never lives here; `projects.json` only points at each project's own list file.
- A session may write only the list of the project it is open in.

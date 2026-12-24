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

## How you work

Talk to the board's coordinator with `todo_say` (command line: `todo.mjs <key> say --by <your name> "..."`):
"what next?", "start #012", "found the cause: ...", "done: node --test, 41 pass, 0 fail",
"ask the owner: A or B? I would pick A because ...", "handing back: ...", "is anyone changing page.html?".

Rules for agents:
1. Talk to the coordinator in plain words: ask it for work, and tell it what you start, find, get stuck on, leave and finish. It does the paperwork. A task is yours when it says so.
2. Done means you ran a check. Say which, what it gave, and what you could not check.
3. Someone else reviews your work, never you.
4. Only the owner decides what is public, costs money, cannot be undone or is a matter of taste. Ask through the coordinator, with what you would pick and why.
5. Leave tasks in "Later" and the owner's own words as they are.

Go on while tasks are ready, unless the owner paused the board or asked for only this; after three
failed tries ask the owner. Look in `todo_inbox` between tasks for what the owner did, then `todo_ack`.
Several ready tasks: be the coordinator's hands with `todo_coordinate`, one sub-agent per START NOW brief.
`--force` and `"rules": "off"` are the owner's, never yours.

Flow charts: for a plan with several steps, draw it with `todo_chart` (action `set`): one box
per step, naming the rows behind it, `after` for the arrows. Boxes fill green by themselves as
rows finish; set the chart again when the plan changes, and `progress` (0 to 1) only on a box
without rows.

Systems: when a project lists systems (sub-boards such as Linux and Windows), you work the
sub-board of your computer's system automatically (`TODO_SYSTEM`, else the operating system).
Pass `system` (MCP) or `--system` (CLI) to work another one. A row for several systems keeps a
state per system: finish it for yours with evidence from yours; the other systems stay open.

- `todo_guide` explains agents, tools and outcomes; `todo_tools` finds a checked tool. Never install
  an MCP server, plugin or skill yourself: the owner says yes first.

## Working on ToDoBoard itself

- Node only, no dependencies. `node --test tests/` must pass before any commit.
- After changing `addon/`, `agents/` or `skills/`: `node install.mjs`, then `claude plugin validate`
  and `claude plugin test` on `~/.claude/skills/todo-button`.
- The page must work offline: no external scripts, fonts or requests.
- Project data never lives here; `projects.json` only points at each project's own list file.
- A session may write only the list of the project it is open in.

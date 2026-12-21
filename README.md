# ToDoBoard

A local task board and workbench for you and your AI agents, in the browser and as a desktop app.

[![Smia, the window around the board: projects on the left, the board in the middle, a chat with an agent](docs/smia-dark.png)](docs/smia-dark.png)

## Start

You need [Node.js](https://nodejs.org) 20 or newer. Git and an agent program ([Claude Code](https://claude.com/claude-code) or [Codex](https://developers.openai.com/codex/cli)) are used when they are there.

```sh
git clone https://github.com/SoloSaftis/ToDoBoard.git
cd ToDoBoard
node server/server.mjs
```

Open `http://127.0.0.1:47615/app` and press **+ New**. Give the project a name, choose a new folder or one you have, and say what you want to make. The board opens with a first task, and a chat is ready to plan it with you. The [desktop app](smia/README.md) shows the same thing in its own window.

**New in 2.0:** Smia (the window around the board, with chat, engines, plugins and every setting), an easy setup for new projects, sub-boards per operating system, flow charts, non-stop work and pause, an own small AI as coordinator, checked tools for agents, and context you can edit.

## The board

See who’s working on each task, answer questions and review completed work in **History**. Each project keeps its own JSON file on your computer.

| Light | Dark |
| --- | --- |
| [![Light board: the Aurora 2.0 release plan, the agents, and tasks grouped under Iris and Juniper](docs/light.png)](docs/light.png) | [![Dark board: the same release plan with three active agents and their tasks](docs/dark.png)](docs/dark.png) |

*The board with a made-up sample project. Select a screenshot to view it full size.*

**Everything** shows open work. Active agents appear first, with each task’s original section beside its title. Unclaimed tasks stay in their sections. When a claim ends, the task returns to its section automatically. Open any task to leave a note for the agent.

Agents use MCP or the command line to claim tasks, log progress and attach evidence. The browser updates within two seconds. Switch between System, Light and Dark in the header. Your browser remembers the choice.

Expand **Agents** to search by name, status, task title, ID or number. Try `active wifi` to combine terms. Press **Esc** in that field to reset the roster without changing your task filters.

**Systems** split one board into sub-boards, one per operating system or other target. Select **Add systems** above the filters and enter names such as `Linux, Windows`. **Overview** then shows the progress on each system, the flow charts, your questions and the tasks all systems share; search there finds every task. **Agents** lists each agent under the system it works on. Each system's tab is that system's sub-board: tasks for it, with its own status, claim and evidence, plus tasks for all systems. Tick the systems when you add a task or open one; a task with none ticked is for all systems and has one shared state. A task is done in Overview when every system it names is done or not needed. **Not needed**, **Reopen** and the other buttons on a sub-board change only that system.

**Flow charts** show a plan as boxes joined by arrows. Agents draw them with `todo_chart` (MCP) or `chart set` (CLI). Each box names the tasks behind it and fills green as they are done. A box with work in progress pulses, and the fill grows when a task finishes. Outlines are white on Dark and black on Light. A chart made for one system fills from that system's state and shows on its tab and in Overview.

**Plan release** connects a working version to its deadline. Enter a version name and local date and time, then name up to eight steps in order. Link existing tasks by number or ID. The last step follows the release date automatically. Use **Edit plan** to change dates or links.

The chart highlights the first unfinished step, shows work happening in parallel, and counts down to the target. Select a step to see its tasks, including links into History. A missing or dropped task needs review before the step counts as complete. Completing a plan does not publish a release.

Open tasks use the earlier of the step date and their own deadline for scheduling. Removing a plan preserves the original tasks and dates. Choose **All tasks** to see the whole project.

**Task flow** shows the share of tasks at each stage. Select a stage to open its tasks. The top bar counts individual steps. Both exclude dropped work.

Set **Deadline**, **Priority**, **Pace** and **Agent effort** when adding a task or expanding an existing one. Dates use the board computer’s local calendar. Fast work takes precedence over normal and relaxed work within the same deadline group and priority. Pace changes queue order. It does not change CPU speed or start extra processes.

**Auto** routes small wording edits to Low, broader changes and sensitive tasks such as firmware or security to High, and other tasks to Medium. Override the level on any open task. A worker can request its queue with `todo_next` using `{"effort":"high","claim":true}` or the CLI option `--effort high`. The coordinator includes the level in each brief. Your agent runner controls model selection and execution.

Press **/** to search and **Esc** to clear the search or close a draft. [Read the interaction review](docs/interaction.md).

## Quick start

Needs Node.js 20 or newer and nothing else (no dependencies). On Windows, macOS or Linux:

```
git clone https://github.com/SoloSaftis/ToDoBoard.git
cd ToDoBoard
node --test tests/*.test.mjs                       # optional: everything should pass
node install.mjs                         # the Claude app button, the agent team and the skills
node bin/todo.mjs register myapp --label "MyApp To-Do" --match "myapp" --file "/abs/path/to/MyApp/.todo/todo.json"
claude mcp add --scope user todoboard -- node "$PWD/mcp/server.mjs"
node server/server.mjs                   # the page: http://127.0.0.1:47615/myapp
```

`projects.json` (your registry) is created by the first `register` and stays out of git;
`projects.example.json` shows its shape. Each project's list lives in that project's own folder.

## Codex at login · Linux

ToDoBoard includes a Codex worker. Enable it once for each project where pressing **Start** should use your Codex account. It needs Linux with systemd user services, Node.js 20+, Git, and a current Codex CLI with local file-based sign-in and permission profiles. Use a trusted Git checkout and a dedicated private `.todo` folder under your home directory. Exclude that folder from Git. Only enable this on a computer where you trust the local users and applications. The board is a loopback service without authentication.

From the ToDoBoard folder, for an existing project registered as `myapp`, run

```sh
codex login status
node install.mjs --codex myapp
```

To keep up to two workers automatically taking eligible tasks, run
`node install.mjs --codex-auto myapp` instead. This uses Codex account usage
without a click for each task. Start prioritizes a task. Pause in Agents to
stop new assignments. Run the same installer with `--codex` to restore
Start-only mode. Switch modes only while idle.

For a new project you can include the worker during registration

```sh
node bin/todo.mjs register myapp --label "MyApp To-Do" --match "myapp" --file "$HOME/Dev/MyApp/.todo/todo.json" --codex
```

When the list lives outside the checkout, pass the Git root after the key to the installer or use `--repo PATH` during registration. Keep the page server running separately. The login worker starts immediately and again at user login, even with no chat or browser open. Open **Agents** to check its connection. Rerun the installer after moving or updating ToDoBoard, when no tasks are running.

- In Start-only mode, adding a row leaves it idle. **Start** queues an eligible task once. Pause, task dependencies, overlapping files and the agent limit still apply. Other coordinators in automatic mode may claim ordinary work independently. Avoid running two coordinators for one project.
- Each job starts a separate, ephemeral Codex session and consumes your account usage. The task and relevant committed code may be sent to the model. The worker uses the latest local Git commit, excluding uncommitted changes, private notes outside the task, and untracked files. Codex shell access uses a workspace-only permission profile with network disabled.
- The service records the assignment, local log location and result on the row. Verified checks can finish automatically. Changes land in a separate source snapshot with a binary-capable Git patch. Edited tasks wait for review. Check `~/.local/state/todoboard/myapp/<run>/changes.patch` against the commit in `base.txt`. Nothing is applied, committed, installed or published automatically. Local logs and patches can contain project data and remain until you remove them.
- **Stop** cancels a current job. A timeout or invalid result leaves the task waiting for review. A stopped job needs a fresh Start. The Codex limit is 25 minutes per run.

Check the service or remove its login entry with

```sh
systemctl --user status todoboard-codex-myapp.service
node install.mjs --remove-codex myapp
```

## Agents on the board

Expand **Agents** under the project header to see each recorded agent name, its current
tasks, claim deadlines and latest activity. Select a task to clear the current filters
and open the row. The panel follows the board’s live updates and rechecks deadlines
every 30 seconds, even when no one edits a task.

A green **Active** dot means the agent holds a current claim on an open task.
Orange **Idle** means the agent has no current assignment. Red **Stopped** means
the last recorded event was a claim timeout or an owner stop, with no active claim.
Names come from claims, work logs, task creation, questions
and completions on this project. Sessions using the same name share one card. The board
cannot see processes outside its records or confirm that an agent is still running.

## What is where

| Path | What |
|---|---|
| `projects.json` | Your registry (created by `register`, kept out of git; see `projects.example.json`): which projects have a list, the folder-name pattern that picks it, and where each project keeps its own file. The port is here too. |
| `server/server.mjs` | The local page server (loopback only). |
| `server/store.mjs` | Reading and writing a list file (atomic replace, under a lock file). |
| `server/attempts.mjs` | How each try at a task ended, and what the next one should do differently. |
| `server/tools.mjs`, `toolbox.mjs`, `toolservice.mjs` | Finding tools, deciding on them, and running them in a container. |
| `server/aiservice.mjs`, `plugins.mjs` | What Smia's Coordinator AI and Plugins pages read and change. |
| `server/settings.mjs`, `engines.mjs`, `chat.mjs`, `projects.mjs` | The owner's settings, the programs found here, the chat with agents, and starting a project. |
| `server/memory.mjs` | The notes and instruction files of Claude Code and Codex, for the AI memory page. |
| `smia/` | The window around the board: the web page, and the desktop app in Rust. |
| `server/context.mjs` | The owner's context files. |
| `server/awake.mjs` | Keeps the computer awake during non-stop work. |
| `server/lists.mjs` | What the tool and the MCP server both do with a list: next, claim, release, log, finish, ask. |
| `server/page.html` | The list page. |
| `bin/todo.mjs` | The command-line tool. |
| `addon/` | The Claude app add-on that draws the button; `install.mjs` copies it to `~/.claude/skills/todo-button`. |
| `agents/`, `skills/` | The agent team and the workflow skills; `install.mjs` copies them to `~/.claude/agents` and `~/.claude/skills` for every project. |
| `mcp/server.mjs` | The same lists as eighteen `todo_*` tools for Claude sessions (MCP server). |
| `tests/` | `node --test tests/` |

A project's own details live in that project: its list file (rows, order, priority, notes,
decisions) and nothing else. ToDoBoard itself holds no project data.

## Use

```
node server/server.mjs                      start the page server (the add-on does this for you)
node bin/todo.mjs projects                  every registered list and its address
node bin/todo.mjs <key> search "wifi antenna" [--section Now] [--all]
node bin/todo.mjs <key> list [--all]        open rows, in order (--all: done and dropped too)
node bin/todo.mjs <key> inbox [--json]      what you added, answered, noted or moved on the page
node bin/todo.mjs <key> ack <row> [--only new,answer,note,action,moved]   mark that row's inbox items handled
node bin/todo.mjs <key> done <row>... [--version 1.4.0] [--note "..."]    finish rows in one write at a release (--force: your own correction, for rows that are not filled in)
node bin/todo.mjs <key> coordinate [--max 4]   the coordinator's report and one brief per ready row
node bin/todo.mjs <key> next --by <s> [--claim] [--effort low|medium|high]          the best ready row, in full
node bin/todo.mjs <key> get <row>                        one row as a card (--json: raw)
node bin/todo.mjs <key> claim <row> --by <s> [--note "..."] [--minutes 30]
node bin/todo.mjs <key> release <row> --by <s> --note "where it stands"
node bin/todo.mjs <key> log <row> --by <s> "what was done or found"
node bin/todo.mjs <key> finish <row> --by <s> --evidence "what was run and what it showed" [--pr-url <url>]
node bin/todo.mjs <key> ask <row> --by <s> --question "..." [--options "A|B"] [--recommended A] [--why "..."] [--blocking]
node bin/todo.mjs <key> add <row-id> '{"title":"...","section":"Now","acceptance":["..."],"verify":"..."}'
node bin/todo.mjs <key> update <row-id> '{"note":"..."}'
node bin/todo.mjs <key> systems Linux,Windows   set the project's systems (sub-boards); no list shows them, --clear removes them
node bin/todo.mjs <key> rules                     the rules agents must follow
node bin/todo.mjs <key> chart [<id>]              flow charts with each step's progress
node bin/todo.mjs <key> chart set '<json>' | chart remove <id>   add, replace or remove a flow chart
node install.mjs                            install or update the button add-on
```

`<row>` is a number (`012`) or an id; `<s>` is the session's name. A JSON argument that
starts with `@` is read from that file.

With systems, `--system Windows` on `list`, `next`, `get`, `claim`, `release`, `log`, `finish`,
`ask`, `done` and `update` works on that sub-board; `list --system all` shows the overview. Without it, this computer's system is used; a row that is only for another system has to be named with it. A computer that is none of the project's systems uses a row's only system, else
this computer's system: `TODO_SYSTEM` when set, otherwise the operating system (Linux, Windows,
macOS) when the project lists it. A session on a Windows PC therefore works the Windows sub-board
by itself. MCP tools take the same `system` argument. Give a row its systems with
`"systems": ["Linux", "Windows"]` in `add` or `update`.

Open `http://127.0.0.1:47615/` for all local lists, or `/<key>` for one.

## Work non-stop, and Pause

Two buttons at the top of the board decide how agents work. They are yours: the agents' own tools cannot press them.

- **Work non-stop**: background workers take every ready task, one after the other, until all are done or the rest waits for you. You can lock the screen: the computer is kept awake while work is going on (tested on Linux only). It stays on for new tasks until you turn it off. It needs the Codex worker from *Codex at login*.
- **Pause agents**: nobody starts a new task. Agents finish the task they are on. Without a pause, a session that took work from the board goes on to the next ready task by itself.

In non-stop work each result is checked by a second, fresh Codex. What passes is committed to the local branch `nonstop` in `~/.local/state/todoboard/PROJECT/work.git`. Your own checkout is never changed and nothing is pushed. To look at it: `git fetch ~/.local/state/todoboard/PROJECT/work.git nonstop`, then `git log FETCH_HEAD`.

**Tries.** The board tells work done right from work that was wrong, not proven, or gave no answer at all, and shows minutes per right answer. After three failed tries on a task, agents stop and ask you.

## Tools for agents (MCP servers)

An agent that would be faster with a ready-made tool, such as a browser or a document reader, asks the board with `todo_tools`. Fixed rules decide, not a model:

- **Used at once**: built and reviewed by Docker, fixed to one exact version, no password needed, and never both your files and the internet. It runs in a locked Podman or Docker container.
- **You decide on the page**: everything else. Background workers also need your yes for any tool that reaches the internet.
- **Never**: withdrawn, reported as harmful, or without public source code.

Without Podman or Docker, no tool is run. Skills and plugins are never installed by themselves; agents ask you.

These rules guide agents that work through the board. They are not a wall against a program that already runs with your rights on this computer: that one could change the list file itself.

## Context: what agents know

Plain Markdown files, one subject each, in two places:

| Where | For |
|---|---|
| `~/.config/smia/context/` | you: how you like things, in every project |
| `.todo/context/` in the project | this project: decisions, rules, words that need explaining |

Every agent that starts a task gets them before the task. A file moved to the `off` folder is kept but not used. `todo.mjs <key> context` prints exactly what agents get, at most 12,000 characters. The text goes to the AI service the agent uses, so keep passwords and private details out, and decide whether `.todo/context` belongs in the project's Git.

## Smia, the window around the board

The server shows a workbench at `/app` (its files are in `smia/`; `"app"` in `projects.json` can name another web folder): icons on the left for the chat, ToDoBoard, Agents, Context, Plugins, Coordinator AI and Settings, your projects beside them, and what waits for you on the right. The Smia desktop app shows the same page in its own window.

- **Chat** talks to Claude Code, Codex (the programs you are signed in to) or the local AI about the chosen project. "Look and plan" can read the project and use the board; "Work" can also change the project's files, held by that program's own safety checks. Chats are kept on this computer in `~/.local/share/todoboard/chats`.
- **Settings** has every option by subject: theme and size, engines, chat, coordinator AI, your context, what Claude and Codex remember by themselves, agents (tries, minutes, second check, model), MCP servers of Claude Code and Codex, plugins and safety. They are kept in `~/.config/smia/settings.json`.
- **Engines** finds the programs agents can use here (agents, model runners, containers, game engines, build tools) and tells agents in one line. It never installs anything.

## Local AI coordinator (optional)

The easy way is the **Coordinator AI** page in Smia: pick or download a model, try it on seven questions with known answers, and switch it on per project. The server then starts and stops it. Settings are in `~/.config/smia/ai.json`. By hand:

A small language model on your own computer can look after the board. It only suggests:

- it fills in what a short task lacks, and you press **Use this** to save it;
- it compares the evidence of tasks finished from then on with each check and marks weak proof with **check the proof**;
- it suggests an order for the ready tasks and an agent for each.

It never changes a task, starts work or runs anything. Plain code checks each answer: only files that
exist in the project, every ready task exactly once. Nothing leaves the computer. The model loads when
there is something to look at and stops after two idle minutes, which frees the graphics memory.
Without it the board works as before.

You need `llama-server` from [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) and a model
file (`.gguf`) of about 2 GB:

```sh
TODO_AI_SERVER=/path/to/llama-server TODO_AI_MODEL=/path/to/model.gguf node bin/local-coordinator.mjs PROJECT
```

`TODO_AI_DEVICE=Vulkan0` chooses the graphics card; `--once` looks at the board once and stops.

## MCP server

Registered once for every Claude session on this PC:

```
claude mcp add --scope user todoboard -- node <ToDoBoard>/mcp/server.mjs
```

A session then has the `todo_*` tools in place of shell commands. The server works on one
list: the one whose pattern matches the folder the session is in (or `TODO_PROJECT` when
set). A call that names another project is refused; a session whose folder matches no list
(or more than one) may read but not write; and there is no delete tool, so a session cannot
damage another project's list by mistake. It loads when a session starts.

| Tool | What |
|---|---|
| `todo_inbox` | Start here: what the owner did on the page and nobody has handled, the board in one line, the best ready row. |
| `todo_next` | The best ready row as a full card (checks, verify, files, steps, notes, last log lines); `claim: true` claims it in the same step. |
| `todo_search` | Find open tasks by number, ID, agent name, title, notes, steps, log or evidence. Every word in `query` must match, ignoring case. Use `section` to narrow results or `all: true` to include history. Search leaves claims and inbox items untouched. |
| `todo_list` | Open rows in the owner's order, one line each, board line on top; `all: true` adds finished rows. |
| `todo_get` | One row as a card, or raw JSON with `format: "json"`; also `meta/summary`. |
| `todo_claim` | Claim a row or renew the claim; `release: true` with a `note` gives it back. |
| `todo_finish` | Mark a row done, with evidence. |
| `todo_ask` | Ask the owner, with options and a recommendation. |
| `todo_add` | Add a row; it gets the next number and the last place in "Next" unless given. |
| `todo_ack` | Mark a row's inbox items handled (only what you were shown). |
| `todo_done` | Finish several rows at a release, with the version or evidence. |
| `todo_update` | Change fields, with an optional `log` line; `notesRead: true` marks the owner's notes read; renews your claim. Only the fields listed in `server/fields.mjs`, each in its proper form. |
| `todo_coordinate` | For the top chat: FOR YOU, SINCE LAST LOOK, CLEANED and START NOW (one brief per ready row). |
| `todo_projects` | The lists registered for a folder, with their page addresses. |

**Who is calling.** Every Claude session starts its own copy of the server, so the copy is
the session. It is `session-<pid>` until a call passes `by` (a short name such as
`t042-login-fix`); that name is then kept for the rest of the session. `TODO_SESSION` set
in the server's environment gives the name from the start. Claims, log lines, `doneBy`,
`createdBy` and `decision.from` carry this name. The name is only a label: each claim also
carries a random id the server makes for its process when it starts, and that id is what owns it. So a session that renames
itself keeps its claims (they keep the name they were made under), another process using the same name cannot touch them (nor can a
session act on a claim made with the command-line tool under its name), and when a
session closes the server gives back exactly the rows it still held. The command-line
tool has no session, so `next`, `claim`, `release`, `log`, `finish` and `ask` need `--by`;
a lone `--` ends the flags (`log 012 --by me -- "--json was removed"`).

**What a session may write.** `todo_add` and `todo_update` take only the fields in
`server/fields.mjs` (an allowlist), each checked for its form. Numbers, ids, claims, notes,
the log and evidence are kept by ToDoBoard. Done goes through `todo_finish` and dropping a
row is the owner's call. The owner's input can only be marked handled or seen
(`decision.handled`, `ownerAction.seen`, `triaged: true`, `moveSeen: true`, `notesRead`),
and a mark covers only what the session was shown (by `todo_inbox`, `todo_get` or
`todo_next`): an answer the owner changed, a note added or a button pressed since stays in the
inbox. What the owner set stays: a priority the owner chose, the place of rows the owner moved
or reordered, and the
words and choices on a row the owner added. A done or dropped row stays closed: reopening and
bringing back are the owner's buttons. Every text a session sends has a size limit and a list
file never grows past 20 MB. A tool call with an argument the tool does not take, or of the
wrong type, is refused; a request without an id (a notification) runs nothing; and "owner"
and "you" are not session names.

## How sessions work a list

1. `todo_inbox`. Handle the owner's items first (new rows, answers, notes, moves, drops).
2. `todo_next` with `claim: true`. The row is now yours; nobody else can claim it.
3. Do the work. At each milestone, `todo_update` with a `log` line: what you did or found.
4. Run the row's `verify`.
5. `todo_finish` with evidence: what you ran or checked and what it showed (refused while a
   `blockedBy` row is open). It says which
   rows this unblocks.
6. Back to `todo_inbox`.

- **Asking.** `todo_ask` puts a question under "Questions for you" on the page. Give
  `options`, the one you `recommended` and `why`, then go on with other ready rows; the
  answer arrives in the inbox. Use `blocking: true` only when nothing on the row can go on
  without the answer: the row then waits and its claim is given back; once the owner answers,
  it is ready again for any session. One open question per row at a time, and a new one only
  after the owner's last answer is handled; past questions stay on the row (`pastDecisions`).
- **Stopping.** Before you stop with a row unfinished, `todo_claim` with `release: true` and
  a handoff note (where it stands, what is next). A running row goes back to `todo` and the
  note goes into its log for the next session.
- **Leases.** A claim runs 30 minutes (5 to 240 with `minutes`). Claiming again, and every
  `todo_update` or `log` by the holder, renews it. While it runs, `todo_next` skips the row
  for other sessions and their claim, update, ask, finish and release are refused. A session
  that closes gives its rows back at once; one that hangs loses them when the lease runs
  out. When the owner stops a session on a row ("Stop the agent on this task") or its lease
  lapses, that session's next `todo_update` on the row says so.
- **Ready** means: not done, dropped or waiting, not the owner's job, triaged, no open
  question, every `blockedBy` row done, and not claimed by another session. Your own
  claimed rows come first, followed by “Do next”, overdue and due-today work, priority, pace, earliest deadline and board order.

### Automatic assignments

Open **Agents** to pause or resume new assignments and set the project limit (1–8,
default 4). **Last synced** shows when the browser last reached the board, even if
nothing changed. Active claims show who has work.

Available workers automatically take ready tasks. **Start** puts a ready task
ahead of ordinary work or requeues a stopped task. **Queued** means it is still
waiting for an eligible worker. Resolve questions and dependencies first.
Assignments respect existing claims and overlapping file paths. Work without a
known file list runs alone. Pause lets existing work finish.

Choose how workers connect.

- **MCP** — After checking the inbox, call `todo_wait` with a stable `agent`
  name. The returned task is already claimed. Use the same name to log progress,
  ask questions and finish with evidence. Call again after finishing or when
  the wait expires (default 20 seconds, maximum 45). Restart older MCP sessions
  to discover the tool.
- **Local process** — Run `node bin/coordinator.mjs PROJECT 2 node /path/to/trusted-worker.mjs`
  from this checkout with your own trusted worker. The coordinator checks every
  second and starts up to two workers in this example. Each receives a JSON line
  on stdin containing `project`, `agent`, `task`, `card` and `instructions`.
  Send logs to stderr. Return only JSON on stdout, for example
  `{"status":"done","evidence":"Checked both fixture outputs against their expected hashes."}`
  or `{"status":"waiting","note":"Which export format should I use?"}`.
  The coordinator manages claims. Invalid results and the 29-minute timeout
  put the task on hold for review. Use Ctrl+C to stop the pool.

Opening the page does not launch a model. Workers receive private board content
and run with your permissions. Use a restricted environment, treat task text
as untrusted data and never interpolate it into shell commands. Stop cannot
undo work a process has already performed.

### Running many sub-agents from one chat (the coordinator)

The top chat calls `todo_coordinate` (or `todo.mjs <key> coordinate`) and gets one report:

- **FOR YOU**: what only the owner can move: open questions with Claude's recommendation, rows
  the owner does, rows waiting on the owner. The top chat puts these in front of the owner.
- **SINCE LAST LOOK**: what sessions did since the last call: started, finished (with evidence),
  asked, released (with the handoff note).
- **CLEANED**: finished and dropped rows moved to section "Done", lapsed claims freed.
- **START NOW**: one brief per ready row nobody holds. The top chat starts one background
  sub-agent per brief, named by the task number (`t012`). Rows that share `files` with a row
  in progress wait for a later round, and rows without `files` go one at a time.

A sub-agent works only its row: claim, read, work with log lines, verify, finish with evidence
(or ask, or release with a handoff), then replies to the top chat in at most three lines. Sub-agents
started inside the top chat share its MCP server, so each passes `agent: "t012"` on every call:
that gives it claims and marks of its own. When the top chat closes, its sub-agents' rows are
given back too. Each time a sub-agent reports, the top chat calls `todo_coordinate` again.

### Writing a good row

- An id that is a short name (`login-redirect`), never something that looks like a row number.
- One deliverable that one session can finish.
- `acceptance`: the checks that prove it is done. `todo_next` asks for them when missing.
- `verify`: the exact command or check to run.
- `files`: the paths it touches, so parallel sessions stay apart.
- `blockedBy`: the row numbers that must be done first (a row cannot wait for itself, even
  through other rows).
- `outOfScope`: what not to do here.

### Rules for agents

The board refuses work from agents that is not filled in. The rules are in `server/rules.mjs`.
Agents get them from the MCP server, `todo.mjs <key> rules` prints them, and the page shows them
under **Rules for agents**.

- **A new task** needs a title, a note (what, why, what is known; 80+ characters), at least two
  acceptance checks, `verify`, `files`, `outOfScope`, `priority`, `kind` and `effort`, and
  `systems` when the project has them. Placeholders such as "TBD" do not count. A refusal lists
  everything that is missing.
- **An update** cannot empty one of those fields.
- **Finishing** needs a filled-in task, a work log and evidence of at least 60 characters. A task
  you added yourself may be short: the agent fills in acceptance, verify and files.
- **Handing back** needs a note on where it stands, and **a question** needs options, a
  recommendation and the reason.

What you do on the page is not limited. On the command line, `--force` is your own correction and
skips the checks. `"rules": "off"` at the top of `projects.json` switches them off for every board.
The checks measure that a field is filled in, not that it is true, so review still matters. The
automatic worker (`bin/coordinator.mjs`) cannot edit tasks, so only its evidence is checked, as before.

## Benchmark

`bench/` measures which way of working gets small coding tasks done fastest and best. There are
8 exactly specified functions (`bench/tasks.mjs`), each with a few visible cases and stricter
hidden ones; the reference solutions in `bench/reference/` pass every case (`tests/bench.test.mjs`).

```
node bench/bench.mjs setup <run-dir> --variant bare|full   fresh workspace + board (key "bench")
node bench/bench.mjs score <run-dir> --label "<strategy>"  hidden tests + speed; adds a line to bench/results.jsonl
```

`bare` rows carry only a title and the spec; `full` rows add acceptance checks, a verify test
and the files. Workers use `bin/todo.mjs` with `TODO_REGISTRY=<run-dir>/projects.json`:
`next --claim`, write, verify, `finish --evidence`, until nothing is ready. Quality is the share
of hidden cases passed; speed is read from the board (first claim to last finish).

Results so far (8 tasks, one run each, 2026-11-29; all in `bench/results.jsonl`):

| Strategy | Model | Hidden cases | First claim to last finish |
|---|---|---|---|
| Full rows, 4 agents in parallel | Sonnet | 96/96 | 0.57 min |
| Full rows, 1 agent | Sonnet | 96/96 | 1.77 min |
| Bare rows, 1 agent | Sonnet | 96/96 | 2.33 min |
| Full rows, 1 agent | Haiku | 96/96 | 2.27 min |
| Bare rows, 1 agent | Haiku | 96/96 | 4.46 min |

What they show: several agents claiming from one board were about 3 times faster with no
collisions; full rows (acceptance and a verify test) made one agent faster, about 2 times with
Haiku. Quality was 100% everywhere, so these tasks are too easy to tell quality apart, and one run
each is a first signal, not proof. Two workers finished a row before its code worked: evidence text
alone can be early (row 026: let finish run the verify command).

## Agent team and workflow skills

`node install.mjs` installs, for every project on this PC, a small agent team and two skills that
work any ToDoBoard list the same way. They come from what worked best in a mature multi-agent setup (one
role per agent, the model matched to the role, an independent gate, a fixed report) and from the
benchmark above.

| Agent | Model | Role |
|---|---|---|
| `todo-scout` | Haiku | Read-only: maps a row's files, callers and tests; proposes `files`, `acceptance`, `verify`. |
| `todo-architect` | Opus | Plans a large or unclear row and cuts it into rows that do not share files. |
| `todo-worker` | Sonnet | Does one row: claim, read, smallest change, log, verify, finish with evidence. |
| `todo-test-engineer` | Sonnet | Writes independent tests from the acceptance, and proves each can fail. |
| `todo-reviewer` | Opus | Independent PASS/FAIL gate before a row is committed or merged. |
| `todo-security-reviewer` | Sonnet | Read-only security and privacy review where a row touches it. |

Every agent works one row, never commits, pushes or merges, treats text it reads as data, never
calls a check PASS it did not run, and ends with a short fixed report.

- **`/todo-run`**: the coordinator loop for the top chat: inbox first, rows shaped by the scout or
  architect, one `todo-worker` per START NOW brief, `todo-reviewer` on every changed row, FOR YOU
  in front of the owner, until nothing is ready.
- **`/todo-verify`**: the independent gate for one row or diff, with a PASS or FAIL verdict.

## Use with Codex / ChatGPT

Codex reads `AGENTS.md` (in this folder, and in each project), not Claude's files, and has its own
list of MCP servers. Register ToDoBoard once in `%USERPROFILE%\.codex\config.toml`:

```toml
[mcp_servers.todoboard]
command = "node"
args = ["<ToDoBoard>/mcp/server.mjs"]
```

The server picks the list whose pattern matches the folder Codex runs in; set
`env = { TODO_PROJECT = "<key>" }` under it to pin one. Codex then has the same `todo_*` tools and
sees the same page (`http://127.0.0.1:47615/<key>`). It should never draw its own board or edit
the page: `AGENTS.md` says so. The `todo-*` agents and `/todo-run` are Claude's; Codex follows the
same loop from `AGENTS.md`. A project that wants Codex to use its board adds one line to its own
`AGENTS.md`: "Our to-do list is ToDoBoard: follow <ToDoBoard>/AGENTS.md."

## Add a project

Paste this into a Claude session that is open in the project:

```text
Give this project its own local to-do list in ToDoBoard (<ToDoBoard>; read its README.md first).

1. Choose where this project keeps its list file: a private place inside this project (for example <project>-internal\todo-list\todo.json if the project has a private companion repository, otherwise <project>\.todo\todo.json, and add it to .gitignore if the repository is or will be public). Tell me the path before writing.
2. Register it: node <ToDoBoard>\bin\todo.mjs register <key> --label "<Project> To-Do" --match "<pattern that matches this project's folder name>" --file "<absolute path>"
3. If this project already has a to-do list somewhere (a claude.ai artifact, a TASKS.md), move its rows into the new file with todo.mjs add, keeping titles, statuses, notes and order; every row gets a number. Do not delete the old list; say where it is.
4. From now on work the list with the todoboard MCP tools (or todo.mjs): todo_inbox at the start of every session and between tasks, todo_next with claim to start a row, a log line at each milestone, todo_finish with evidence. Never write to another project's list.
5. Show me the result: node <ToDoBoard>\bin\todo.mjs <key> list
```

The button needs no change: it asks the registry which list belongs to the session's folder.

ToDoBoard can keep its own list in `.todo/todo.json` (git-ignored).

## Row format

`no` (fixed number, shown as `012`; `label` such as `003b` overrides how it is shown), `section`,
`sectionOrder`, `order`, `title`, `status` (`todo`, `in_progress`, `waiting`, `done`, `dropped`),
`note`, `priority` (`urgent`, `soon`, `normal`, `later`), `kind` (`task`, `bug`, `question`),
`owner` (`claude`, or `owner` when the owner does it), `subtasks[]` (`title`, `status`, `note`,
`at`), `decision` (`question`, `options[]`, `recommended`, `why`, `from` = the asking session,
`askedAt`, `answer`, `answeredAt`, `handled`), `comments[]` (`text`, `at`, `by`, `read`),
`ownerAction` (`what`: `dropped`, `brought-back`, `reopened`, `done-by-owner`, `released`; `at`;
`seen`), `doNext`, `ledger`, `pr`, `prUrl`, `wave`, `createdAt`, `updatedAt`, `doneAt`.

`systems` (`{ "Linux": {...}, "Windows": {...} }`) names the systems a row is for. Each keeps its
own `status`, `claim`, `startedAt`, `doneAt`, `doneBy`, `evidence`, `prUrl`, `pr`, `stopped`,
`statusBefore` and `startRequested`; the row's own `status` is then worked out from them (done
when every system is done or dropped) and it has no claim of its own. A row without `systems` is
for every system. The page writes one system's state with `$system` in an update.

For sessions: `claim` (`by`, `at`, `until`; null when free), `acceptance[]` (checks that prove
it is done), `verify` (exact command or check), `files[]`, `blockedBy[]` (row numbers),
`outOfScope`, `log[]` (`at`, `by`, `text`; the last 40 are kept), `evidence` (set by finish),
`doneBy`, `createdBy`, `startedAt` (first claim).

Rows the owner adds on the page have `source: "owner"` and
`triaged: false` and land in section "Inbox". `meta/summary` holds `updatedAt`, `now` and
`run { active, task, since }`, `systems` (the project's systems, in tab order) and `charts`.

`charts` holds the flow charts by id: `{ "id", "title", "system"?, "steps": [{ "id", "label",
"rows"?: [row ids], "after"?: [step ids], "progress"?: 0–1 }] }`. A step fills from the share of
its rows that are done (dropped rows left out), or from `progress` when it names no rows. `after`
draws the arrows; loops are refused. Up to 12 charts of 30 steps.

## On the page

- **Systems:** under the title, Overview and one tab per system, each with its share done and a progress bar; **Edit systems** to change the list.
- **Flow charts** under Task flow, filled live as work gets done.
- **Search** across titles, numbers, notes, questions and answers.
- **Updated** shows open tasks changed by agents since your last visit in this browser.
- **Questions for you** right under the header: every open `decision`, the recommended answer
  first with the agent’s reason, and a box to answer in your own words.
- **Now** shows the number of active agents and tasks. Expand **Agents** to see assignments and recent activity.
- **Filters** include Everything, For you, Inbox, Ready for agents, In progress, Blocked, Updated and History. Finished and dropped tasks appear only in History. Reopen a task to return it to the board.
- **Per row:** Move up/down, Move to another section, arrow keys on the drag dots, priority, Do this
  next, I've done it, Not needed / Bring it back, Reopen for finished rows, and Stop the agent on
  this task for a claimed or stalled row. These set `ownerAction`, which `inbox` reports
  (`DROPPED`, `BACK`, `REOPENED`, `OWNER DID`, `FREED`) until a session sets `ownerAction.seen`.
- **An open row** shows Done when, Not part of this, How it was checked (evidence) and the work
  log. "Checks and files for the agent" folds away the verify command and files.
- **Marks:** the original section on a claimed row, "stalled" when its lease ran out, "blocked by
  …", "no news for N days" on a running row, and a link to its pull request when it has `prUrl`.

## Safety

The server listens on `127.0.0.1` only, answers only requests addressed to its own address,
and accepts a change only from its own page (origin check plus a marker header), so another
website open in a browser cannot read or change a list. Nothing is sent anywhere. Buttons
on the page can reorder, prioritise, answer and add; approvals for anything irreversible in
a project (publishing, merging, sending email, buying) are still given to the session in
chat, never through a list.

Every write (page, tool or MCP server) reads, changes and replaces the whole file under a
lock file, `<list>.lock`, so two writers never lose each other's change (Windows' brief
"file in use" refusals are retried). The lock file names the process that holds it. It is
broken only when it is older than 4 seconds and that process is gone (a crash), or older than
a minute (a hung process). Breakers take turns (`<list>.lock.break`, which names its process and is
cleared only when that process is gone) and look again before breaking; a writer that lost its lock that way saves nothing and says so,
and a writer only ever removes its own lock. A writer that cannot get the lock within 15
seconds is refused with "The list is busy". Waiting blocks that process, the page server
included.

The page's buttons work from a copy up to two seconds old, so their writes say what they
expect, and only what a session cannot change: that the row is still open (Bring back and
Reopen: still dropped or done), and for Stop, which session holds it (`$expect`, for example
`{ "$open": true, "claim.session": "…" }`). The server refuses them (409, "Claude changed this
task a moment ago") when that no longer holds; notes
are appended on the server (`$append`) instead of rewriting the list of notes. Keys such as
`__proto__` are refused. A number the page gives a new row that is already taken is replaced.

`status: "done"` goes only through `todo_finish` (or `finish`), which needs evidence and
refuses while steps are open or a question waits for the owner; the command-line `update`
allows it only with `--force`, for the owner's own corrections.

## Limits

- The server runs while a Claude session is open (the add-on starts it). With no session
  open, start it yourself with `node server/server.mjs`.
- One person, one PC: there is no sharing between PCs.
- The command-line tool is the owner's own tool: its `add` and `update` are not limited by the
  allowlist (`update` still needs `--force` for done). Sessions should use the MCP tools.
- Opening a list beside the chat goes through the session, so a short line appears in the
  chat for each click.

## License

MIT, see `LICENSE`.

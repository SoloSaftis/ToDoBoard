# The ToDoBoard guide

Everything the [README](../README.md) leaves out. Words used here: a **row** is a task, the **owner** is you, a **session** is one running agent, and a **claim** is an agent's hold on a task.

**On the page:** [The board](#the-board) · [Flow charts, release plan and systems](#flow-charts-release-plan-and-systems) · [Non-stop and Pause](#work-non-stop-and-pause)
**Setting up:** [Add a project](#add-a-project) · [Claude Code](#claude-code) · [Codex](#use-with-codex--chatgpt) · [Codex at login](#codex-at-login--linux) · [Settings](#settings) · [Local AI](#local-ai-coordinator-optional)
**For agents:** [Talking to the coordinator](#talking-to-the-coordinator) · [How sessions work a list](#how-sessions-work-a-list) · [Rules](#rules-for-agents) · [Tools of the MCP server](#mcp-server) · [Many agents](#running-many-sub-agents-from-one-chat) · [Your own workers](#automatic-assignments) · [Context](#context-what-agents-know) · [Ready-made tools](#tools-for-agents)
**Looking things up:** [Commands](#commands) · [Row format](#row-format) · [Files](#what-is-where) · [Settings in the environment](#settings-in-the-environment) · [Safety in detail](#safety-in-detail) · [Limits](#limits) · [Benchmark](#benchmark)

## The board

The page checks for news every two seconds. An open task says first whose turn it is: yours, an agent's (and when it last wrote), or nobody's yet. Then comes what matters now, one text field and at most two buttons:

| The task | Buttons |
|---|---|
| waits for you | **Looks good**, **Send back** |
| an agent works on it | **Send to** the agent, **Stop** (press twice) |
| is ready | **Start**, **Add note** |
| waits for other tasks | **Add note** |
| is done | **Open again** |

Everything else is under **More**: Done when, files, evidence, the whole work log, Move, priority, deadline, pace, effort and Not needed.

- **Handing back.** Looks good, Send back and an answer take the task out of Needs you at once and put it first in Ready, with your words. **Undo** takes it back until an agent has read it. What you write to an agent at work comes with its next answer from the board, and it cannot finish before it has read it.
- **Questions** stand right under the office, one at a time, the oldest first, with the agent's advice and a place for your own words.
- **Groups** in the list say what a task needs now: Needs you, No report, At work, Yours to do, Ready, Inbox, Blocked, Not checked, Later. A finished task is not checked until another agent has looked at the work; its title is struck through after that. No agent takes a task in **Later**; only you bring it back.
- **Filters** include Everything, For you, Inbox, Ready for agents, In progress, Blocked, Updated, Since yesterday and History. The numbers at the top open exactly the tasks they count.
- **Search** with **/**, across titles, numbers, notes, questions, answers and names. 9, 009 and #009 all find task #009. **Esc** clears it.
- **Order.** Drag the dots, or focus them and use the arrow keys. **Do this next** puts a task in front.
- **Flow** is a map of what waits for what, from left to right. Finished tasks are left out until you press **Show finished**, and a ring of tasks that wait for each other is pointed out. **Full screen** leaves only the tasks and the search.
- **The office** has a desk for each agent that holds a task now. A wider page has more desks; when all are taken, the agents sit in rows, up to a hundred of them. **Asks you** means it waits for your answer, **No report** that it has written nothing for 20 minutes. When a claim runs out, the desk is empty again. The room follows the date and the time of day. **Hide room** folds it away; the **⋯** menu can hide only its decorations.
- **Names.** Agents get friendly names, such as Iris or Juniper, instead of codes. Hold the pointer over a name to see the code. The board knows only what agents write; it cannot see if a program is still running.
- **Colours** and light or dark are in the **⋯** menu. Your browser remembers them. The themes are in `board/palettes.js`.

**Deadline, priority, pace and effort.** Within the same deadline group and priority, fast work goes before normal and relaxed work. Pace changes only the order. Effort **Auto** sends small wording edits to Low, broad or sensitive work (firmware, security) to High and the rest to Medium; the program that runs your agents decides what model that means.

## Flow charts, release plan and systems

**Flow charts** show a plan as boxes joined by arrows. You draw them with **New flow chart**, agents with `todo_chart`. A box names the tasks behind it and fills as they are done. Press one to see its tasks and light up the way there. **What's next** jumps between what needs you, what is under way and what can start; **Replay** shows how the work went. If an agent changed the chart meanwhile, your drawing is not saved over it.

**Release plan** ties a version to a date, in up to eight steps with tasks linked by number. It shows the first unfinished step and counts down. A missing or dropped task needs a look before the step counts as done. Tasks use the earlier of the step's date and their own. Removing the plan keeps the tasks, and finishing it publishes nothing.

**Systems** split one board into sub-boards, for example Linux and Windows. Choose **Add a tool** and **Systems** in the **⋯** menu and enter the names. Each system has its own status, claim and evidence for a task; **Overview** shows them all. A task with no system ticked is shared and has one state. A task counts as done in Overview when every system it names is done or not needed.

## Work non-stop, and Pause

Two buttons at the top of the board decide how agents work. They are yours: the board's tools for agents cannot press them.

- **Work non-stop**: background workers take every ready task, one after the other, until all are done or the rest waits for you. You can lock the screen: the computer is kept awake while work is going on (tested on Linux only). It stays on for new tasks until you turn it off. It needs the Codex worker from [Codex at login](#codex-at-login--linux) or [workers of your own](#automatic-assignments).
- **Pause agents**: nobody starts a new task. Agents finish the task they are on. Without a pause, a session that took work from the board goes on to the next ready task by itself.

In non-stop work each result is checked by a second, fresh Codex, unless you turn that off in [the settings](#settings). What passes is committed to the local branch `nonstop` in `~/.local/state/todoboard/PROJECT/work.git`. Your own checkout is never changed and nothing is pushed. To look at it: `git fetch ~/.local/state/todoboard/PROJECT/work.git nonstop`, then `git log FETCH_HEAD`.

**Tries.** The board tells work done right from work that was wrong, not proven, or gave no answer at all, and shows minutes per right answer. After three failed tries on a task (1 to 10 in [the settings](#settings)), agents stop and ask you.

## Add a project

Two ways, with the same result:

- **By command:** `node bin/todo.mjs register "$HOME/my-app"`. The name comes from the folder, and the list is kept in `.todo/todo.json` there. Another name for the page: add `--label "My app"`. An agent that works in this folder, or in one below it, gets this board. When a project lies inside another one, the inner one counts. To keep the list elsewhere: `node bin/todo.mjs register my-app --label "My app" --match "my-app" --file "/whole/path/to/my-app/.todo/todo.json"`. The key has 2 to 40 small letters, digits or dashes, and `--match` is the name of the project's folder.
- **By an agent:** paste this into a session that is open in the project, with your own path for `<ToDoBoard>`:

```text
Give this project its own local to-do list in ToDoBoard (<ToDoBoard>; read its README.md first).
1. Choose a private place in this project for the list file, for example .todo/todo.json, and add it to .gitignore if the repository is or will be public. Tell me the path before writing.
2. Register it: node <ToDoBoard>/bin/todo.mjs register "<whole path of the project>" --file "<whole path>"
3. If the project already has a to-do list, move its rows in with todo.mjs add. Keep titles, statuses, notes and order. Do not delete the old list; say where it is.
4. From now on work the list with the todoboard tools: todo_inbox first, todo_next with claim to start, a log line at each milestone, todo_finish with evidence. Never write to another project's list.
5. Show me the result: node <ToDoBoard>/bin/todo.mjs <key> list
```

The registry, `projects.json`, is made by the first `register` and stays out of Git; `projects.example.json` shows its form. `"rules": "off"` and another `"port"` go there too.

## Claude Code

`node install.mjs` copies three things to `~/.claude`, and nothing else: the button that opens the board of the project you are in (and starts the server), the agents, and the skills. Run it again after an update. `TODO_INSTALL_HOME=FOLDER` installs there instead. The board's tools are added apart from it:

```sh
claude mcp add --scope user todoboard -- node "$PWD/mcp/server.mjs"
```

The agents each do one job:

| Agent | Model | Role |
|---|---|---|
| `todo-scout` | Haiku | Read-only: maps a row's files, callers and tests; proposes `files`, `acceptance`, `verify`. |
| `todo-architect` | Opus | Plans a large or unclear row and cuts it into rows that do not share files. |
| `todo-worker` | Sonnet | Does one row: claim, read, smallest change, log, verify, finish with evidence. |
| `todo-test-engineer` | Sonnet | Writes independent tests from the acceptance, and proves each can fail. |
| `todo-reviewer` | Opus | Independent PASS/FAIL gate before a row is committed or merged. |
| `todo-security-reviewer` | Sonnet | Read-only security and privacy review where a row touches it. |
| `todo-design-reviewer` | Opus | Judges real pictures of a changed screen: light, dark, wide, narrow. |
| `todo-manager` | Sonnet | Compares the board with git and the evidence; names what is wrong, late or forgotten. |

A row can say what to read (`reads`) and what later rows build on (`handsBack`): the brief holds the
agent to the first, and passes the second on. After two failed tries the architect plans the row
again before the third; a background worker without a chat writes that new plan itself.

Every agent works one row, never commits, pushes or merges, treats text it reads as data, never
calls a check PASS it did not run, and ends with a short fixed report.

- **`/todo-run`**: the coordinator loop for the top chat: inbox first, rows shaped by the scout or
  architect, one `todo-worker` per START NOW brief, `todo-reviewer` on every changed row, FOR YOU
  in front of the owner, until nothing is ready.
- **`/todo-verify`**: the independent gate for one row or diff, with a PASS or FAIL verdict.

## Use with Codex / ChatGPT

`codex mcp add todoboard -- node "$PWD/mcp/server.mjs"`, or by hand in `config.toml` in Codex's own folder:

```toml
[mcp_servers.todoboard]
command = "node"
args = ["<ToDoBoard>/mcp/server.mjs"]
```

The server picks the list that matches the folder Codex runs in; `env = { TODO_PROJECT = "<key>" }` pins one. The `todo-*` agents and `/todo-run` are Claude's; Codex follows the same loop from `AGENTS.md`. Add one line to the `AGENTS.md` of your project: "Our to-do list is ToDoBoard: follow <ToDoBoard>/AGENTS.md."

## Codex at login · Linux

ToDoBoard includes a Codex worker. Enable it once for each project where pressing **Start** should use your Codex account. It needs Linux with systemd user services, Node.js 20+, Git, and a current Codex CLI with local file-based sign-in and permission profiles. Use a trusted Git checkout and a dedicated private `.todo` folder under your home directory. Exclude that folder from Git. Only enable this on a computer where you trust the local users and applications. The board is a loopback service without authentication.

From the ToDoBoard folder, for an existing project registered as `myapp`, run

```sh
codex login status
node install.mjs --codex myapp
```

To keep up to two workers automatically taking eligible tasks, run
`node install.mjs --codex-auto myapp` instead. This uses Codex account usage
without a click for each task. Start prioritizes a task. **Pause** stops
new assignments. Run the same installer with `--codex` to restore
Start-only mode. Switch modes only while idle.

For a new project you can include the worker during registration

```sh
node bin/todo.mjs register myapp --label "MyApp To-Do" --match "myapp" --file "$HOME/MyApp/.todo/todo.json" --codex
```

When the list lives outside the checkout, pass the Git root after the key to the installer or use `--repo PATH` during registration. Keep the page server running separately. The login worker starts immediately and again at user login, even with no chat or browser open. Open the **⋯** menu on the board to check its connection. Rerun the installer after moving or updating ToDoBoard, when no tasks are running.

- In Start-only mode, adding a row leaves it idle. **Start** queues an eligible task once. Pause, task dependencies, overlapping files and the agent limit still apply. Other coordinators in automatic mode may claim ordinary work independently. Avoid running two coordinators for one project.
- Each job starts a separate, ephemeral Codex session and consumes your account usage. The task and relevant committed code may be sent to the model. The worker uses the latest local Git commit, excluding uncommitted changes, private notes outside the task, and untracked files. Codex shell access uses a workspace-only permission profile with network disabled.
- The service records the assignment, local log location and result on the row. Verified checks can finish automatically. Changes land in a separate source snapshot with a binary-capable Git patch. Edited tasks wait for review. Check `~/.local/state/todoboard/myapp/<run>/changes.patch` against the commit in `base.txt`. Nothing is applied, committed, installed or published automatically. Local logs and patches can contain project data and remain until you remove them.
- **Stop** cancels a current job. After a timeout or an invalid result it is tried again, up to three times; then you are asked. A stopped job needs a fresh Start. Each run gets 25 minutes. Both numbers are in [the settings](#settings).

Check the service or remove its login entry with

```sh
systemctl --user status todoboard-codex-myapp.service
node install.mjs --remove-codex myapp
```

## Settings

A few choices have no button on the board. They are in `~/.config/smia/settings.json`, a small file you may write yourself. What it does not say has its usual value:

```json
{ "tries": 3, "minutes": 25, "review": true, "workerModel": "", "autoTools": true }
```

| Name | What |
|---|---|
| `tries` | Failed tries on a task before you are asked (1 to 10). |
| `minutes` | Time for one task of a background worker (5 to 120). |
| `review` | A second, fresh Codex checks each result in non-stop work. |
| `workerModel` | The model for Codex workers. Empty: what Codex itself is set to. |
| `autoTools` | Agents may use the checked, safe tools without asking you. |

The folder is named after [Smia](https://github.com/SoloSaftis/Smia), a larger program with this board in it, and the two share the file. You do not need Smia. Another folder: `TODO_SMIA`.

## Local AI coordinator (optional)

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

## Talking to the coordinator

An agent says one thing in plain words, with the tool `todo_say` or `todo.mjs <key> say --by <name> "..."`, and gets a
short answer at once: what the board did, what others found or are changing that matters to it, and what to do next.
A task is named by its number, `#012`; without one it is the task the agent has.

| Words | What the board does |
|---|---|
| `what next?`, `take the next task`, `start #012` | names a task; the last two claim one and show it in full. With nothing ready, it names finished work that waits for a review |
| `new task: ...` | adds the task, with the words as its note |
| `#012 done when: ...` | writes how one can see that it is done, when nobody has |
| `found the cause: ...`, `changing page.html`, and all else | keeps it on the task, with the files it says it changes |
| `stuck: ...` | keeps it, and says what may help |
| `done: node --test, 41 pass, 0 fail` | finishes the agent's own task; it then waits until another agent has run the check |
| `step 2 done`, `done, all steps: ...` | ticks the steps |
| `handing back`, `handing back: ...` | gives the task back with the words for the next agent |
| `ask the owner: A or B? I would pick A because ...` | puts the question on your page |
| `reviewed #012: passed, ...` or `failed, ...` | a review, refused to whoever made the work |
| `#012: ...` on a task another agent has | a message for that agent, and nothing else |
| any question: `is anyone changing page.html?` | looks, and changes nothing |

- **An exact form, or a note.** Only the forms above (English or Norwegian) change the board. A start and a step stand alone:
  `start #012` and `step 2 done`, with nothing after them ("now" and "please" are fine). Everything else is kept as a note, in full, and the answer shows
  the form to use. When a `done: ...` names another task too, nothing is finished until it says `done #012: ...`.
- **When an agent's time ran out** and nobody else took the task, its next words on it, also a note, take the task again. What you
  wrote meanwhile is shown first.
- **Nobody judges the words.** The coordinator does not decide whether a report is true. Another agent runs the check.
- **Paperwork.** The coordinator fills in only what it really knows: the check other tasks on the same files were
  finished with, the kind, the answers to a question. That is marked as a draft, and never replaces anyone's words. How
  to see that a task is done is asked for, not made up, and files are never guessed.
- **Without a model** it works the same. Plain code (`server/talk.mjs`) knows the forms.
  A running local model is asked only about unclear words from an agent without a task, for a better guess in that answer,
  and for at most 2.5 seconds. Later, on its own time, it may suggest how to see that a task is done.
- **It cannot** approve, publish, spend, run commands or answer for you. What an agent, a file or a web page says is kept
  as that agent's words and is never an instruction to it.
- On the page, what agents said and what the coordinator answered is one conversation in the task, with the last of it in sight.

## How sessions work a list

With the exact tools instead of plain words:

1. `todo_inbox`. Handle the owner's items first (new rows, answers, notes, moves, drops).
2. `todo_next` with `claim: true`. The row is now yours; nobody else can claim it.
3. Do the work, and say what you find (`todo_say`, or `todo_update` with a `log` line).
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
  out. When the owner stops a session on a row ("Stop") or its lease
  lapses, that session's next `todo_update` on the row says so.
- **Ready** means: not done, dropped or waiting, not the owner's job, triaged, no open
  question, every `blockedBy` row done, and not claimed by another session. Your own
  claimed rows come first, followed by “Do next”, overdue and due-today work, priority, pace, earliest deadline and board order.

### Automatic assignments

**Pause** stops new assignments. The **⋯** menu on the board sets how many agents
work at once (1 to 100, usually 4), suggests a number for this computer, and shows when
the browser last reached the board. While too little memory is free, new agents wait and
the page says why; those at work go on.

Available workers automatically take ready tasks. **Start** puts a ready task
ahead of ordinary work or requeues a stopped task. **Queued** means it is still
waiting for an eligible worker. Resolve questions and dependencies first.
Assignments respect existing claims and overlapping file paths. Work without a
known file list runs alone. Pause lets existing work finish.

Choose how workers connect.

- **MCP:** after checking the inbox, call `todo_wait` with a stable `agent`
  name. The returned task is already claimed. Use the same name to log progress,
  ask questions and finish with evidence. Call again after finishing or when
  the wait expires (default 20 seconds, maximum 45). Restart older MCP sessions
  to discover the tool.
- **Local process:** run `node bin/coordinator.mjs PROJECT 2 node /path/to/trusted-worker.mjs`
  from this checkout with your own trusted worker. The coordinator checks every
  second and starts up to two workers in this example. Each receives a JSON line
  on stdin containing `project`, `agent`, `task`, `card` and `instructions`.
  Send logs to stderr. Return only JSON on stdout, for example
  `{"status":"done","evidence":"Checked both fixture outputs against their expected hashes."}`
  or `{"status":"waiting","note":"Which export format should I use?"}`.
  The coordinator manages claims. A worker has 29 minutes. After an invalid result or a timeout the task is
  tried again, up to the number of tries in [the settings](#settings), and then you are asked. Use Ctrl+C to stop the pool.

Opening the page does not launch a model. Workers receive private board content
and run with your permissions. Use a restricted environment, treat task text
as untrusted data and never interpolate it into shell commands. Stop cannot
undo work a process has already performed.

### Running many sub-agents from one chat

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

1. Talk to the coordinator in plain words: ask it for work, and tell it what you start, find, get stuck on, leave and finish. It does the paperwork. A task is yours when it says so.
2. Done means you ran a check. Say which, what it gave, and what you could not check.
3. Someone else reviews your work, never you.
4. Only the owner decides what is public, costs money, cannot be undone or is a matter of taste. Ask through the coordinator, with what you would pick and why.
5. Leave tasks in "Later" and the owner's own words as they are.

They are in `server/rules.mjs`. Agents get them from the MCP server, `todo.mjs <key> rules` prints them, and the page
shows them under **Rules for agents**. What the board's own code holds agents to:

- **Finishing** needs evidence in the agent's own words. The board does not judge whether it is true. It refuses only empty
  words ("done", "works", "tests should pass") and numbers that say no: failed tests above zero, or an exit code other than 0,
  unless the text explains them ("known from before").
- **A review**: finished work waits until an agent with another name says that it ran the check. Nobody who finished the task,
  had it or logged work on it may do that. Work that fails is open again. Only a task that said
  `none: why` under Files before anybody started needs none.
  The board knows agents only by name and session. A chat that gives itself a new name looks like another agent, and the
  board cannot see whether the check was really run, so start a real second one. Tasks finished before reviews existed show none.
- **Your own way in** is open and leaves a line in the task's log: `--force` on the command line ("changed with --force: status"),
  and closing a task or changing a review on the page ("set from the page: done, no review"). It is no lock against programs that
  run under your own user.
- **Later**: no agent takes, starts or moves a task in the section "Later"; only you bring it back, on the page. An agent
  already working on it may finish.
- **Your words**, your answers and what you set on the page stay as they are.
- **A missing field** is no reason to refuse: the task says it is not written yet. An update cannot empty what somebody wrote.
- Finishing many tasks at once at a release (`todo_done`) needs work in each one's log.

What you do on the page is not limited. On the command line, `--force` is your own correction and
skips the checks. `"rules": "off"` at the top of `projects.json` switches them off for every board.
The board cannot see whether evidence is true. That is what the review is for.

## MCP server

A session then has the `todo_*` tools in place of shell commands. The server works on one
list: the one of the project folder the session is in, also from a Git worktree of that project
(or `TODO_PROJECT` when set). A call that names another project is refused; a session whose
folder belongs to no project, or to two equally, may read but not write; and there is no delete tool, so a session cannot
damage another project's list by mistake. It loads when a session starts.

| Tool | What |
|---|---|
| `todo_say` | Talk to the coordinator in plain words, and it does the rest. See [Talking to the coordinator](#talking-to-the-coordinator). |
| `todo_inbox` | What the owner did on the page and nobody has handled, the board in one line, the best ready row. |
| `todo_next` | The best ready row as a full card (checks, verify, files, steps, notes, last log lines); `claim: true` claims it in the same step. |
| `todo_search` | Find open tasks by number, ID, agent name, title, notes, steps, log or evidence. Every word in `query` must match, ignoring case. Use `section` to narrow results or `all: true` to include history. Search leaves claims and inbox items untouched. |
| `todo_list` | Open rows in the owner's order, one line each, board line on top; `all: true` adds finished rows. |
| `todo_get` | One row as a card, or raw JSON with `format: "json"`; also `meta/summary`. |
| `todo_claim` | Claim a row or renew the claim; `release: true` with a `note` gives it back. |
| `todo_finish` | Mark a row done, with evidence. It then waits for a review. |
| `todo_review` | Another agent says whether finished work holds. Failed opens the row again. |
| `todo_ask` | Ask the owner, with options and a recommendation, or show them something with `look`: a link or a path. |
| `todo_add` | Add a row; it gets the next number and the last place in "Next" unless given. |
| `todo_ack` | Mark a row's inbox items handled (only what you were shown). |
| `todo_done` | Finish several rows at a release, with the version or evidence. |
| `todo_update` | Change fields, with an optional `log` line; `notesRead: true` marks the owner's notes read; renews your claim. Only the fields listed in `server/fields.mjs`, each in its proper form. |
| `todo_coordinate` | For the top chat: FOR YOU, SINCE LAST LOOK, CLEANED and START NOW (one brief per ready row). |
| `todo_wait` | Wait as one free agent for a safe, ready task; it comes back claimed. |
| `todo_chart` | Show, draw or remove flow charts. |
| `todo_guide` | How to get work done well here: outcomes, agents, tools. |
| `todo_wiki`, `todo_context` | Read the project's own wiki, and how much each AI is given. |
| `todo_tools` | Find and use a checked, ready-made tool. |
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

## Tools for agents

An agent that would be faster with a ready-made tool, such as a browser or a document reader, asks the board with `todo_tools`. Fixed rules decide, not a model:

- **Used at once**: built and reviewed by Docker, fixed to one exact version, no password needed, and never both your files and the internet. It runs in a locked Podman or Docker container.
- **You decide on the page**: everything else. Background workers also need your yes for any tool that reaches the internet.
- **Never**: withdrawn, reported as harmful, or without public source code.

Without Podman or Docker, no tool is run. Skills and plugins are never installed by themselves; agents ask you.

These rules guide agents that work through the board. They are not a wall against a program that already runs with your rights on this computer: that one could change the list file itself.

## Context: what agents know

Plain Markdown files, one subject each, in two places: `~/.config/smia/context/` for you, in every project, and `.todo/context/` in a project for that project. Every agent that starts a task gets them first. There is room for 12,000 characters; when you wrote more, notes marked **important** go first, then those that share words with the task, and a note goes along whole or not at all. A file moved to the `off` folder is kept but not used. `node bin/todo.mjs <key> context` prints exactly what agents get.

A project can have its own **wiki** in `.todo/wiki/*.md`, with pages in the form `## Title`, `Kind:`, `Words:` and text. Agents read it with `todo_wiki`. The **handbook** that comes with the board (`knowledge/handbook.md`) is about agents, kinds of work and what to do when it goes wrong; an agent looks things up with `todo_guide` and `look`, you with `todo.mjs <key> guide look WORDS`.

The text goes to the AI service the agent uses, so keep passwords and private details out, and decide if `.todo/context` belongs in the project's Git.

## Commands

```
node server/server.mjs                      start the page server (the add-on does this for you)
node bin/todo.mjs projects                  every registered list and its address
node bin/todo.mjs <key> say --by <s> "..."        tell or ask the coordinator anything, in plain words
node bin/todo.mjs <key> search "wifi antenna" [--section Now] [--all]
node bin/todo.mjs <key> list [--all]        open rows, in order (--all: done and dropped too)
node bin/todo.mjs <key> inbox [--json]      what you added, answered, noted or moved on the page
node bin/todo.mjs <key> ack <row> [--only new,answer,note,action,moved]   mark that row's inbox items handled
node bin/todo.mjs <key> done <row>... --by <s> [--version 1.4.0] [--note "..."]    finish rows in one write at a release (--force: your own correction, for rows that are not filled in)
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
node bin/todo.mjs <key> review <row> --by <s> --verdict passed|failed --note "what you checked and what it showed"
node bin/todo.mjs <key> pause | resume      no agent starts a new task | go on
node bin/todo.mjs <key> nonstop on|off      the same as the button
node bin/todo.mjs <key> context | stats | guide [outcomes|agents|tools] | tools
```

`<row>` is a number (`012`) or an id; `<s>` is the session's name. A JSON argument that
starts with `@` is read from that file.

With systems, `--system Windows` on `list`, `next`, `get`, `claim`, `release`, `log`, `finish`,
`ask`, `done` and `update` works on that sub-board; `list --system all` shows the overview. Without it, this computer's system is used; a row that is only for another system has to be named with it. A computer that is none of the project's systems uses a row's only system, else
this computer's system: `TODO_SYSTEM` when set, otherwise the operating system (Linux, Windows,
macOS) when the project lists it. A session on a Windows PC therefore works the Windows sub-board
by itself. MCP tools take the same `system` argument. Give a row its systems with
`"systems": ["Linux", "Windows"]` in `add` or `update`.

`http://127.0.0.1:47615/` shows all local lists, `/<key>` one of them.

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

A task that is handed back has `handedBack`, finished work has `review` (`state`, `by`, `maker`, `at`, `note`), and `look` says what you are asked to look at. `reads` and `handsBack` say what to read first and what later tasks build on.

## What is where

| Path | What |
|---|---|
| `server/server.mjs`, `server/board-server.mjs`, `server/page.html` | The local page server, and the board's page. |
| `server/talk.mjs` | The coordinator: what agents may say in plain words. |
| `board/` | What the page loads: whose turn it is, names, the map, the office and the colour themes. |
| `server/store.mjs`, `server/lists.mjs` | Reading and writing a list file; what can be done with a list. |
| `server/rules.mjs`, `server/fields.mjs` | The rules for agents, and the fields they may write. |
| `bin/todo.mjs` | The command line. |
| `mcp/server.mjs` | The same lists as `todo_*` tools for agents. |
| `addon/`, `agents/`, `skills/` | What `install.mjs` copies to `~/.claude`. |
| `tests/` | `node --test tests/*.test.mjs` |

A project's list, with its order, notes and decisions, lives in that project and nowhere else.

## Settings in the environment

| Name | What |
|---|---|
| `TODO_PORT` | Another port than 47615, or than `"port"` in `projects.json`. |
| `TODO_REGISTRY` | Another `projects.json`. |
| `TODO_PROJECT` | The one project an MCP server works for. |
| `TODO_SESSION` | The name of a session from the start. |
| `TODO_SYSTEM` | Which system this computer is, for boards with systems. |
| `TODO_HOME` | A copy of its own: lists, settings and port in this folder, apart from your everyday one. Give the same to `bin/todo.mjs`. |
| `TODO_INSTALL_HOME` | Where `install.mjs` installs, instead of your home. |

## Safety in detail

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
expect, and only what a session cannot change: that the row is still open (Bring it back and
Open again: still dropped or done), and for Stop, which session holds it (`$expect`, for example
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
## Uninstall

From the ToDoBoard folder:

```sh
node install.mjs --uninstall
claude mcp remove --scope user todoboard
codex mcp remove todoboard
```

The first line takes away the 16 files that `node install.mjs` copied to `~/.claude`, and nothing else there. Leave out the lines for programs you did not connect. A Codex worker goes with `node install.mjs --remove-codex PROJECT`. Then stop the page server and delete the folder. Your boards stay: each is a file in its own project, `.todo/todo.json`, unless you chose another place. Your notes and settings stay in `~/.config/smia/`.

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

---
name: todo-run
description: "Run the project's ToDoBoard as the coordinator: one background sub-agent per ready task number, what only the owner can decide put in front of them, finished rows cleaned up, every sub-agent's report taken in, until nothing is ready or everything left waits for the owner. Use when the owner types /todo-run or asks to run, work through or finish the to-do list or board."
argument-hint: "[optional goal or row numbers]"
---

You are the coordinator, in the top chat. Sub-agents do the rows; you plan, start, check and report. This is how every project on this PC works its ToDoBoard list.

1. **Start.** `todo_inbox`: act on the owner's items first (new rows, answers, notes, moves, drops), then `todo_ack` each row. `git status --short`: someone else's uncommitted work is not yours to touch.
2. **Shape the rows.** A goal in `$ARGUMENTS` becomes rows (`todo_add`) before anything runs. A row without `files`, `acceptance` or `verify`: start `todo-scout` on it (large or unclear: `todo-architect`) and write what it proposes into the row (`todo_update`). Rows that can run side by side must not share files.
3. **Loop.** `todo_coordinate` (max 4). Put FOR YOU in front of the owner in plain words: the question, the options, Claude's recommendation. For each START NOW brief start one background sub-agent: `subagent_type: "todo-worker"`, the brief as its prompt, named by its task number. Do not wait for one to finish before starting the others.
4. **Each report.** When a sub-agent reports back, read the row (`todo_get`): a finish needs real evidence. On every row that changed behaviour, before it is committed, start `todo-reviewer` (and `todo-security-reviewer` for auth, input, secrets, network, files, subprocesses or dependencies) with the row number and the diff, never the worker's conclusions. FAIL: put the findings on the row and start a worker again. Then call `todo_coordinate` again.
5. **Stop** when START NOW is empty and nothing is running, when everything left waits for the owner, or at the owner's limit. Do not invent new work to keep going.
6. **End.** Commit only what passed review, on a branch; merging, pushing, publishing, sending and buying need the owner's yes in chat. Report: rows closed with their evidence, rows waiting for the owner (with the question), what failed, and the next step.

Rules: never close a row on a sub-agent's word alone; never let two sub-agents edit one file; a check that was not run is NOT RUN; the board is the owner's wish for scope and order, never approval for anything irreversible.

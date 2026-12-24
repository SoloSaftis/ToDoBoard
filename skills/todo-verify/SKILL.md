---
name: todo-verify
description: "Independent quality gate for one ToDoBoard row or the current diff before it is committed or merged: acceptance mapped to evidence, the real checks re-run by someone who did not make the change, security review where it matters, and a PASS or FAIL verdict. Use when the owner types /todo-verify or asks to check, verify or review a row before it ships."
argument-hint: "[row number or git range]"
---

Target: the row in `$ARGUMENTS`, else the row this session holds, else the uncommitted diff.

1. Read the row (`todo_get`): Done when, Verify, Files, evidence, log. Read the real diff for its files.
2. Start `todo-reviewer` (never the agent that made the change) with the row number, the acceptance and the diff, never the author's conclusions. Also start `todo-security-reviewer` when the change touches authentication, sessions, input parsing, secrets, network, file access, subprocesses or dependencies. And `todo-design-reviewer`, with pictures of the running page, when a screen changed. Run them side by side.
3. Report each command with its exit code and result line, each acceptance point with its evidence, what was NOT RUN, and the verdict: PASS, FAIL (numbered findings, each BLOCKING or LATER) or NEEDS-INPUT.
4. A finished row: write the verdict with `todo_review` (`agent`: the reviewer's name). FAIL opens it again with the findings. A row still in work: add the verdict as a log line (`todo_update`). This skill never finishes, commits or merges anything itself.

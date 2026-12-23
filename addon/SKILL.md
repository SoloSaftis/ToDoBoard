---
name: todo-button
description: "Open the to-do list of the project this session is in. Use when the owner types /todo-button or asks to open or show the to-do list."
---

The owner's to-do lists are served from this PC by ToDoBoard (`__TODOBOARD_HOME__`).

1. Find this project's list: `node "__TODOBOARD_HOME__/bin/todo.mjs" projects --json --cwd "<this session's folder>"`.
2. Open its `href` in the app's own Browser pane: `mcp__Claude_Browser__navigate`, then
   `mcp__ccd_view__show_pane` with pane `"preview"`. Never use the `Artifact` tool's `open`
   action and never the system browser.
3. If a local page (`http://127.0.0.1:...`) does not load, start the server in the background,
   `node "__TODOBOARD_HOME__/server/server.mjs"`, and navigate again.

Change nothing on the list unless asked. Never write to a list of another project than the
one this session is in. To give a project its own local list, see
`__TODOBOARD_HOME__/docs/guide.md`, section "Add a project".

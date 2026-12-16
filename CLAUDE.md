# ToDoBoard

Local to-do lists for the owner's projects: read `README.md` first.

- Node only, no dependencies. `node --test tests/` must pass before any commit.
- After changing `addon/`, `agents/` or `skills/`, run `node install.mjs`, then
  `claude plugin validate` and `claude plugin test` on `~/.claude/skills/todo-button`.
- The page must work offline: no external scripts, fonts or requests.
- The button must open lists in the app's own Browser pane
  (`mcp__Claude_Browser__navigate`, then `mcp__ccd_view__show_pane` pane `preview`). Never the
  `Artifact` tool's `open` action and never a link: both open the owner's system browser.
- Project data never lives here. `projects.json` only points at each project's own file.
- A session may write only the list of the project it is open in.

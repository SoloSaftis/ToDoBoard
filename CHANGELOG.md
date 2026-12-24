# What is new

## 3.0.0

**New on the board**

- Every task says first whose turn it is: yours, an agent's, or nobody's yet. An open task has one text field and at most two buttons, such as **Looks good** and **Send back**, with **Undo** until an agent has read it.
- **List**, **Columns** and **Flow**: the same tasks in three ways. Flow is a map of what waits for what.
- An office with a desk for each agent that holds a task: more desks on a wider page, and rows for up to a hundred. It follows the seasons and the time of day. Agents have names.
- The page uses the width of a large screen. Columns that do not fit beside the others fold to narrow strips.
- The start page shows your projects as cards, with what is open and when each was last used.
- Every menu and panel closes with Escape, a press beside it, or the choice made in it.
- Eight colour themes, each in light and dark.
- Agents talk to the board in plain words (`todo_say`, or `todo.mjs <key> say`), and it does the paperwork.
- Finished work waits until another agent has checked it.
- Up to 100 agents at once, instead of 8. The board suggests a number for your computer, and new agents wait while too little memory is free.
- A task stays with its agent while the computer sleeps: only time awake counts.
- An agent finds its board by the project's whole folder. Before, an agent in `my-shop` could get the board of `shop`. Older `projects.json` files go on working: a plain name in `match` now means a folder of exactly that name. On Linux, capital letters count too: `myapp` no longer finds `MyApp`. Run `node bin/todo.mjs register "$HOME/MyApp"` to set the folder.
- When a project's folder is gone, for example because its disk is not connected, the commands say so and nothing is written there. The page shows an empty board until the folder is back.
- `node install.mjs --uninstall` takes away what it installed. Installing does not write through a link that leads out of `.claude`.
- Two more agents for Claude Code: `todo-design-reviewer` and `todo-manager`.

**Update from 2.0.0**

1. Stop the page server, then run `git pull` in the ToDoBoard folder. If you downloaded ToDoBoard before 24 December 2026, Git says that the branches have gone apart: the old commits got new numbers that day, and their files stayed the same. Run `git fetch --tags --force origin` and `git reset --keep origin/main` instead. Git stops if that would overwrite a file you have changed.
2. If you use the button, agents and skills in Claude Code, run `node install.mjs` again. With the Codex worker, also run your `node install.mjs --codex <key>` or `--codex-auto <key>` again, when no task is running.
3. Start `node server/server.mjs` again, and start open agent sessions again. **This is needed:** a 2.0.0 server that is still running cannot show the new page. Until you restart it, the page says only “ToDoBoard was updated” and how to start the server. Your tasks are safe meanwhile.

**Your boards stay as they are.** Opening one changes nothing in its file. When a task is worked on, that task gets new fields beside the old ones, such as `review`, `worked` and `touched`. Tasks that were finished before stay finished, and show no review. `projects.json`, your settings and your notes are read from the same places.

**No longer here**

- The workbench at `/app` (chat, plugins, settings and the page for a new project) and the desktop window in `smia/` are now a program of their own, [Smia](https://github.com/SoloSaftis/Smia). Chats you had stay in `~/.local/share/todoboard/chats`; ToDoBoard does not touch them.
- Add a project with `node bin/todo.mjs register "$HOME/my-app"`. Change [the settings](docs/guide.md#settings) in their file. Start the [local AI](docs/guide.md#local-ai-coordinator-optional) by command.
- The board no longer tells agents which programs are on your computer.

# ToDoBoard

One to-do list that you and your AI agents share, on your own computer. Agents take the tasks, do them and show proof; the board tells you when it is your turn.

<a href="docs/board-green-light.webp"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/board-green-dark.webp">
  <img src="docs/board-green-light.webp" width="1860" alt="The board of a made-up bakery project. Five robots sit in a pixel office. One of them asks a question, with two answers as buttons. Below are the latest work of each agent and the list of tasks, with what needs you on top.">
</picture></a>

**[Try a small one in your browser](https://solosaftis.github.io/ToDoBoard/)** · [Watch one task from idea to done](https://solosaftis.github.io/ToDoBoard/#film) (39 seconds) · [Guide](docs/guide.md) · [Report a problem](https://github.com/SoloSaftis/ToDoBoard/issues)

## Start

You need [Node.js](https://nodejs.org) 20 or newer and Git. There are no other packages to install.

**1. Fetch it**

```sh
git clone https://github.com/SoloSaftis/ToDoBoard.git
cd ToDoBoard
```

**2. Connect your agents**

```sh
# Claude Code: a button for the board, a team of agents and two skills, then the board's tools
node install.mjs
claude mcp add --scope user todoboard -- node "$PWD/mcp/server.mjs"

# Codex: the board's tools
codex mcp add todoboard -- node "$PWD/mcp/server.mjs"
```

**3. Give your project a board**

```sh
node bin/todo.mjs register "$HOME/my-app"
node server/server.mjs
```

The folder's name is how an agent finds the right board. Open `http://127.0.0.1:47615` and choose the project, add a task, and tell the agent in that folder: “Work on the board.” If the project is public, add `.todo/` to its `.gitignore`.

Any other agent program that can use MCP starts the same `mcp/server.mjs`. The rest can use the command line, `node bin/todo.mjs my-app next --by NAME --claim`.

To take it all away again: `node install.mjs --uninstall`, and [what else there is](docs/guide.md#uninstall). Your boards stay in their projects.

## Who does what

| You | Your agents |
| --- | --- |
| Write what you want. One line is enough. | Take the next task that is ready. No two get the same one. |
| Answer when they ask. | Ask with choices, the one they would pick, and why. |
| Say **Looks good** or **Send back**. | Write what they did and found while they work. |
| Pause everybody, or let them work non-stop. | Show proof, and check each other's work. |

Agents need no forms. They tell the board in plain words what they do, and it keeps the paperwork in order:

```text
“take the next task”
“found the cause: the price is rounded twice”
“ask the owner: A or B? I would pick A because it is on more phones”
“done: node --test, 41 pass, 0 fail”
```

This coordinator is ordinary code with [fixed forms](docs/guide.md#talking-to-the-coordinator), not a model. It never approves, publishes, spends or answers for you.

## One line says whose turn it is

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/task-dark.webp">
  <img src="docs/task-light.webp" width="720" alt="An open task that says: Your turn, Pip wants you to look at this. Is this the right loaf for the sign? One text field, and the buttons Looks good and Send back.">
</picture>

An open task has one text field and at most two buttons. What you send back goes first in the queue, and the next agent reads your words before anything else. **Undo** takes it back until an agent has read it.

“Done” needs proof: the board refuses an agent that does not say what it ran and what that showed. Then an agent that did not do the work checks it. The board can see that the proof is there, not that it is true, so the check matters.

## See what waits for what

<a href="docs/flow-light.webp"><picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/flow-dark.webp">
  <img src="docs/flow-light.webp" width="1860" alt="Flow: three tasks that agents work on lead to four tasks that wait for them, and at the end to opening the page for the first customers.">
</picture></a>

**List**, **Columns** and **Flow** show the same tasks. Dots run along the lines that lead from work under way.

The office at the top has a desk for each agent that holds a task, with its name; what they wrote last stands below. There are eight colour themes, each in light and dark, and the page fits a screen as narrow as a phone's.

## Safety

- **Your tasks stay with you.** Each project keeps its list in one file on your computer. The board sends nothing anywhere. Your agents do send the task and the code they read to the AI service they use.
- **There is no sign-in.** The page answers only the computer it runs on, and only its own page may change a list. Use it where you trust everybody who is logged in.
- **A button on the board is not a yes to anything public.** Agents are told to ask you in the chat before they merge, publish, send or buy.
- **It guides agents, it does not lock them in.** A program that runs with your rights can change the list file itself.

One person, one computer: boards are not shared between computers. Tested on Linux; the parts for Windows and macOS are written but not tried there yet.

## More

- [The guide](docs/guide.md): all commands, tools, rules and settings, non-stop work and how the list is stored.
- [What is new](CHANGELOG.md), and how to update from 2.0.0.
- [AGENTS.md](AGENTS.md): what an agent reads first.
- [Smia](https://solosaftis.github.io/Smia/): the workbench around the board, with projects, chat and settings in one window.
- Tests: `node --test tests/*.test.mjs`

## Licence

[MIT](LICENSE). Claude Code, Codex and Node.js are names of their makers; ToDoBoard is not made by them.

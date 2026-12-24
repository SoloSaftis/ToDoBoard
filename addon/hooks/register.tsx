import type { Register } from 'claude-code'

// Where the ToDoBoard project lives on this PC. `install.mjs` writes the real path here.
const HOME = '__TODOBOARD_HOME__'

type List = { key: string; label: string; href: string; isLocal: boolean }

// An add-on cannot open the app's side pane itself; the session can. So a button sends one
// short request, and the session opens the list in the app's own Browser pane.
const request = (list: List) =>
  `Open the ${list.label} list inside the app's own Browser pane, never in the system browser: ` +
  `call mcp__Claude_Browser__navigate with url "${list.href}", then mcp__ccd_view__show_pane with pane "preview" ` +
  '(load either with ToolSearch if needed). Do NOT call the Artifact tool with action "open": on this computer it ' +
  'opens the system browser. ' +
  (list.isLocal
    ? `The list is served from this PC; if the page does not load, start its server in the background with: node "${HOME}/server/server.mjs" and navigate again. `
    : 'If the pane shows a sign-in page, say so in one line and stop; do not sign in. ') +
  'Publish nothing, change nothing, read nothing else, and answer with one short line.'

// The board's own tools: Smia suggests the name `smia` for its MCP server, and older set-ups use one with `todo` in it.
const isBoardTool = (tool: string) => /^mcp__.*(todo|smia).*__todo_(next|claim|say)$/i.test(tool)

export const register: Register = on => {
  // Agents do not stop while the board has work for them, unless the owner paused it. This holds
  // only for a session that took a task since the owner's last message, and once per task taken, so it
  // can never go round in circles.
  let hasWorked = false

  on('prompt.submit', ($, e, next) => {
    hasWorked = false
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const result = await next(e)
    const input = (e as { input?: { claim?: boolean; release?: boolean; text?: string } }).input ?? e as { claim?: boolean; release?: boolean; text?: string }
    if (isBoardTool(e.tool) && !('deny' in result && result.deny) && !(result as { isError?: boolean }).isError &&
      (e.tool.endsWith('todo_say') ? /^\W*(?:#?\d+\W+)?(?:i\s.*?)?(?:start|tak(?:e|ing)|begin|done|finished)\b/i.test(input.text ?? '') : e.tool.endsWith('todo_claim') ? !input.release : input.claim === true)) hasWorked = true
    return result
  })

  on('classic.Stop', async ($, e, next) => {
    const stopped = await next(e)
    // Work in the background wakes the session by itself.
    if (e.background_tasks?.length) return stopped
    if (!hasWorked || shown.length !== 1 || !shown[0].isLocal || stopped?.block) return stopped
    try {
      const { exitCode, stdout } = await $.process.run(
        ['node', `${HOME}/bin/todo.mjs`, shown[0].key, 'keep-going'],
        { timeoutMs: 10000 },
      )
      const more = exitCode === 0 ? (JSON.parse(stdout) as { reason: string } | null) : null
      if (!more) return stopped
      hasWorked = false
      return { ...stopped, block: more.reason }
    } catch {
      return stopped
    }
  })

  let shown: readonly List[] = []

  on('session.start', async ($, e, next) => {
    const started = await next(e)

    // Which lists belong to this folder: asked of the registry, so a newly registered
    // project needs no change here.
    try {
      const { exitCode, stdout } = await $.process.run(
        ['node', `${HOME}/bin/todo.mjs`, 'projects', '--json', '--cwd', e.cwd],
        { timeoutMs: 10000 },
      )
      shown = exitCode === 0 ? (JSON.parse(stdout) as List[]) : []
    } catch {
      shown = []
    }

    // The local page server, for this session's life. A second copy exits by itself when
    // another session already holds the port.
    void (async () => {
      try {
        const server = $.process.spawn({ argv: ['node', `${HOME}/server/server.mjs`] })
        for await (const _piece of server) {
          // nothing to read; the loop only keeps the child alive
        }
      } catch {
        // no local page; the button's request tells the session how to start it
      }
    })()

    return started
  })

  // One quiet row above the prompt: a button per list. No link to the system browser.
  on('ui.render', { component: 'AbovePrompt' }, ($, e, next) => {
    if (e.props.hasSurvey || shown.length === 0) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)

    return (
      <Box>
        {shown.map(list => (
          <Box key={`row-${list.key}`}>
            <Button
              key={`open-${list.key}`}
              label={list.label}
              onPress={() => {
                void $.prompt.submit({ text: request(list) })
              }}
            />
            <Text dimColor>{'  '}</Text>
          </Box>
        ))}
      </Box>
    )
  })
}

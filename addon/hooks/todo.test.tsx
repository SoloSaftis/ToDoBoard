import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'todo-button',
  surface: 'desktop',
  component: 'AbovePrompt',
} as const

const LISTS = [
  { key: 'alpha', label: 'Alpha To-Do', href: 'http://127.0.0.1:47615/alpha', isLocal: true },
  { key: 'beta', label: 'Beta To-Do', href: 'https://claude.ai/artifact/example', isLocal: false },
]

test('a button per registered list; pressing one asks the session to open it in the app', async ($, on) => {
  const sent: string[] = []
  // The registry answers for the folder; the server is not started in a test.
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(LISTS), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('process.spawn', async function* () {
    return { value: { code: 0, signal: null } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => {
    sent.push(e.text)

    return { drop: 'captured by the test' }
  })

  await $.session.start({ cwd: 'C:/Projects/Alpha', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND, props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 10 }, view: {} } })
  await ui.press({ key: 'open-alpha' })
  await ui.press({ key: 'open-beta' })

  expect(sent.length).toEqual(2)
  expect(sent[0]).toContain('http://127.0.0.1:47615/alpha')
  expect(sent[0]).toContain('mcp__Claude_Browser__navigate')
  expect(sent[0]).toContain('server/server.mjs')
  expect(sent[1]).toContain('sign-in page')
  await ui.unmount()
})

test('keeps going after board work while tasks are ready, but not without board work, twice for nothing, or when paused', async ($, on) => {
  let answer: unknown = { reason: 'Go on: take 002' }
  const asked: string[][] = []
  on('process.run', (_, e) => {
    asked.push([...e.argv])
    const out = e.argv.includes('keep-going') ? answer : [LISTS[0]]
    return { value: { exitCode: 0, stdout: JSON.stringify(out), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('process.spawn', async function* () {
    return { value: { code: 0, signal: null } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: 'ok' }))
  on('classic.Stop', () => ({}))
  await $.session.start({ cwd: 'C:/Projects/Alpha', surface: 'desktop', isInteractive: true })
  const stop = (more = {}) => $.classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, ...more })

  const board = (tool: string, input: Record<string, unknown>) => $.tool.call({ tool: `mcp__todoboard__todo_${tool}`, ...input } as never)

  expect((await stop()).block).toEqual(undefined)
  await board('next', {}) // only looked
  await board('coordinate', {})
  await board('say', { text: 'is anyone changing page.html?' })
  expect((await stop()).block).toEqual(undefined)
  await board('next', { claim: true })
  expect((await stop({ background_tasks: [{ id: 'x' }] })).block).toEqual(undefined)
  expect((await stop()).block).toEqual('Go on: take 002')
  expect((await stop()).block).toEqual(undefined) // once per task taken
  answer = null
  await board('claim', { row: '003' })
  expect((await stop()).block).toEqual(undefined)
  answer = { reason: 'Go on' }
  await board('say', { text: 'start #003' })
  expect((await stop()).block).toEqual('Go on')
  await $.prompt.submit({ text: 'only look at one thing' })
  expect((await stop()).block).toEqual(undefined)
})

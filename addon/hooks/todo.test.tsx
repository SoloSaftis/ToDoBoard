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

  await $.session.start({ cwd: 'C:/Dev/Alpha', surface: 'desktop', isInteractive: true })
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

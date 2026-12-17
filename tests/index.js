// Node versions that treat an explicit directory as a module (node --test tests/)
// resolve this entry. Run each test file in its own process as usual.
const { join } = require('node:path');
const { readdirSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const files = readdirSync(__dirname).filter(name => name.endsWith('.test.mjs'));
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;
const run = spawnSync(process.execPath, ['--test', ...files.map(f => join(__dirname,f))], { cwd: join(__dirname, '..'), env, stdio: 'inherit' });
process.exitCode = run.status ?? 1;

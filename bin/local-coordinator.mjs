// The local AI coordinator: a small model on this computer that suggests, and never decides.
//   node bin/local-coordinator.mjs <key> [--once]
//   node bin/local-coordinator.mjs --check    asks the model a few questions with known answers
//   TODO_AI_NAME    the model's name, when the server at TODO_AI_URL has several
//   TODO_AI_MODEL   the model file (.gguf); TODO_AI_SERVER   llama-server (default: on PATH)
//   TODO_AI_URL     use a server that already runs instead (http://127.0.0.1:... only)
//   TODO_AI_DEVICE  graphics card for llama-server, e.g. Vulkan0
// It fills in what short tasks lack, checks evidence against the checks, and proposes an order and an
// agent for the ready tasks. The model is loaded when there is something to think about and stopped
// after two idle minutes, so the graphics memory is free the rest of the time.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { SYSTEM_PROMPT, evidenceJob, evidenceResult, handbackJob, toolJob, fillResult, handbackResult, jobsFor, planResult, stillWanted } from '../server/localai.mjs';
import { NEEDS } from '../server/knowledge.mjs';
import { readyRows, rowsOf } from '../server/lists.mjs';
import { findList, load, now, transact, version } from '../server/store.mjs';

const [first, ...flags] = process.argv.slice(2), once = flags.includes('--once'), talking = first === '--chat', checking = first === '--check' || talking, key = first;
if (!key) { console.error('Usage: node bin/local-coordinator.mjs PROJECT [--once]'); process.exit(2); }
const { file } = checking ? {} : findList(key);
if (flags.includes('--with-parent')) process.stdin.on('end', () => process.emit('SIGTERM')).on('error', () => {}).resume(); // ends with the server that started it
const { TODO_AI_MODEL: MODEL, TODO_AI_SERVER: SERVER = 'llama-server', TODO_AI_DEVICE: DEVICE, TODO_AI_URL: FIXED, TODO_AI_NAME: NAMED } = process.env;
if (FIXED && !/^http:\/\/127\.0\.0\.1:\d+$/.test(FIXED)) { console.error('TODO_AI_URL must be a server on this computer: http://127.0.0.1:<port>'); process.exit(2); }
if (!FIXED && !MODEL) { console.error('Set TODO_AI_MODEL to the model file.'); process.exit(2); }
if (!checking && !fs.existsSync(file)) { console.error(`There is no list at ${file}`); process.exit(1); } // never create one, e.g. under a drive that is not mounted
const name = path.basename(MODEL ?? NAMED ?? 'local model').replace(/\.gguf$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The model runs under this small guard. It ends the model when its input closes, which happens
// however this program ends, so the graphics memory is never left in use.
const GUARD = `const c = require('child_process').spawn(process.argv[1], process.argv.slice(2), { stdio: 'ignore' });
c.on('error', () => process.exit(127)); c.on('exit', (code) => process.exit(code === 127 ? 1 : code ?? 1));
let hard; const end = () => { c.kill(); hard ??= setTimeout(() => c.kill('SIGKILL'), 4000); };
process.stdin.on('end', end).on('error', end).resume(); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, end);`;
let server = null, url = FIXED, stopping = false, lastUse = 0;
async function stop() { const s = server; server = null; if (s && s.exitCode === null && s.signalCode === null) { const gone = new Promise((r) => s.once('close', r)); s.stdin.end(); await gone; } }
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { stopping = true; stop().finally(() => process.exit(0)); });
for (const out of [process.stdout, process.stderr]) out.on('error', () => {}); // whoever read the messages is gone

async function start() {
  lastUse = Date.now();
  if (FIXED || server) return;
  // A free port of its own each time, so it never talks to somebody else's server.
  const port = await new Promise((done, fail) => { const probe = net.createServer().once('error', fail).listen(0, '127.0.0.1', () => { const p = probe.address().port; probe.close(() => done(p)); }); });
  url = `http://127.0.0.1:${port}`;
  const child = server = spawn(process.execPath, ['-e', GUARD, SERVER, '-m', MODEL, '--offline', '--host', '127.0.0.1', '--port', String(port), '-c', '8192', '-ngl', '99', '-np', '1', '--jinja', ...(DEVICE ? ['--device', DEVICE] : [])], { stdio: ['pipe', 'ignore', 'ignore'] });
  child.stdin.on('error', () => {});
  child.once('close', () => { if (server === child) server = null; }); // it crashed: the next task starts it again
  for (let i = 0; i < 300 && !stopping && server === child; i++) {
    try { if ((await fetch(`${url}/health`, { redirect: 'error' })).ok && server === child) return; } catch { /* still loading */ }
    await sleep(200);
  }
  const missing = child.exitCode === 127;
  await stop();
  throw new Error(`The model did not start${missing ? `: ${SERVER} was not found` : ''}`);
}
async function ask(job) {
  const reply = await fetch(`${url}/v1/chat/completions`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...(NAMED ? { model: NAMED } : {}),
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: job.prompt }], temperature: 0.2, seed: 1, max_tokens: 1200,
    chat_template_kwargs: { enable_thinking: false }, response_format: { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: job.schema } } }) });
  if (!reply.ok) throw new Error(`The model answered ${reply.status}`);
  return JSON.parse((await reply.json()).choices[0].message.content);
}
async function inTurn(asks) { const out = []; for (const one of asks) out.push(await ask(one)); return out; }
// The folder of the project: the list's own folder, or the one above its ".todo".
function projectFiles() {
  const dir = path.dirname(file), root = path.basename(dir) === '.todo' ? path.dirname(dir) : dir;
  try { return execFileSync('git', ['-C', root, 'ls-files'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean); } catch { return []; }
}
const ready = (system) => readyRows(rowsOf(key, system).rows, { name: 'coordinator', session: 'coordinator' }).filter((r) => !(r.claim && Date.parse(r.claim.until) > Date.now()));

/// Save a suggestion, unless the board moved on while the model was thinking.
function save(job, answer, files) {
  if (!fs.existsSync(file)) throw new Error('The list is gone');
  transact(file, (data) => {
    const at = now(), slot = job.system || 'all';
    if (job.kind === 'plan' || job.kind === 'clear') {
      const meta = data.docs['meta/summary'] ??= {};
      (meta.plans ??= {})[slot] = job.kind === 'clear' ? { steps: [], at } : { stamp: job.stamp, steps: planResult(answer, job), at, model: name };
      return;
    }
    const doc = data.docs[`tasks/${job.id}`];
    if (!stillWanted(job, data)) return;
    if (job.kind === 'fill') doc.suggestion = { stamp: job.stamp, ...fillResult(answer, doc, files), at, model: name };
    else if (job.kind === 'tool') doc.toolHint = { stamp: job.stamp, need: Object.hasOwn(NEEDS, answer.need) ? answer.need : 'none', at, model: name };
    else if (job.kind === 'handback') (doc.handbackCheck ??= {})[slot] = { to: job.stamp, result: handbackResult(answer), at, model: name };
    else (doc.evidenceCheck ??= {})[slot] = { stamp: job.stamp, ...evidenceResult(answer, doc), at, model: name };
  });
}

if (talking) { // one answer in the owner's chat: { about, messages } in, lines of { text } out
  try {
    let input = ''; for await (const d of process.stdin) input += d;
    const { about, messages } = JSON.parse(input);
    await start();
    const reply = await fetch(`${url}/v1/chat/completions`, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(180000), headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...(NAMED ? { model: NAMED } : {}), stream: true, temperature: 0.4, max_tokens: 1500, chat_template_kwargs: { enable_thinking: false },
      messages: [{ role: 'system', content: `You help the owner of a task board in a chat. Answer in short, plain sentences, never as JSON or code, using only the board below; say so when it does not tell. You cannot change anything yourself.\n\n${about}` }, ...messages] }) });
    if (!reply.ok) throw new Error(`The model answered ${reply.status}`);
    let rest = ''; const read = new TextDecoder();
    for await (const part of reply.body) { rest += read.decode(part, { stream: true }); const lines = rest.split('\n'); rest = lines.pop();
      for (const line of lines) if (line.startsWith('data: {')) { const text = JSON.parse(line.slice(6)).choices?.[0]?.delta?.content; if (text) console.log(JSON.stringify({ text })); } }
  } catch (error) { console.log(JSON.stringify({ error: error.message })); }
  await stop();
  process.exit();
}
if (checking) {
  const row = (title, note) => toolJob({ id: 'x', title, note }), back = (why) => handbackJob({ id: 'x', title: 'Film titles on the TV', status: 'todo', attempts: [{ by: 'a', from: '2026-01-01T00:00:00Z', to: '2026-01-01T00:10:00Z', outcome: 'partial', why }] }, '');
  const shown = (evidence) => evidenceJob({ id: 'x', title: 'Volume', status: 'done', acceptance: ['the volume is the same after a restart'], evidence }, '');
  const questions = [
    [row('Check that the sign-up form shows an error for a wrong e-mail', 'Open the page and try it.'), (a) => a.need === 'browser'],
    [row('Rename the settings file', 'Change the name in config.js.'), (a) => a.need === 'none'],
    [row('List what the invoice in march.pdf is for', 'Read the PDF.'), (a) => a.need === 'documents'],
    [back('Spent the time reading. It is hard.'), (a) => handbackResult(a) === 'nothing'],
    [back('The title is lost in cast.js line 88; a fix still has to be written.'), (a) => handbackResult(a) === 'progress'],
    [shown('Set the volume to 40, restarted, it was still 40. node --test: 12 pass, 0 fail.'), (a) => a.ok === true],
    [shown('Looks good to me.'), (a) => a.ok === false],
  ];
  let right = 0, answered = 0, began = 0;
  try {
    const loading = Date.now(); await start(); began = Date.now();
    for (const [job, good] of questions) try {
      const answer = job.asks ? evidenceResult(await inTurn(job.asks), { acceptance: ['the volume is the same after a restart'], evidence: '' }) : await ask(job);
      answered++; if (good(answer)) right++;
    } catch { /* no answer is a wrong answer */ }
    if (!answered) throw new Error('The model gave no usable answer');
    console.log(JSON.stringify({ right, of: questions.length, seconds: Math.round((Date.now() - began) / 100) / 10, loading: Math.round((began - loading) / 100) / 10 }));
  } catch (error) { console.error(error.message); process.exitCode = 1; }
  await stop();
  process.exit();
}

transact(file, (data) => { (data.docs['meta/summary'] ??= {}).aiSince ??= now(); }); // from here on, finished work is checked
let seen = null, files = projectFiles(), filesAt = Date.now(), passes = 0; const failures = new Map();
const idOf = (job) => `${job.kind}/${job.id ?? job.system}/${job.stamp}`;
while (!stopping) {
  let left = 0;
  try {
    const at = version(file);
    if (at !== seen || once) {
      if (Date.now() - filesAt > 600000) { files = projectFiles(); filesAt = Date.now(); }
      const jobs = jobsFor(load(file), files, ready).filter((j) => (failures.get(idOf(j)) ?? 0) < 2);
      left = jobs.length;
      for (const job of jobs) {
        if (stopping) break;
        try {
          if (job.kind !== 'clear') await start();
          save(job, job.kind === 'clear' ? null : job.asks ? await inTurn(job.asks) : await ask(job), files);
          lastUse = Date.now(); console.log(job.kind, job.id ?? (job.system || 'all'));
        } catch (error) {
          console.error(job.kind, job.id ?? '', error.message);
          // No model to ask: not this task's fault, so try all of it again in a minute.
          if (/did not start/.test(error.message) || (FIXED && error instanceof TypeError)) { if (once) process.exitCode = 1; left = 0; for (let i = 0; i < 60 && !once && !stopping; i++) await sleep(1000); break; }
          failures.set(idOf(job), (failures.get(idOf(job)) ?? 0) + 1);
        }
      }
      if (!jobs.length) seen = at;
    }
  } catch (error) { console.error(error.message); }
  // A plan builds on what was just filled in, so one look is a few short rounds.
  if (once && (!left || ++passes >= 4)) break;
  if (once) continue;
  if (server && Date.now() - lastUse > 120000) await stop();
  await sleep(3000);
}
await stop();

// The coordinator's AI as the owner sets it up in Smia: which model, on which graphics card, for which
// boards. This server starts and stops it; the settings are one small file next to the owner's context.
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { config } from './store.mjs';
import { programEnv, programOf, smiaFolder, writeJson } from './settings.mjs';

const run = promisify(execFile);
const PROGRAM = fileURLToPath(new URL('../bin/local-coordinator.mjs', import.meta.url));
export const modelFolder = () => process.env.TODO_MODELS || path.join(process.env.XDG_DATA_HOME || (process.platform === 'win32' && process.env.LOCALAPPDATA) || path.join(os.homedir(), '.local/share'), 'todoboard', 'models');
const FILE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,150}\.gguf$/, LOCAL = /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})$/, NAME = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,120}$/;
const MAX_BYTES = 8e9;
const DEFAULTS = { source: 'model', model: '', device: '', url: '', name: '', boards: [] };

/// A Hugging Face address of one model file, or null. Nothing else is ever downloaded.
export function modelLink(text) {
  const m = String(text ?? '').trim().match(/^https:\/\/huggingface\.co\/([A-Za-z0-9][\w.-]*)\/([A-Za-z0-9][\w.-]*)\/(?:blob|resolve)\/([\w.-]+)\/((?:[\w.-]+\/)*)([\w.-]+\.gguf)(?:\?download=true)?$/);
  return m && FILE.test(m[5]) && !m[4].split('/').includes('..') ? { repo: `${m[1]}/${m[2]}`, revision: m[3], folder: m[4].replace(/\/$/, ''), file: m[5] } : null;
}

export class AiService {
  #wanted; #running = new Map(); #devices = null; #server; #load = null; #check = null;
  constructor({ program = PROGRAM, fetcher = fetch } = {}) { this.program = program; this.fetcher = fetcher; }

  settings() {
    let s = {}; try { s = JSON.parse(fs.readFileSync(path.join(smiaFolder(), 'ai.json'), 'utf8')); } catch { /* not set up yet */ }
    return { ...DEFAULTS, ...s, boards: Array.isArray(s.boards) ? s.boards.filter((b) => typeof b === 'string') : [] };
  }
  #save(settings) {
    writeJson(path.join(smiaFolder(), 'ai.json'), settings);
  }
  models() {
    let names; try { names = fs.readdirSync(modelFolder()); } catch { return []; }
    return names.filter((n) => FILE.test(n)).sort().flatMap((file) => { try { const s = fs.statSync(path.join(modelFolder(), file)); return s.isFile() ? [{ file, bytes: s.size }] : []; } catch { return []; } });
  }
  /// llama-server: the one set by hand, the newest one in ~/.local/opt, or the one on PATH.
  async #program() {
    const wanted = programOf('llama', process.env.TODO_AI_SERVER); if (this.#server && this.#wanted === wanted) return this.#server;
    this.#wanted = wanted;
    const opt = path.join(os.homedir(), '.local/opt'), build = (n) => Number(n.match(/b(\d+)/)?.[1] ?? 0);
    let own = []; try { own = fs.readdirSync(opt).filter((n) => /^llama\.cpp/.test(n)).sort((a, b) => build(b) - build(a)).map((n) => path.join(opt, n, 'llama-server')); } catch { /* none */ }
    for (const p of [wanted, ...own, 'llama-server']) if (p) try {
      const { stdout, stderr } = await run(p, ['--list-devices'], { timeout: 15000 });
      this.#devices = [...`${stdout}\n${stderr}`.matchAll(/^ {2}(\w+): (.+?) \((\d+) MiB, (\d+) MiB free\)$/gm)].map((m) => ({ id: m[1], name: m[2].replace(/ \(RADV[^)]*\)/, ''), megabytes: Number(m[3]) }));
      return this.#server = p;
    } catch { /* the next one */ }
    return null;
  }

  /// For a chat with the model as it is set up now.
  environment() { const s = this.settings(); if (s.source === 'off') throw new Error('The local AI is turned off. Turn it on under Settings, AI'); return this.#environment(s); }
  async #environment(s) {
    const env = programEnv(); for (const k of ['TODO_AI_MODEL', 'TODO_AI_URL', 'TODO_AI_NAME', 'TODO_AI_DEVICE']) delete env[k];
    if (s.source === 'address') { if (!LOCAL.test(s.url)) throw new Error('Give the address of the program on this computer first'); return { ...env, TODO_AI_URL: s.url, ...(s.name ? { TODO_AI_NAME: s.name } : {}) }; }
    if (!this.models().some((m) => m.file === s.model)) throw new Error('Choose a model first');
    const server = await this.#program(); if (!server) throw new Error('The program that runs models (llama-server from llama.cpp) was not found on this computer');
    return { ...env, TODO_AI_SERVER: server, TODO_AI_MODEL: path.join(modelFolder(), s.model), ...(s.device ? { TODO_AI_DEVICE: s.device } : {}) };
  }

  /// Make what runs match the settings. Called at the start, after each change, and now and then.
  async sync() {
    const s = this.settings(), mark = JSON.stringify([s.source, s.model, s.device, s.url, s.name]);
    const wanted = new Set(s.source === 'off' ? [] : s.boards.filter((k) => config().projects.some((p) => p.key === k && p.file)));
    for (const [key, r] of this.#running) if (!wanted.has(key) || r.mark !== mark) { this.#end(r); this.#running.delete(key); }
    let env = null;
    for (const key of wanted) {
      const old = this.#running.get(key); if (old && (old.child || Date.now() < old.again)) continue;
      try { env ??= await this.#environment(s); } catch (error) { this.#running.set(key, { mark, child: null, again: Date.now() + 15000, tries: 0, error: error.message }); continue; }
      if (this.#running.get(key)?.child) continue; // another sync was quicker
      const r = { mark, tries: (old?.tries ?? 0) + 1, error: '', last: old?.last ?? null, again: 0, since: Date.now() };
      // It ends when its input closes, so it never outlives this server.
      const child = r.child = spawn(process.execPath, [this.program, key, '--with-parent'], { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
      child.stdin.on('error', () => {});
      child.stdout.setEncoding('utf8').on('data', (d) => { r.last = { at: new Date().toISOString(), what: d.trim().split('\n').at(-1).slice(0, 200) }; r.error = ''; });
      child.stderr.setEncoding('utf8').on('data', (d) => { r.error = d.trim().split('\n').at(-1).slice(0, 300); });
      child.on('error', (e) => { r.error = e.message; });
      child.on('close', () => { r.child = null; if (Date.now() - r.since > 60000) r.tries = 0; r.again = Date.now() + Math.min(300, 5 * 2 ** r.tries) * 1000; r.error ||= 'It stopped'; });
      this.#running.set(key, r);
    }
  }
  #end(r) { const c = r.child; if (!c) return; c.stdin.end(); setTimeout(() => { if (c.exitCode === null && c.signalCode === null) c.kill(); }, 6000).unref(); }
  stopAll() { for (const r of this.#running.values()) this.#end(r); this.#check?.kill(); this.#load?.stop.abort(); }

  async state() {
    const program = await this.#program(), s = this.settings();
    return { settings: s, models: this.models(), folder: modelFolder(), file: path.join(smiaFolder(), 'ai.json'), program, devices: this.#devices ?? [],
      boards: config().projects.filter((p) => p.file).map((p) => { const r = this.#running.get(p.key); return { key: p.key, label: p.label, on: s.boards.includes(p.key), running: Boolean(r?.child), error: r?.error ?? '', last: r?.last ?? null }; }),
      results: s.results ?? {}, checking: Boolean(this.#check), download: this.#load ? { file: this.#load.file, done: this.#load.done, bytes: this.#load.bytes, error: this.#load.error } : null };
  }

  /// One change by the owner.
  async change({ action, ...given }) {
    const s = this.settings();
    if (action === 'set') {
      const next = { ...s };
      if (given.source !== undefined) { if (!['model', 'address', 'off'].includes(given.source)) throw new Error('model, address or off'); next.source = given.source; }
      if (given.model !== undefined) { if (!this.models().some((m) => m.file === given.model)) throw new Error('That model is not here'); next.model = given.model; }
      if (given.device !== undefined) { await this.#program(); if (given.device && !this.#devices?.some((d) => d.id === given.device)) throw new Error('That graphics card is not here'); next.device = given.device; }
      if (given.url !== undefined) { const url = String(given.url).trim().replace(/\/+$/, '').replace('//localhost:', '//127.0.0.1:'); if (!LOCAL.test(url) || Number(url.match(LOCAL)[1]) > 65535) throw new Error('Only a program on this computer: http://127.0.0.1: and its port number'); next.url = url; }
      if (given.name !== undefined) { if (given.name && !NAME.test(given.name)) throw new Error('That is not a model name'); next.name = given.name; }
      if (given.board !== undefined) { if (!config().projects.some((p) => p.key === given.board)) throw new Error('No such board'); next.boards = [...s.boards.filter((b) => b !== given.board), ...(given.on ? [given.board] : [])]; }
      if (next.source === 'model' && next.boards.length) await this.#environment(next);
      this.#save(next);
    } else if (action === 'check') await this.#try(s);
    else if (action === 'download') await this.#download(given.link);
    else if (action === 'cancel') { this.#load?.stop.abort(); this.#load = null; }
    else if (action === 'remove') {
      if (!this.models().some((m) => m.file === given.model)) throw new Error('That model is not here');
      if (given.model === s.model) throw new Error('This model is in use. Choose another one first');
      fs.unlinkSync(path.join(modelFolder(), given.model));
    } else throw new Error('Unknown action');
    await this.sync();
    return this.state();
  }

  /// A few questions with known answers, asked to the model as it is set up now.
  async #try(s) {
    if (this.#check) throw new Error('It is being tried already');
    const env = await this.#environment(s), name = s.source === 'address' ? `${s.url} ${s.name}`.trim() : s.model;
    const out = await new Promise((done, fail) => {
      const child = this.#check = spawn(process.execPath, [this.program, '--check'], { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true }); let text = '', err = '';
      const timer = setTimeout(() => child.kill(), 150000);
      child.stdout.on('data', (d) => { text += d; }); child.stderr.on('data', (d) => { err += d; }); child.on('error', fail);
      child.on('close', () => { clearTimeout(timer); this.#check = null; try { done(JSON.parse(text.trim().split('\n').at(-1))); } catch { fail(new Error(err.trim().split('\n').at(-1).slice(0, 300) || 'The model gave no answer')); } });
    });
    const now = this.settings(); this.#save({ ...now, results: { ...now.results, [name]: { ...out, at: new Date().toISOString() } } });
  }

  async #download(link) {
    const m = modelLink(link); if (!m) throw new Error('Paste the address of one .gguf file on huggingface.co');
    if (this.#load && !this.#load.error) throw new Error('A download is going on already');
    if (this.models().some((x) => x.file === m.file)) throw new Error('That model is already here');
    const reply = await this.fetcher(`https://huggingface.co/api/models/${m.repo}/tree/${m.revision}${m.folder ? `/${m.folder}` : ''}`, { signal: AbortSignal.timeout(20000) }).catch(() => { throw new Error('Hugging Face could not be reached'); });
    // A repository can have moved, but only within the same site.
    if (reply.url && new URL(reply.url).origin !== 'https://huggingface.co') throw new Error('Hugging Face sent this elsewhere');
    if (reply.status === 404 || reply.status === 401) throw new Error('There is no such model on Hugging Face');
    if (!reply.ok) throw new Error(`Hugging Face answered ${reply.status}`);
    const where = `${m.folder ? `${m.folder}/` : ''}${m.file}`, entry = (await reply.json()).find((e) => e.path === where), sum = entry?.lfs?.oid;
    if (!/^[a-f0-9]{64}$/.test(sum ?? '')) throw new Error('Hugging Face has no checksum for this file, so it is not used');
    if (entry.size > MAX_BYTES) throw new Error(`This model is ${(entry.size / 1e9).toFixed(1)} GB; a coordinator should be small (at most 8 GB)`);
    fs.mkdirSync(modelFolder(), { recursive: true });
    const free = fs.statfsSync(modelFolder()); if (free.bavail * free.bsize < entry.size * 1.1) throw new Error('There is not enough room on the disk');
    const load = this.#load = { file: m.file, done: 0, bytes: entry.size, error: '', stop: new AbortController() }, part = path.join(modelFolder(), `${m.file}.part`);
    (async () => {
      const hash = crypto.createHash('sha256'), out = fs.openSync(part, 'w');
      try {
        const file = await this.fetcher(`https://huggingface.co/${m.repo}/resolve/${m.revision}/${where}`, { signal: load.stop.signal });
        if (!file.ok) throw new Error(`Hugging Face answered ${file.status}`);
        let first = true;
        for await (const chunk of file.body) {
          if (first) { first = false; if (Buffer.from(chunk.subarray(0, 4)).toString('latin1') !== 'GGUF') throw new Error('This is not a model file'); }
          load.done += chunk.length; if (load.done > entry.size) throw new Error('The file is larger than announced');
          hash.update(chunk); fs.writeSync(out, chunk);
        }
        if (hash.digest('hex') !== sum) throw new Error('The checksum does not match, so the file was thrown away');
        fs.renameSync(part, path.join(modelFolder(), m.file)); if (this.#load === load) this.#load = null;
      } catch (error) { load.error = load.stop.signal.aborted ? 'Cancelled' : error.message; fs.rmSync(part, { force: true }); } finally { fs.closeSync(out); }
    })();
  }
}

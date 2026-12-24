// One setting for a separate copy of Smia: TODO_HOME=<folder> keeps its lists, settings, chats, programs and state
// there and gives it a port of its own, so it cannot touch the everyday one. A setting given by itself still wins.
// Downloaded AI models stay shared: they are big. Everything Smia starts inherits this.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const PLACES = { TODO_REGISTRY: 'projects.json', TODO_SMIA: 'smia', TODO_CHATS: 'chats', TODO_PROGRAMS: 'programs', TODO_LINKS: 'links' };
/// The settings that follow from a home; nothing without one.
export function homeSettings(env) {
  if (!env.TODO_HOME) return {}; if (!path.isAbsolute(env.TODO_HOME)) throw new Error('TODO_HOME is a whole path, such as /home/me/smia-try');
  return Object.fromEntries(Object.entries(PLACES).filter(([k]) => !env[k]).map(([k, name]) => [k, path.join(env.TODO_HOME, name)]));
}
/// The usual port, or for a home one that is always the same for that folder and never the usual one.
export const usualPort = (env = process.env) => (env.TODO_HOME ? 47800 + createHash('sha256').update(path.resolve(env.TODO_HOME)).digest().readUInt16BE(0) % 1000 : 47615);
Object.assign(process.env, homeSettings(process.env));
// Under Smia's own tests: nothing may write in the owner's real folder. Node says "child..." there; whatever
// starts the owner's own server or workers takes that word away.
if (process.env.NODE_TEST_CONTEXT?.startsWith('child')) { const guard = new URL('../test-support/own-folder.mjs', import.meta.url); if (fs.existsSync(guard)) await import(guard); }

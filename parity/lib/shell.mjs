import { spawn, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Runs a program to its end. Its output is shown only when it fails. */
export function run(command, args, { cwd = ROOT, env = {}, input, stdinFile, allowFailure = false } = {}) {
  const result = spawnSync(command, args, {
    cwd, input: stdinFile ? readFileSync(stdinFile) : input, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, ...env },
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) {
    throw new Error(`${command} ${args.slice(0, 4).join(' ')} failed (${result.status}):\n${result.stdout}\n${result.stderr}`);
  }
  return result;
}

/** npm and npx are scripts on Windows, so start them through Node itself. */
export function npm(args, options) {
  if (process.platform !== 'win32') return run('npm', args, options);
  return run('cmd.exe', ['/d', '/s', '/c', 'npm', ...args], options);
}

/** Starts a program and keeps the end of its output, for error messages. */
export function start(command, args, { cwd = ROOT, env = {} } = {}) {
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  const keep = (chunk) => { log = (log + chunk).slice(-8000); };
  child.stdout.on('data', keep);
  child.stderr.on('data', keep);
  return { child, log: () => log };
}

export async function waitFor(url, what, { seconds = 90, details = () => '' } = {}) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const ok = await fetch(url).then((r) => r.ok, () => false);
    if (ok) return;
    await sleep(500);
  }
  throw new Error(`${what} did not start in ${seconds} seconds (${url}).\n${details()}`);
}

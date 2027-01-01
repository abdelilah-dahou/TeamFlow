// Starts other programs so that no secret can reach the screen: settings go through the environment or
// stdin, never through arguments, and everything a program prints is cleaned line by line.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { secretValues } from './files.mjs';

export const ROOT = fileURLToPath(new URL('../../..', import.meta.url));

export function clean(text) {
  const known = secretValues().reduce((result, secret) => result.replaceAll(secret, '***'), String(text));
  return known.replace(/(\w+:\/\/[^\s:/@]+:)[^\s@]+@/g, '$1***@');
}

/** What programs need from this computer. Settings left in the terminal must not decide anything. */
const KEPT = /^(path|pathext|comspec|systemroot|windir|temp|tmp|tmpdir|home|homedrive|homepath|userprofile|username|user|appdata|localappdata|programdata|programfiles.*|lang|lc_.*|term|shell)$/i;
export const plainEnvironment = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => KEPT.test(name)));

/** Vercel's sign-in comes from "vercel login" on this computer, never from a token or project left in the terminal. */
export const vercelEnvironment = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(VERCEL_|NOW_|DATABASE_|DIRECT_URL)/i.test(name)));

/** Returns the exit code and the output. With `show`, prints the cleaned lines as they come. */
export function run(command, args, { env = plainEnvironment(), cwd = ROOT, input, show = false } = {}) {
  return new Promise((resolve, reject) => {
    // npm and npx are scripts on Windows, which only start through a shell.
    const shell = process.platform === 'win32' && ['npm', 'npx'].includes(command);
    const child = spawn(command, args, { cwd, env, shell, stdio: ['pipe', 'pipe', 'pipe'] });
    const output = { stdout: '', stderr: '' };
    for (const name of ['stdout', 'stderr']) {
      createInterface({ input: child[name] }).on('line', (line) => {
        output[name] += `${line}\n`;
        if (show && line.trim()) console.log(`    ${clean(line)}`);
      });
    }
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, ...output }));
    child.stdin.on('error', () => undefined); // The program ended before it read everything; its exit code says so.
    child.stdin.end(input ?? '');
  });
}

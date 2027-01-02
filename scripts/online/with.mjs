// Runs a command with the settings of a file, without showing them or leaving them in the terminal.
//
//   node scripts/online/with.mjs <settings file> [--as-online] <command> [arguments]
//
// The file is one of those made by settings.mjs. Empty settings are left out. --as-online makes
// "node dist/setup/main.js check-config" judge the settings as Vercel would (run "npm run build" first).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const [file, ...rest] = process.argv.slice(2);
const asOnline = rest[0] === '--as-online';
const [command, ...args] = asOnline ? rest.slice(1) : rest;
if (!file || !command) {
  console.error('Use: node scripts/online/with.mjs <settings file> [--as-online] <command> [arguments]');
  process.exit(1);
}

let settings;
try {
  settings = Object.fromEntries(Object.entries(parseEnv(readFileSync(file, 'utf8'))).filter(([, value]) => value));
} catch (error) {
  console.error(`The settings file could not be read (${error.code}).`);
  process.exit(1);
}
if (asOnline) settings.VERCEL = '1';

// npm and npx are scripts on Windows, which only start through a shell.
const shell = process.platform === 'win32' && ['npm', 'npx'].includes(command);
const { status } = spawnSync(command, args, { stdio: 'inherit', shell, env: { ...process.env, ...settings } });
process.exitCode = status ?? 1;

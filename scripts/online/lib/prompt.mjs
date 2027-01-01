// The questions the owner answers in a real terminal. The hidden prompt is the one of the setup commands.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildApi } from './parts.mjs';
import { ROOT } from './run.mjs';

const FILE = join(ROOT, 'backend-nest/dist/setup/terminal.js');

export async function prompt() {
  if (!existsSync(FILE)) {
    console.log('One moment, this computer is being prepared...');
    await buildApi();
  }
  return import(pathToFileURL(FILE).href);
}

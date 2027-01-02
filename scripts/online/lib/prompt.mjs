// The questions the owner answers in a real terminal. The hidden prompt is the one of the setup commands.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readMade, readSettings, requireRightDatabase, Stop } from './files.mjs';
import { buildApi } from './parts.mjs';
import { plainEnvironment, ROOT } from './run.mjs';

const FILE = join(ROOT, 'backend-nest/dist/setup/terminal.js');

export async function prompt() {
  if (!existsSync(FILE)) {
    console.log('One moment, this computer is being prepared...');
    await buildApi();
  }
  return import(pathToFileURL(FILE).href);
}

/** How a setup command that changes accounts starts: as the owner role, in the one right database. */
export function ownerProgram(name, args = []) {
  const { passed, projects } = readMade();
  if (!passed.access) throw new Stop('The tables are not ready yet. We have to finish going online first.');
  const { AGENT_EMAIL_DOMAIN, PASSWORD_SIGN_IN } = readSettings('api.env');
  const env = { ...plainEnvironment(), ...requireRightDatabase(readSettings('owner.env')), AGENT_EMAIL_DOMAIN, PASSWORD_SIGN_IN };
  return { command: ['dist/setup/main.js', name, ...args], options: { cwd: join(ROOT, 'backend-nest'), env }, webAddress: projects.web?.address };
}

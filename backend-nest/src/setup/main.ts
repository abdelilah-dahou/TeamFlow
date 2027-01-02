import 'reflect-metadata';
import { requireWayToSignIn } from '../auth/password-sign-in.js';
import { closeDatabasePool, databaseClient } from '../prisma/database.js';
import { checkDatabase, checkMigrations, checkSettings } from './check-config.js';
import { checkModel } from './check-model.js';
import { createFirstAdmin, refusePasswordOutsideKeyboard, refuseWithoutPasswords } from './first-admin.js';
import { findBotWorkspace, makeBots } from './make-bots.js';
import { makeOwner } from './make-owner.js';
import { exportAgents, importAgents } from './move-agents.js';
import { withOwnerDatabase } from './owner-database.js';
import { checkReference } from './reference.js';
import { seedDemo } from './seed-demo.js';
import { signIn } from './teamflow-api.js';
import { closeTerminal, SetupError, terminal } from './terminal.js';

const { env } = process;

async function checkConfig() {
  const findings = [...checkSettings(env), await checkDatabase(env, databaseClient), await checkMigrations(env)];
  for (const { name, status, detail } of findings) terminal.say(`${status.padEnd(4)}  ${name}: ${detail}`);
  if (findings.some(({ status }) => status === 'FAIL')) throw new SetupError('The configuration is not ready.');
}

/** Part of the build on Vercel: an API that would refuse to start must not take the place of the one online. */
function checkSignIn() {
  try {
    requireWayToSignIn(env);
  } catch (error) {
    throw new SetupError((error as Error).message);
  }
}

function fileAndAddress(args: string[], example: string): [string, string] {
  const [file, address, ...more] = args;
  if (!file || !address || more.length) throw new SetupError(`Give a file and an address: ${example}`);
  return [file, address];
}

/** The commands of package.json: node dist/setup/main.js <command> [arguments] */
const COMMANDS: Record<string, (args: string[]) => unknown> = {
  reference: () => checkReference(terminal),
  'first-admin': (args) => {
    refusePasswordOutsideKeyboard(args, env);
    refuseWithoutPasswords(env);
    return withOwnerDatabase(env, (db) => createFirstAdmin(db, terminal));
  },
  'make-owner': (args) => withOwnerDatabase(env, (db) => makeOwner(db, terminal, args, env)),
  'make-bots': (args) => withOwnerDatabase(env, (db) => makeBots(db, terminal, args, env)),
  'bot-workspace': () => withOwnerDatabase(env, (db) => findBotWorkspace(db, terminal)),
  'check-config': checkConfig,
  'check-sign-in': checkSignIn,
  'check-model': () => checkModel({ env, fetch, now: () => new Date() }, terminal),
  'agents-export': async (args) => {
    const [file, address] = fileAndAddress(args, 'npm run agents:export -- ../../agents.json http://localhost:3100');
    await exportAgents(await signIn(terminal, address), terminal, file);
  },
  'agents-import': async (args) => {
    const [file, address] = fileAndAddress(args, 'npm run agents:import -- ../../agents.json https://your-teamflow.example');
    await importAgents(await signIn(terminal, address), terminal, file);
  },
  'seed-demo': () => seedDemo(terminal),
};

const [name, ...args] = process.argv.slice(2);
try {
  if (!Object.hasOwn(COMMANDS, name ?? '')) throw new SetupError(`Choose a command: ${Object.keys(COMMANDS).join(', ')}`);
  await COMMANDS[name](args);
} catch (error) {
  process.exitCode = 1;
  // Other errors can hold what was being saved, so only their kind is shown.
  const { name: kind, code } = error as { name?: string; code?: string };
  console.error(error instanceof SetupError ? error.message : `The command failed (${code ?? kind ?? 'unknown error'}).`);
} finally {
  closeTerminal();
  await closeDatabasePool();
}

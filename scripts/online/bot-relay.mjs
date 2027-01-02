// Starts the relay between TeamFlow online and the Orca bots of this computer. docs/BOT_RELAY.md explains it.
//
//   node scripts/online/bot-relay.mjs              in a terminal inside Orca: the real thing. Leave it open
//   node scripts/online/bot-relay.mjs --practice   in any terminal: answers tickets itself and messages no bot
//   node scripts/online/bot-relay.mjs --open       opens a terminal inside Orca and starts it there; also with
//                                                  --practice behind it. bot-relay.cmd does this with a double click
//
// The secret comes from relay.env in the settings folder, which relay-on made. It is never an argument and never
// in the environment: the relay starts Orca's command line, which would inherit it.
import { spawn, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { exists, Stop } from './lib/files.mjs';
import { main } from './lib/main.mjs';
import { ROOT } from './lib/run.mjs';
import { TARGET } from './lib/target.mjs';

const USE = 'Use bot-relay.mjs, with --open first and --practice last if wanted. Nothing was started.';

function start(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, stdio: 'inherit' });
    child.on('error', (error) => reject(new Stop(error.code === 'ENOENT' ? `The program ${command} is missing on this computer. Install it from https://docs.astral.sh/uv/ and start again.` : `${command} could not be started (${error.code}).`)));
    child.on('close', resolve);
    // Ctrl+C reaches the relay by itself. This program waits, so that the relay can finish and say goodbye.
    process.on('SIGINT', () => undefined);
  });
}

/** The relay needs a terminal that Orca opened, because only that has an address for the answers. */
function openInOrca(practice) {
  const command = `node scripts/online/bot-relay.mjs${practice ? ' --practice' : ''}`;
  const args = ['terminal', 'create', '--worktree', `path:${ROOT.replace(/[\\/]$/, '')}`, '--title', `TeamFlow bots${practice ? ' (practice)' : ''}`, '--command', command, '--keep-open', '--focus'];
  const { status, error } = spawnSync(process.platform === 'win32' ? 'orca.exe' : 'orca', args, { cwd: ROOT, encoding: 'utf8' });
  if (error || status !== 0) throw new Stop(`Orca did not open a terminal. Is Orca open, with this folder in it? You can also open a terminal there yourself and type: ${command}`);
  console.log('The relay starts in a terminal inside Orca, called "TeamFlow bots". Leave that terminal open.');
}

await main(async (args) => {
  const open = args[0] === '--open';
  const [option, ...more] = open ? args.slice(1) : args;
  if (more.length || (option !== undefined && option !== '--practice')) throw new Stop(USE);
  if (!exists('relay.env')) throw new Stop('The bot relay is not set up yet. First: node scripts/online/go-online.mjs --yes-go-online relay-on');
  if (open) return openInOrca(Boolean(option));
  // --locked: exactly the packages that were tested with this version.
  process.exitCode = await start('uv', ['run', '--quiet', '--locked', '--no-dev', '--project', join(ROOT, 'cli'), 'teamflow', 'bot-relay', '--env-file', join(TARGET.folder, 'relay.env'), ...(option ? [option] : [])]);
});

// Gives the owner's Orca bots a seat in the owner's own workspace, so that tickets can be assigned to them.
// It only makes the seats that are missing. Which bots: backend-nest/src/bot-relay/bots.ts.
//
//   node scripts/online/make-owner.mjs --list                    shows the accounts and who is the owner
//   node scripts/online/make-bots.mjs --plan --account <id>      shows what would be made; changes nothing
//   node scripts/online/make-bots.mjs --account <id>             makes it
import { Stop } from './lib/files.mjs';
import { main } from './lib/main.mjs';
import { buildApi } from './lib/parts.mjs';
import { ownerProgram } from './lib/prompt.mjs';
import { run } from './lib/run.mjs';

await main(async (args) => {
  const { command, options } = ownerProgram('make-bots', args);
  await buildApi();
  const { code } = await run(process.execPath, command, { ...options, show: true });
  if (code !== 0) throw new Stop('No seat was made; the line above says why.');
  if (args[0] === '--account') console.log('Next: node scripts/online/go-online.mjs --yes-go-online relay-on');
});

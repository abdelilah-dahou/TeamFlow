// Turns one account that registered on the site into the owner of TeamFlow. For an owner who is not at
// this computer; at this computer, owner-first-admin.cmd does the same.
//
//   node scripts/online/make-owner.mjs --list                  shows who has registered; changes nothing
//   node scripts/online/make-owner.mjs --account <id>          makes exactly this account the owner
//   node scripts/online/make-owner.mjs --account <id> --second-owner    although there is an owner already
//
// Anybody can register, so ask the owner which e-mail, workspace and time are theirs.
import { Stop } from './lib/files.mjs';
import { main } from './lib/main.mjs';
import { buildApi } from './lib/parts.mjs';
import { ownerProgram } from './lib/prompt.mjs';
import { run } from './lib/run.mjs';

await main(async (args) => {
  const { command, options, webAddress } = ownerProgram('make-owner', args);
  await buildApi();
  const { code } = await run(process.execPath, command, { ...options, show: true });
  if (code !== 0) throw new Stop('No account was changed; the line above says why.');
  if (args[0] === '--account') console.log(`They sign out and in again at ${webAddress}`);
});

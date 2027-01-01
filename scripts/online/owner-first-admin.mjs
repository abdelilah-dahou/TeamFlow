// The owner makes their own account, with a password only they know.
// Start it with a double click on owner-first-admin.cmd, after all parts of go-online.mjs have passed.
import { spawnSync } from 'node:child_process';
import { Stop } from './lib/files.mjs';
import { main } from './lib/main.mjs';
import { ownerProgram, prompt } from './lib/prompt.mjs';

await main(async (args) => {
  if (args.length) throw new Stop('Start this command without anything behind it. It asks for everything.');
  const { command, options, webAddress } = ownerProgram('first-admin');
  await prompt(); // Makes sure the commands are built.
  console.log('This makes your own TeamFlow account. Choose a new password of at least 8 characters.\n');
  const { status } = spawnSync(process.execPath, command, { ...options, stdio: 'inherit' });
  if (status !== 0) throw new Stop('No account was made. Start this command again.');
  console.log(`\nNow sign in at ${webAddress}`);
});

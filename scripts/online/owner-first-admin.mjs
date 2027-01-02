// The owner makes their own account, with a password only they know. Only where passwords are on: with
// PASSWORD_SIGN_IN=off they sign up on the site with Clerk, and make-owner.mjs makes that account the owner.
// Start it with a double click on owner-first-admin.cmd, after all parts of go-online.mjs have passed.
import { spawnSync } from 'node:child_process';
import { Stop } from './lib/files.mjs';
import { main } from './lib/main.mjs';
import { ownerProgram, prompt } from './lib/prompt.mjs';

await main(async (args) => {
  if (args.length) throw new Stop('Start this command without anything behind it. It asks for everything.');
  const { command, options, webAddress } = ownerProgram('first-admin');
  if (options.env.PASSWORD_SIGN_IN === 'off') throw new Stop(`Passwords are switched off. Sign up with Clerk at ${webAddress}, then tell us your e-mail address; make-owner.mjs makes that account the owner.`);
  await prompt(); // Makes sure the commands are built.
  console.log('This makes your own TeamFlow account. Choose a new password of at least 8 characters.\n');
  const { status } = spawnSync(process.execPath, command, { ...options, stdio: 'inherit' });
  if (status !== 0) throw new Stop('No account was made. Start this command again.');
  console.log(`\nNow sign in at ${webAddress}`);
});

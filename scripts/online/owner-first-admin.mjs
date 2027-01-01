// The owner makes their own account, with a password only they know.
// Start it with a double click on owner-first-admin.cmd, after all parts of go-online.mjs have passed.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { readMade, readSettings, requireRightDatabase, Stop } from './lib/files.mjs';
import { main } from './lib/main.mjs';
import { prompt } from './lib/prompt.mjs';
import { plainEnvironment, ROOT } from './lib/run.mjs';

await main(async (args) => {
  if (args.length) throw new Stop('Start this command without anything behind it. It asks for everything.');
  const made = readMade();
  if (!made.passed.access) throw new Stop('The tables are not ready yet. We have to finish going online first.');
  await prompt(); // Makes sure the commands are built.
  const env = { ...plainEnvironment(), ...requireRightDatabase(readSettings('owner.env')), AGENT_EMAIL_DOMAIN: readSettings('api.env').AGENT_EMAIL_DOMAIN };
  console.log('This makes your own TeamFlow account. Choose a new password of at least 8 characters.\n');
  const { status } = spawnSync(process.execPath, ['dist/setup/main.js', 'first-admin'], { cwd: join(ROOT, 'backend-nest'), env, stdio: 'inherit' });
  if (status !== 0) throw new Stop('No account was made. Start this command again.');
  console.log(`\nNow sign in at ${made.projects.web?.address}`);
});

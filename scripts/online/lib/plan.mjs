// What going online would make or change, and where. Only reads, and shows no secret.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CLAIMS, clerkState } from './clerk.mjs';
import { exists, readMade, RELAY_SETTINGS, SETTINGS } from './files.mjs';
import { lookForKey } from './key.mjs';
import { commit, existingProjects, missingLimits, PARTS, readSwitches } from './parts.mjs';
import { ROOT } from './run.mjs';
import { TARGET } from './target.mjs';
import { differences, teamId, wantedProject } from './vercel.mjs';

const say = (text = '') => console.log(text);

/** How a setting is sent, or why it is not. */
function settingNote(key, { secret, byOwner }, { keyNote, relayWorkspace }) {
  if (RELAY_SETTINGS.includes(key) && relayWorkspace === undefined) return 'not sent: the bot relay was never switched on';
  if (byOwner) return 'secret, NOT sent. Only the owner adds it on Vercel; it stays as it is';
  return (key === 'GEMINI_API_KEY' && keyNote) || `${secret ? 'secret' : 'not secret'}, Production only`;
}

async function planProjects(made, keyNote) {
  const team = await teamId();
  const found = await existingProjects(team, made);
  say(`\nVERCEL, team ${TARGET.team} (signed in)`);
  for (const [part, { name }] of Object.entries(TARGET.projects)) {
    const project = found[part];
    const wrong = project ? differences(project, part) : [];
    const exact = wrong.length ? `exists, would change ${wrong.join(', ')}` : 'exists, stays as it is';
    say(`  Project ${name}: ${project ? exact : 'would be made'}`);
    const { rootDirectory, nodeVersion, framework } = wantedProject(part);
    say(`    folder ${rootDirectory}, ${framework ?? 'no framework preset'}, Node ${nodeVersion}, region ${TARGET.region} (Paris)`);
    say('    Standard Protection, system variables available, not connected to GitHub');
    say(`    address: ${made.projects[part]?.address ?? `free, ends in .vercel.app. Vercel chooses it: ${name}.vercel.app may belong to somebody else`}`);
    for (const [key, setting] of Object.entries(SETTINGS[part])) say(`    setting ${key}: ${settingNote(key, setting, { keyNote, relayWorkspace: made.relayWorkspace })}`);
  }
  const missing = missingLimits();
  if (missing.length) say(`  This version of the app does not read ${missing.join(' and ')} yet, so agents cannot be switched on.`);
  say(`  AGENT_RUNS_ENABLED=${made.agentRuns}, AGENT_EMAIL_DOMAIN=${TARGET.agentEmailDomain}`);
  say(`  Bot relay: ${made.relayWorkspace ? `on, for workspace ${made.relayWorkspace}` : 'off'}`);
  say('  REGISTRATION_MODE=open, AI_ACCESS_MODE=approved, AGENT_MAX_RUNS_PER_DAY=50 for each workspace');
  say('  PASSWORD_SIGN_IN=off: Clerk is the only way to sign in');
}

async function planDatabase() {
  const migrations = readdirSync(join(ROOT, 'backend-nest/prisma/migrations'), { withFileTypes: true }).filter((entry) => entry.isDirectory());
  say(`\nSUPABASE, project ${TARGET.supabase.project}`);
  say(`  ${migrations.length} migrations of this version; those already applied are left out`);
  for (const { name } of migrations) say(`    ${name}`);
  say('  Nothing else is made, changed or removed there.');
}

async function planOwner(tryOut, keyState, clerk) {
  say('\nSTILL TO DO BY THE OWNER');
  const words = { OK: 'done ', WARN: 'later', FAIL: 'TO DO' };
  for (const { title, link, status, detail } of await readSwitches(tryOut)) {
    say(`  ${words[status]}  ${title}${detail && `\n           now: ${detail}`}${status === 'OK' ? '' : `\n           ${link}`}`);
  }
  if (tryOut) say('  "later" means: no condition for a private try-out, but it must be done before real users come.');
  if (keyState) say(`  ${keyState}  The Gemini key: owner-gemini-key.cmd here, or GEMINI_API_KEY on vercel.com, for Production`);
  say(`  ${clerk.key ? 'TO DO' : 'done '}  The publishable key of Clerk, in clerk.env${clerk.key ? `\n           now: ${clerk.key}` : ''}`);
  if (clerk.claimsUsed) say(`  check  The claims email, email_verified and name in Clerk's session token: ${CLAIMS}=on, so no secret key is needed.\n           Nobody can see from here whether they are there; the first sign-in shows it`);
  else say(`  ${clerk.secret ? 'TO DO' : 'done '}  The secret key of Clerk, on Vercel${clerk.secret ? `\n           now: ${clerk.secret}` : ''}`);
  say('  after  The owner account: they sign up on the site with Clerk, and we run make-owner.mjs, make-bots.mjs and relay-on');
}

/** Whether the owner has to add the key, and why it is not sent, if so. Without agents nobody needs one. */
async function planKey(agentRuns) {
  if ((await lookForKey()).typedThere) return [null, 'on Vercel already, stays as it is'];
  if (exists('gemini.env')) return [null, null];
  return agentRuns ? ['TO DO', null] : [null, 'not sent and not needed: the built-in agents are off'];
}

export async function plan({ tryOut }) {
  const made = readMade();
  const [keyState, keyNote] = await planKey(made.agentRuns);
  say('PLAN. Nothing is made or changed by this command.');
  say(`Version ${commit().slice(0, 12)} of this computer. Nothing is pushed to GitHub.`);
  await planProjects(made, keyNote);
  await planDatabase();
  say(`\nTHIS COMPUTER, folder ${TARGET.folder}`);
  for (const name of ['random.env', 'api.env', 'web.env', 'owner.env', 'made.json']) {
    say(`  ${name}: ${!exists(name) ? 'would be made' : name === 'random.env' ? 'stays as it is' : 'would be written again'}`);
  }
  if (made.relayWorkspace !== undefined) say(`  relay.env: ${exists('relay.env') ? 'stays as it is' : 'MISSING'}`);
  const needed = ['teamflow-db.env', 'supabase-ca.crt'].filter((name) => !existsSync(join(TARGET.secretsFolder, name)));
  say(`  Read only: ${TARGET.secretsFolder}${needed.length ? `. MISSING: ${needed.join(', ')}` : ''}`);
  say('\nORDER. It stops at the first problem.');
  PARTS.forEach(({ name, what }, index) => say(`  ${index + 1}. ${name.padEnd(9)} ${what}`));
  await planOwner(tryOut, keyState, await clerkState({ tryOut }));
}

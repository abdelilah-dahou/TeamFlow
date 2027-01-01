// What going online would make or change, and where. Only reads, and shows no secret.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { exists, readMade, SETTINGS } from './files.mjs';
import { commit, existingProjects, missingLimits, PARTS, readSwitches } from './parts.mjs';
import { ROOT } from './run.mjs';
import { TARGET } from './target.mjs';
import { differences, teamId, wantedProject } from './vercel.mjs';

const say = (text = '') => console.log(text);

async function planProjects(made) {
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
    for (const [key, { secret }] of Object.entries(SETTINGS[part])) say(`    setting ${key}: ${secret ? 'secret' : 'not secret'}, Production only`);
  }
  const missing = missingLimits();
  if (missing.length) say(`  This version of the app does not read ${missing.join(' and ')} yet, so agents cannot be switched on.`);
  say(`  AGENT_RUNS_ENABLED=${made.agentRuns}, AGENT_EMAIL_DOMAIN=${TARGET.agentEmailDomain}`);
  say('  REGISTRATION_MODE=open, AI_ACCESS_MODE=approved, AGENT_MAX_RUNS_PER_DAY=50 for each workspace');
}

async function planDatabase() {
  const migrations = readdirSync(join(ROOT, 'backend-nest/prisma/migrations'), { withFileTypes: true }).filter((entry) => entry.isDirectory());
  say(`\nSUPABASE, project ${TARGET.supabase.project}`);
  say(`  ${migrations.length} migrations of this version; those already applied are left out`);
  for (const { name } of migrations) say(`    ${name}`);
  say('  Nothing else is made, changed or removed there.');
}

async function planOwner(tryOut) {
  say('\nSTILL TO DO BY THE OWNER');
  const words = { OK: 'done ', WARN: 'later', FAIL: 'TO DO' };
  for (const { title, link, status, detail } of await readSwitches(tryOut)) {
    say(`  ${words[status]}  ${title}${status === 'OK' ? '' : `\n           now: ${detail}\n           ${link}`}`);
  }
  if (tryOut) say('  "later" means: no condition for a private try-out, but it must be done before real users come.');
  say(`  ${exists('gemini.env') ? 'done ' : 'TO DO'}  The Gemini key: owner-gemini-key.cmd`);
  say('  after  The first admin: owner-first-admin.cmd, when all parts have passed');
}

export async function plan({ tryOut }) {
  const made = readMade();
  say('PLAN. Nothing is made or changed by this command.');
  say(`Version ${commit().slice(0, 12)} of this computer. Nothing is pushed to GitHub.`);
  await planProjects(made);
  await planDatabase();
  say(`\nTHIS COMPUTER, folder ${TARGET.folder}`);
  for (const name of ['random.env', 'api.env', 'web.env', 'owner.env', 'made.json']) {
    say(`  ${name}: ${!exists(name) ? 'would be made' : name === 'random.env' ? 'stays as it is' : 'would be written again'}`);
  }
  const needed = ['teamflow-db.env', 'supabase-ca.crt'].filter((name) => !existsSync(join(TARGET.secretsFolder, name)));
  say(`  Read only: ${TARGET.secretsFolder}${needed.length ? `. MISSING: ${needed.join(', ')}` : ''}`);
  say('\nORDER. It stops at the first problem.');
  PARTS.forEach(({ name, what }, index) => say(`  ${index + 1}. ${name.padEnd(9)} ${what}`));
  await planOwner(tryOut);
}

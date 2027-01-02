// The parts of going online, in order. Each can run again without harm, and stops at the first problem.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { claimsInToken, findClerkSecret, lookForClerkSecret, publicClerkKey, requireClerkSecret } from './clerk.mjs';
import { buildSettings, exists, LIMITS, publishableKey, readMade, readSettings, requireInputs, requireRightDatabase, saveMade, Stop } from './files.mjs';
import { findKey, lookForKey, noteSentKey, tellAboutKey } from './key.mjs';
import { CHECKS, runCheck } from './outside.mjs';
import { plainEnvironment, ROOT, run, vercelEnvironment } from './run.mjs';
import { TARGET } from './target.mjs';
import { adjustProject, createProject, findProject, projectAddress, sendSettings, teamId, visibleValue } from './vercel.mjs';

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
export const commit = () => git('rev-parse', 'HEAD');
const API = join(ROOT, 'backend-nest');

export function requireCommitted() {
  if (git('status', '--porcelain', '--untracked-files=no')) throw new Stop('Some changes are not committed. Only committed files go online.');
}

/** The limits this version of the app does not read. Sending a setting that it ignores protects nobody. */
export function missingLimits() {
  const known = (name) => {
    try {
      return git('grep', '-l', '-w', name, 'HEAD', '--', 'backend-nest/src') !== '';
    } catch {
      return false; // git grep ends with an error when nothing matches.
    }
  };
  return LIMITS.filter((name) => !known(name));
}

/** Whether the owner has changed the two switches; asked from outside, without signing in. */
export function readSwitches(tryOut) {
  const { supabase, database } = TARGET;
  const target = {
    supabase: supabase.url,
    supabaseKey: publishableKey(),
    api: readMade().projects.api?.address,
    databases: [...new Set([database.ownerPort, database.appPort])].map((port) => ({ host: database.host, port })),
    databaseUser: `teamflow_app${database.userSuffix}`,
    tryOut,
  };
  const wanted = [
    { check: 'Supabase Data API off', title: 'Enable Data API: off', link: `${supabase.dashboard}/integrations/data_api/overview` },
    { check: 'Database refuses unencrypted connections', title: 'Enforce SSL on incoming connections: on', link: `${supabase.dashboard}/database/settings` },
  ];
  return Promise.all(wanted.map(async ({ check, title, link }) => {
    return { title, link, ...(await runCheck(CHECKS.find(({ name }) => name === check), target)) };
  }));
}

/** Before anything is made: the owner's own steps are done, and this computer has what it needs. */
async function owner({ tryOut, keyLater }) {
  for (const { title, link, status, detail } of await readSwitches(tryOut)) {
    if (/^(could not be checked|nothing is proven)/.test(detail)) {
      throw new Stop(`Supabase did not answer as expected (${detail}). If the project is paused, the owner clicks "Resume project" at ${TARGET.supabase.dashboard}`);
    }
    if (status === 'FAIL') throw new Stop(`The Supabase switch "${title}" is not right yet: ${detail}. The owner changes it at ${link}`);
    console.log(status === 'OK' ? `  ${title}: right${detail && `; ${detail}`}` : `  WARNING, ${title}: ${detail}. Before real users come: ${link}`);
  }
  const here = exists('gemini.env');
  requireInputs({ withoutKey: here || keyLater || (await lookForKey()).onVercel });
  console.log('  Database passwords and certificate: here');
  publicClerkKey({ tryOut });
  console.log('  Publishable key of Clerk: here');
  const secret = await lookForClerkSecret();
  const claims = claimsInToken();
  if (secret || claims) requireClerkSecret(secret ?? {}, claims);
  else console.log('  Secret key of Clerk: the owner adds it on Vercel after the part "projects" has made its place');
  console.log(`  Gemini key: ${here ? 'here' : 'not on this computer. Agents need it on Vercel, added there by the owner'}`);
}

/** True for the project this command made, also when it stopped just after asking Vercel for it. */
function isOurs(project, noted) {
  if (noted?.id) return noted.id === project.id;
  return Boolean(noted?.askedAt) && project.createdAt >= noted.askedAt - 60_000;
}

/** Stops before anything is made when a name is taken by a project that is not ours. */
export async function existingProjects(team, made) {
  const found = {};
  for (const [part, { name }] of Object.entries(TARGET.projects)) {
    const project = await findProject(team, name);
    if (project && !isOurs(project, made.projects[part])) throw new Stop(`The team already has a project ${name} that this command did not make. Nothing was changed.`);
    if (project?.link) throw new Stop(`${name} is connected to a Git repository. Disconnect it first: a push could go online by itself.`);
    found[part] = project;
  }
  return found;
}

async function projects() {
  const team = await teamId();
  const made = readMade();
  const found = await existingProjects(team, made);
  made.team = team;
  for (const [part, { name }] of Object.entries(TARGET.projects)) {
    let project = found[part];
    if (!project) {
      made.projects[part] = { name, askedAt: Date.now() };
      saveMade(made);
      project = await createProject(team, part);
    }
    made.projects[part] = { ...made.projects[part], name, id: project.id };
    saveMade(made);
    const changed = await adjustProject(team, project, part);
    made.projects[part].address = await projectAddress(team, project);
    saveMade(made);
    console.log(`  ${name}: ${found[part] ? 'exists' : 'made'}${changed.length ? `, set ${changed.join(', ')}` : ''}, address ${made.projects[part].address}`);
  }
}

/** The team and both projects as they are now, which must still be the ones this command made. */
async function ourProjects(made) {
  const team = await teamId();
  const found = await existingProjects(team, made);
  const missing = Object.keys(found).filter((part) => !found[part]);
  if (missing.length) throw new Stop(`${missing.map((part) => TARGET.projects[part].name).join(' and ')} is not on Vercel. Run the part "projects" first.`);
  return { team, found };
}

async function settings({ agentsChanged, keyLater, tryOut }) {
  const made = readMade();
  const { team, found } = await ourProjects(made);
  if (made.agentRuns && !agentsChanged && (await visibleValue(team, found.api, 'AGENT_RUNS_ENABLED')) === 'false') {
    throw new Stop('Somebody switched the agents off on Vercel. Say what you want first: agents-on or agents-off.');
  }
  const clerkKey = publicClerkKey({ tryOut });
  const clerkClaims = claimsInToken();
  requireClerkSecret(await findClerkSecret(team, found.api), clerkClaims);
  const key = await findKey(team, found.api);
  if (!key.send) requireInputs({ withoutKey: keyLater || key.onVercel });
  buildSettings(made, { sendKey: key.send, clerkKey, clerkClaims });
  for (const part of ['api', 'web']) {
    requireRightDatabase(readSettings(`${part}.env`));
    for (const { key, type } of await sendSettings(team, found[part], part, readSettings(`${part}.env`))) {
      console.log(`  ${TARGET.projects[part].name}: ${key} set (${type === 'sensitive' ? 'secret' : 'not secret'}, Production only)`);
    }
  }
  if (key.send) await noteSentKey(team, found.api);
  else tellAboutKey(key);
}

async function program(command, args, options, problem) {
  const { code } = await run(command, args, { show: true, ...options });
  if (code !== 0) throw new Stop(problem);
}

export async function buildApi() {
  if (!existsSync(join(API, 'node_modules'))) throw new Stop('The packages of the API are not installed. Run "npm ci --legacy-peer-deps" in backend-nest.');
  const { code } = await run('npm', ['run', '-s', 'build'], { cwd: API });
  if (code !== 0) throw new Stop('The API could not be built on this computer, so nothing was checked.');
}

async function check() {
  await buildApi();
  const sent = requireRightDatabase(readSettings('api.env'));
  const stored = !sent.GEMINI_API_KEY && (await lookForKey()).onVercel;
  const clerk = (await lookForClerkSecret())?.onVercel;
  const seen = { ...(stored ? { MODEL_KEY_ON_VERCEL: 'yes' } : {}), ...(clerk ? { CLERK_KEY_ON_VERCEL: 'yes' } : {}) };
  const env = { ...plainEnvironment(), ...sent, VERCEL: '1', ...seen };
  await program(process.execPath, ['dist/setup/main.js', 'check-config'], { cwd: API, env }, 'The settings are not right; the line with FAIL says which one.');
}

const withOwner = () => ({ cwd: API, env: { ...plainEnvironment(), ...requireRightDatabase(readSettings('owner.env')) } });
const migrate = () => program(process.execPath, ['scripts/db/migrate.mjs'], withOwner(), 'The tables could not be made. What was online stays as it was.');
const access = () => program(process.execPath, ['scripts/db/check-access.mjs'], withOwner(), 'The access rules of the database are not right, so nothing goes online.');

async function deploy(part) {
  const made = readMade();
  await ourProjects(made);
  const { WEB_URL, API_URL } = readSettings('owner.env');
  const env = {
    ...vercelEnvironment(), WEB_URL, API_URL, VERCEL_ORG_ID: made.team,
    VERCEL_API_PROJECT_ID: made.projects.api.id, VERCEL_WEB_PROJECT_ID: made.projects.web.id,
  };
  await program(process.execPath, ['scripts/online/deploy.mjs', part], { env }, `${TARGET.projects[part].name} did not go online; the lines above say why.`);
}

async function outside({ tryOut }) {
  const { DIRECT_URL: _, ...seen } = readSettings('owner.env');
  const env = { ...plainEnvironment(), ...seen, EXPECTED_VERSION: commit() };
  await program(process.execPath, ['scripts/online/check.mjs', ...(tryOut ? ['--private-try-out'] : [])], { env }, 'The check from outside found a problem. Invite nobody yet.');
}

export const PARTS = [
  { name: 'owner', what: 'look whether the owner did their steps: two Supabase switches, the keys', needs: [], run: owner },
  { name: 'projects', what: 'make both Vercel projects, or put their settings right', needs: ['owner'], run: projects },
  { name: 'settings', what: 'write the settings files and send them to Vercel', needs: ['projects'], run: settings },
  { name: 'check', what: 'check the settings the way Vercel will use them', needs: ['settings'], run: check },
  { name: 'migrate', what: 'make or change the tables', needs: ['check'], run: migrate },
  { name: 'access', what: 'check that no table is open to the internet', needs: ['migrate'], run: access },
  { name: 'api', what: 'put the API online', needs: ['access'], run: () => deploy('api') },
  { name: 'web', what: 'put the web app online', needs: ['api'], run: () => deploy('web') },
  { name: 'outside', what: 'check the result from outside', needs: ['web'], run: outside },
];

/** A part and every part that builds on it. */
function builtOn(name) {
  const names = new Set([name]);
  for (const part of PARTS) if (part.needs.some((need) => names.has(need))) names.add(part.name);
  return names;
}

/** Runs one part. What it needs must have passed for this same commit, and what builds on it counts no more. */
export async function runPart(part, options) {
  const version = commit();
  const made = readMade();
  const missing = part.needs.find((need) => made.passed[need] !== version);
  if (missing) throw new Stop(`The part "${missing}" has to pass first for this version.`);
  for (const name of builtOn(part.name)) delete made.passed[name];
  saveMade(made);
  await part.run(options);
  saveMade({ ...readMade(), passed: { ...readMade().passed, [part.name]: version } });
}

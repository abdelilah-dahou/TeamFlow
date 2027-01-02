// Talks to Vercel with the command line that is signed in on this computer. Bodies go through stdin.
import { randomBytes } from 'node:crypto';
import { SETTINGS, Stop } from './files.mjs';
import { clean, run, vercelEnvironment } from './run.mjs';
import { TARGET, VERCEL_CLI } from './target.mjs';

/** Vercel's own words, without the secrets that an answer can repeat. */
function reason({ stdout, stderr }) {
  const text = `${stdout}\n${stderr}`;
  const message = /"message"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text)?.[1] ?? text.split('\n').find((line) => line.trim()) ?? 'no answer';
  return clean(message).trim().slice(0, 200);
}

let program;

/** npx takes many seconds to start, so it is asked once where the pinned version is. */
async function vercelProgram() {
  if (program) return program;
  const script = 'scripts/online/lib/where-is-vercel.mjs';
  const { stdout } = await run('npx', ['--yes', '--package', VERCEL_CLI, 'node', script, VERCEL_CLI.split('@')[1]], { env: vercelEnvironment() });
  program = stdout.trim().split('\n').at(-1).trim();
  if (!program.endsWith('.js') && !program.endsWith('.mjs')) throw new Stop(`The Vercel command line (${VERCEL_CLI}) could not be started. Is this computer online?`);
  return program;
}

async function call(path, { method = 'GET', query = {}, body, extra = [] } = {}) {
  const args = [await vercelProgram(), 'api', path, '-X', method, '--raw', ...extra];
  for (const [name, value] of Object.entries(query)) args.push('-q', `${name}=${value}`);
  if (body) args.push('--input', '-');
  return run(process.execPath, args, { env: vercelEnvironment(), input: body && JSON.stringify(body) });
}

async function ask(path, options) {
  const answer = await call(path, options);
  if (answer.code !== 0) throw new Stop(`Vercel refused: ${reason(answer)}`);
  try {
    return JSON.parse(answer.stdout);
  } catch {
    throw new Stop('Vercel gave an answer this command does not understand.');
  }
}

/** The team's id. Stops unless this computer is signed in to the one right team. */
export async function teamId() {
  const { teams } = await ask('/v2/teams', { query: { limit: 100 } });
  const team = teams?.find(({ slug }) => slug === TARGET.team);
  if (!team) throw new Stop(`This computer is not signed in to the Vercel team ${TARGET.team}.`);
  return team.id;
}

/** The project with exactly this name in the team, or undefined. */
export async function findProject(team, name) {
  if (!Object.values(TARGET.projects).some((project) => project.name === name)) throw new Stop(`${name} is not a project of TeamFlow.`);
  const { projects } = await ask('/v10/projects', { query: { teamId: team, search: name, limit: 100 } });
  if (!Array.isArray(projects)) throw new Stop('Vercel did not list the projects.');
  const project = projects.find((item) => item.name === name);
  if (project && project.accountId !== team) throw new Stop(`${name} belongs to another team.`);
  return project;
}

/** How a project must be set. Standard Protection closes every address but the public one. */
export const wantedProject = (part) => ({
  rootDirectory: TARGET.projects[part].rootDirectory,
  framework: TARGET.projects[part].framework,
  nodeVersion: TARGET.nodeVersion,
  autoExposeSystemEnvs: true,
  gitForkProtection: true,
  sourceFilesOutsideRootDirectory: false,
  ssoProtection: { deploymentType: 'all_except_custom_domains' },
  resourceConfig: { functionDefaultRegions: [TARGET.region] },
});

/** Names of the settings that are not as wanted. */
export function differences(project, part) {
  const same = {
    ssoProtection: (value) => value?.deploymentType === 'all_except_custom_domains',
    resourceConfig: (value) => value?.functionDefaultRegions?.join() === TARGET.region,
  };
  return Object.entries(wantedProject(part))
    .filter(([name, wanted]) => !(same[name] ?? ((value) => (value ?? null) === wanted))(project[name]))
    .map(([name]) => name);
}

export const createProject = (team, part) => {
  const { name, rootDirectory, framework } = TARGET.projects[part];
  return ask('/v11/projects', { method: 'POST', query: { teamId: team }, body: { name, rootDirectory, framework } });
};

/** Puts right what differs, reads the project again and stops if it is still not as wanted. */
export async function adjustProject(team, project, part) {
  const wrong = differences(project, part);
  if (!wrong.length) return [];
  const wanted = wantedProject(part);
  const body = Object.fromEntries(wrong.map((name) => [name, wanted[name]]));
  await ask(`/v9/projects/${project.id}`, { method: 'PATCH', query: { teamId: team }, body });
  const left = differences(await ask(`/v9/projects/${project.id}`, { query: { teamId: team } }), part);
  if (left.length) throw new Stop(`Vercel did not keep these settings of ${project.name}: ${left.join(', ')}.`);
  return wrong;
}

/** The free public address. Vercel gives one with the project; if it did not, this asks for one. */
export async function projectAddress(team, project) {
  const path = `/projects/${project.id}/domains`;
  const query = { teamId: team };
  const free = async () => {
    const { domains = [] } = await ask(`/v9${path}`, { query });
    return domains.find(({ name, redirect, gitBranch }) => name.endsWith('.vercel.app') && !redirect && !gitBranch);
  };
  let domain = await free();
  if (!domain) {
    await ask(`/v10${path}`, { method: 'POST', query, body: { name: `${project.name}-${randomBytes(3).toString('hex')}.vercel.app` } });
    domain = await free();
  }
  if (!domain) throw new Stop(`Vercel gave ${project.name} no free address.`);
  return `https://${domain.name}`;
}

const listSettings = async (team, project) => {
  const { envs } = await ask(`/v10/projects/${project.id}/env`, { query: { teamId: team } });
  if (!Array.isArray(envs)) throw new Stop('Vercel did not list the settings.');
  // What a secret says is dropped at once, also when somebody saved it in a way that can be read.
  return envs.map(({ value, ...env }) => (SETTINGS.api[env.key]?.secret ? env : { ...env, value }));
};
const places = ({ target }) => [target].flat();

const typeOf = ({ secret }) => (secret ? 'sensitive' : 'plain');

/** These open the database to the app, switch off a protection, or let others say who signed in. */
const NEVER = ['DIRECT_URL', 'ALLOW_MOCK_BILLING', 'OUTBOUND_ALLOW_PRIVATE_HOSTS', 'ENABLE_API_DOCS', 'AGENT_ALLOW_PLATFORM_GITHUB_TOKEN', 'LLM_FIXTURE_DIR', 'SEO_LOCAL_TARGET_REWRITES', 'TRUST_PROXY', 'CLERK_ISSUER', 'CLERK_API_URL'];
/** The web app works without it, and anything there could end up in a page. */
const NEVER_IN_WEB = ['CLERK_SECRET_KEY'];

function settingsProblem(part, envs) {
  const forbidden = envs.find(({ key }) => NEVER.includes(key) || (part === 'web' && NEVER_IN_WEB.includes(key)));
  if (forbidden) return `${forbidden.key} is set on Vercel${NEVER.includes(forbidden.key) ? '' : ` in ${TARGET.projects[part].name}`} and must never be there. Remove it first.`;
  const open = envs.find(({ key, target }) => key in SETTINGS[part] && places({ target }).join() !== 'production');
  return open ? `${open.key} on Vercel is not for Production only. Remove it there first.` : null;
}

/** One setting as Vercel lists it for Production, or undefined. */
export async function storedForProduction(team, project, key) {
  return (await listSettings(team, project)).find((env) => env.key === key && places(env).includes('production'));
}

/** Sends the settings there are values for, for Production only, and checks that they arrived that way. Others stay as they are. */
export async function sendSettings(team, project, part, values) {
  const before = settingsProblem(part, await listSettings(team, project));
  if (before) throw new Stop(before);
  const body = Object.entries(SETTINGS[part]).filter(([key]) => key in values).map(([key, setting]) => ({ key, value: values[key], type: typeOf(setting), target: ['production'] }));
  // One by one: this command line breaks a list given through stdin.
  for (const setting of body) {
    const { failed = [] } = await ask(`/v10/projects/${project.id}/env`, { method: 'POST', query: { teamId: team, upsert: 'true' }, body: setting });
    if (failed.length) throw new Stop(`Vercel did not take ${setting.key} for ${project.name}.`);
  }
  const after = await listSettings(team, project);
  const wrong = body.filter(({ key, type }) => !after.some((env) => env.key === key && env.type === type)).map(({ key }) => key);
  const problem = wrong.length ? `On Vercel, ${wrong.join(', ')} did not arrive, or a secret can still be read there.` : settingsProblem(part, after);
  if (problem) throw new Stop(problem);
  return body.map(({ key, type }) => ({ key, type }));
}

/** What a setting that is no secret says on Vercel now. */
export async function visibleValue(team, project, key) {
  return (await listSettings(team, project)).find((env) => env.key === key && env.type === 'plain')?.value;
}

/** The command line reports an error even when Vercel removed the project, so the list decides. */
export async function removeProject(team, project) {
  const path = `/v9/projects/${project.id}`;
  const answer = await call(path, { method: 'DELETE', query: { teamId: team }, extra: ['--confirm-name', path] });
  if (await findProject(team, project.name)) throw new Stop(`${project.name} was not removed: ${reason(answer)}`);
}

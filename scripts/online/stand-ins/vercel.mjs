// A Vercel that only exists in a file, for the tests: it understands the calls of lib/vercel.mjs.
// state.json holds the projects and settings; "plant" in it makes one thing go wrong.
import { readFileSync, writeFileSync } from 'node:fs';

const [file, ...args] = process.argv.slice(2);
const state = JSON.parse(readFileSync(file, 'utf8'));
const { plant = {} } = state;
const answer = (body) => {
  writeFileSync(file, JSON.stringify(state));
  console.log(JSON.stringify(body));
  process.exit(0);
};
const refuse = (message) => {
  writeFileSync(file, JSON.stringify(state));
  console.error(`Error: ${message}`);
  process.exit(1);
};

const command = args[args.indexOf('api') + 1];
const option = (name) => args[args.indexOf(name) + 1];
const query = Object.fromEntries(args.flatMap((value, index) => (value === '-q' ? [args[index + 1].split(/=(.*)/s).slice(0, 2)] : [])));
const input = args.includes('--input') ? readFileSync(0, 'utf8') : '';
const body = input ? JSON.parse(input) : undefined;
const method = option('-X');
state.calls.push({ args, method, path: command });

if (plant.refuse && command.includes(plant.refuse) && (!plant.method || plant.method === method)) refuse(`it broke, and repeated ${input || 'nothing'}`);
if (command === '/v2/teams') answer({ teams: [{ id: 'team_invented', slug: plant.otherTeam ? 'somebody-else' : 'asta-builds-projects' }] });
if (query.teamId !== 'team_invented') refuse('no team given');

const publicView = ({ envs: _envs, domains: _domains, ...project }) => project;
if (command === '/v10/projects') answer({ projects: state.projects.filter(({ name }) => name.includes(query.search)).map(publicView) });
if (command === '/v11/projects') {
  const id = `prj_${state.projects.length + 1}`;
  const domains = plant.noAddress ? [] : [{ name: `${body.name}-invented.vercel.app`, redirect: null, gitBranch: null }];
  // The owner's own step on vercel.com, done as soon as there is a place for it.
  const envs = body.name === 'teamflow-api' && !plant.noClerkKey ? [{ key: 'CLERK_SECRET_KEY', type: 'sensitive', target: ['production'], updatedAt: 0 }] : [];
  state.projects.push({ id, accountId: 'team_invented', createdAt: Date.now(), nodeVersion: '26.x', autoExposeSystemEnvs: true, ...body, envs, domains });
  if (plant.breakAfterCreate) refuse('the line was cut');
  answer(publicView(state.projects.at(-1)));
}
const [, id, rest = ''] = /^\/v\d+\/projects\/([^/]+)(\/.*)?$/.exec(command);
const project = state.projects.find((item) => item.id === id);
if (!project) refuse('Project not found.');
if (rest === '/domains') {
  if (method === 'POST') project.domains.push({ name: body.name, redirect: null, gitBranch: null });
  answer({ domains: project.domains });
}
if (rest === '/env') {
  // The real command line sends "[object Object]" instead of a list.
  if (Array.isArray(body)) refuse('fetch failed');
  if (body && body.key !== plant.loses) {
    const item = body;
    const kept = { key: item.key, type: plant.readable === item.key ? 'plain' : item.type, target: item.target, updatedAt: state.calls.length };
    project.envs = [...project.envs.filter(({ key }) => key !== item.key), kept.type === 'plain' ? { ...kept, value: item.value } : kept];
  }
  answer(body ? { created: body, failed: [] } : { envs: project.envs });
}
if (method === 'PATCH') {
  const { [plant.ignores]: _ignored, ...changes } = body;
  Object.assign(project, changes);
}
if (method === 'DELETE') {
  if (!args.includes('--confirm-name')) refuse('approval is needed');
  state.projects = state.projects.filter((item) => item !== project);
  // As the real command line does: the project is gone, but an empty answer is called an error.
  refuse('An unexpected error occurred in api: SyntaxError: Unexpected end of JSON input');
}
answer(publicView(project));

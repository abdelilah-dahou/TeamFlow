// The command that does everything, against an invented Vercel, Supabase and owner. Every part gets a
// planted failure, and no output or argument may hold a secret.
//   node --test "scripts/online/*.test.mjs"
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttp } from 'node:http';
import { createServer as createTcp } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';

const here = fileURLToPath(new URL('.', import.meta.url));
const box = mkdtempSync(join(tmpdir(), 'teamflow-go-online-test-'));
const repo = join(box, 'repo');
const online = join(box, 'online');
const secrets = join(box, 'secrets');
const stateFile = join(box, 'vercel.json');
const plantFile = join(box, 'plant.json');
const OWNER_PASSWORD = 'Invented/owner:word@1';
const APP_PASSWORD = 'Invented app word+2';
const MODEL_KEY = 'invented-model-key-0123456789-abcdef';
/** Invented; the address in it is reserved for examples. */
const clerkKey = (kind = 'test', host = 'clerk.example.com') => `pk_${kind}_${Buffer.from(`${host}$`).toString('base64')}`;
const CLERK_KEY = clerkKey();
const DONE = ['owner', 'projects', 'settings', 'check', 'migrate', 'access', 'api', 'web', 'outside'];

const servers = {};
/** The two switches of the invented Supabase. */
const supabase = { dataApi: 'off', encryptedOnly: true };
let everything = '';

const write = (path, text) => writeFileSync(path, text);
const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'core.hooksPath=none', ...args], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const state = () => JSON.parse(readFileSync(stateFile, 'utf8'));
const plantInVercel = (plant) => write(stateFile, JSON.stringify({ ...state(), plant }));
const made = () => JSON.parse(readFileSync(join(online, 'made.json'), 'utf8'));
const settings = (name) => parseEnv(readFileSync(join(online, name), 'utf8'));

function start(script, args = [], env = {}) {
  const path = Object.keys(process.env).find((name) => name.toUpperCase() === 'PATH');
  const all = { ...process.env, [path]: join(box, 'bin') + delimiter + process.env[path], ...env };
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(repo, 'scripts/online', script), ...args], { cwd: box, env: all });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (output += data));
    child.on('close', (code) => {
      everything += output;
      resolve({ code, output });
    });
  });
}
/** Development keys of Clerk are only for a private try-out, so that is the usual way here. */
const go = (parts = [], env = {}) => start('go-online.mjs', ['--yes-go-online', '--private-try-out', ...parts], env);
const goForReal = (parts = []) => start('go-online.mjs', ['--yes-go-online', ...parts]);

/** A program of the repository that notes which settings it got, and repeats its secrets on purpose. */
const pretend = (name) => `
  import { existsSync, readFileSync, writeFileSync } from 'node:fs';
  const { DATABASE_URL = '', DIRECT_URL = '', VERCEL = '', STRIPE_SECRET_KEY = '', VERCEL_TOKEN = '', MODEL_KEY_ON_VERCEL = '', CLERK_KEY_ON_VERCEL = '', PASSWORD_SIGN_IN = '', CLERK_PUBLISHABLE_KEY = '', CLERK_SECRET_KEY = '', CLERK_SESSION_CLAIMS = '' } = process.env;
  const name = ${JSON.stringify(name)} + (process.argv[2] && !process.argv[2].startsWith('--') ? '-' + process.argv[2] : '');
  const log = ${JSON.stringify(join(box, 'programs.json'))};
  const before = existsSync(log) ? JSON.parse(readFileSync(log, 'utf8')) : [];
  writeFileSync(log, JSON.stringify([...before, { name, args: process.argv.slice(3), MODEL_KEY_ON_VERCEL, CLERK_KEY_ON_VERCEL, PASSWORD_SIGN_IN, CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY, CLERK_SESSION_CLAIMS, has: { DATABASE_URL: !!DATABASE_URL, DIRECT_URL: !!DIRECT_URL, VERCEL, STRIPE_SECRET_KEY, VERCEL_TOKEN } }]));
  console.log(name + ' says ' + DATABASE_URL + ' ' + DIRECT_URL + ' ' + process.env.JWT_SECRET);
  console.error(${JSON.stringify(OWNER_PASSWORD)});
  process.exit(JSON.parse(readFileSync(${JSON.stringify(plantFile)}, 'utf8')).fails === name ? 1 : 0);`;
const programs = () => (existsSync(join(box, 'programs.json')) ? JSON.parse(readFileSync(join(box, 'programs.json'), 'utf8')) : []);

function inventRepository(port, databasePort) {
  cpSync(here, join(repo, 'scripts/online'), { recursive: true });
  const target = join(repo, 'scripts/online/lib/target.mjs');
  const changed = readFileSync(target, 'utf8')
    .replace('https://${SUPABASE_PROJECT}.supabase.co', `http://127.0.0.1:${port}`)
    .replace("host: 'aws-0-eu-west-3.pooler.supabase.com', ownerPort: 5432, appPort: 6543", `host: '127.0.0.1', ownerPort: ${databasePort}, appPort: ${databasePort}`)
    .replace("join(homedir(), '.teamflow-secrets')", JSON.stringify(secrets))
    .replace("join(homedir(), '.teamflow-online')", JSON.stringify(online));
  assert.ok(!changed.includes('homedir()') && !changed.includes('pooler.supabase.com'), 'the tests must never reach the real places');
  write(target, changed);
  const outside = join(repo, 'scripts/online/lib/outside.mjs');
  write(outside, readFileSync(outside, 'utf8').replace('PAUSE_MS = 2000', 'PAUSE_MS = 5'));
  for (const folder of ['backend-nest/node_modules', 'backend-nest/dist/setup', 'backend-nest/scripts/db', 'backend-nest/prisma/migrations/1_first']) mkdirSync(join(repo, folder), { recursive: true });
  write(join(repo, 'backend-nest/prisma/schema.prisma'), '@@map("accounts_user")');
  mkdirSync(join(repo, 'backend-nest/src'));
  write(join(repo, 'backend-nest/src/limits.ts'), 'AI_ACCESS_MODE AGENT_MAX_RUNS_PER_DAY');
  write(join(repo, 'backend-nest/package.json'), '{"type":"module"}');
  write(join(repo, 'backend-nest/dist/setup/main.js'), pretend('setup'));
  write(join(repo, 'backend-nest/scripts/db/migrate.mjs'), pretend('migrate'));
  write(join(repo, 'backend-nest/scripts/db/check-access.mjs'), pretend('access'));
  write(join(repo, 'scripts/online/deploy.mjs'), pretend('deploy'));
  write(join(repo, 'scripts/online/check.mjs'), pretend('outside'));
  // The answers somebody would type, from a variable.
  write(join(repo, 'backend-nest/dist/setup/terminal.js'), `
    const answers = JSON.parse(process.env.ANSWERS ?? '[]');
    const next = async (question) => { console.log(question); return answers.shift(); };
    export const terminal = { ask: next, askHidden: next };
    export const confirmed = async (_, question) => (await next(question)) === 'yes';
    export const closeTerminal = () => {};`);
  git('init', '-q');
  git('add', '-f', '.');
  git('commit', '-qm', 'first');
}

function inventPrograms() {
  const bin = join(box, 'bin');
  mkdirSync(bin);
  const call = { npx: [join(box, 'npx.mjs')], npm: [join(box, 'npm.mjs')] };
  // npx is only asked where the command line is; this answers with the stand-in.
  const standIn = join(box, 'vercel-cli.mjs');
  write(standIn, `process.argv.splice(2, 0, ${JSON.stringify(stateFile)}); await import(${JSON.stringify(pathToFileURL(join(here, 'stand-ins/vercel.mjs')).href)});`);
  write(join(box, 'npx.mjs'), `console.log(process.argv.includes('vercel@69.12.0') ? ${JSON.stringify(standIn)} : 'another version');`);
  write(join(box, 'npm.mjs'), `import { readFileSync } from 'node:fs'; process.exit(JSON.parse(readFileSync(${JSON.stringify(plantFile)}, 'utf8')).fails === 'build' ? 1 : 0);`);
  for (const [name, args] of Object.entries(call)) {
    const quoted = [process.execPath, ...args].map((part) => `"${part}"`).join(' ');
    writeFileSync(join(bin, name), `#!/bin/sh\nexec ${quoted} "$@"\n`, { mode: 0o755 });
    write(join(bin, `${name}.cmd`), `@${quoted} %*\r\n`);
  }
}

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
function postgresRefusal() {
  const fields = Buffer.from('SFATAL\0CESSLREQUIRED\0MSSL connection is required\0\0');
  const head = Buffer.from([0x45, 0, 0, 0, 0]);
  head.writeInt32BE(fields.length + 4, 1);
  return Buffer.concat([head, fields]);
}

before(async () => {
  const answers = { off: [406, '{"code":"PGRST106"}'], closed: [401, '{"code":"42501"}'], open: [200, '[]'], paused: [540, ''], reads: [503, '{"code":"PGRST002"}'] };
  servers.http = createHttp(({ url }, res) => {
    const [status, text] = url === '/api/health' ? [200, '{"database":"connected"}'] : answers[supabase.dataApi];
    res.writeHead(status).end(text);
  });
  servers.postgres = createTcp((socket) => {
    socket.on('error', () => {});
    const answer = () => (supabase.encryptedOnly ? postgresRefusal() : Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 10]));
    socket.once('data', (data) => socket.write(data.readInt32BE(4) === 80877103 ? 'S' : answer()));
  });
  mkdirSync(secrets);
  inventPrograms();
  inventRepository(await listen(servers.http), await listen(servers.postgres));
});
beforeEach(() => {
  Object.assign(supabase, { dataApi: 'off', encryptedOnly: true });
  for (const path of [online, join(box, 'programs.json')]) rmSync(path, { recursive: true, force: true });
  mkdirSync(online);
  write(join(online, 'public.env'), 'SUPABASE_PUBLISHABLE_KEY=invented-public\n');
  write(join(online, 'clerk.env'), `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${CLERK_KEY}\n`);
  write(join(online, 'gemini.env'), `GEMINI_API_KEY=${MODEL_KEY}\n`);
  write(join(secrets, 'teamflow-db.env'), `TEAMFLOW_OWNER_PASSWORD=${OWNER_PASSWORD}\nTEAMFLOW_APP_PASSWORD=${APP_PASSWORD}\n`);
  write(join(secrets, 'supabase-ca.crt'), '-----BEGIN CERTIFICATE-----\nSU5WRU5URUQ=\n-----END CERTIFICATE-----\n');
  write(stateFile, JSON.stringify({ projects: [], calls: [] }));
  write(plantFile, '{}');
});
after(() => {
  servers.http.close();
  servers.postgres.close();
  rmSync(box, { recursive: true, force: true });
});

test('the whole way: makes both projects, sends every setting, and runs the parts in order', async () => {
  const { code, output } = await go([], { STRIPE_SECRET_KEY: 'left-in-the-terminal', VERCEL_TOKEN: 'left-in-the-terminal' });
  assert.equal(code, 0, output);
  assert.deepEqual([...output.matchAll(/^(\w+): passed$/gm)].map(([, name]) => name), DONE);
  assert.deepEqual(programs().map(({ name }) => name), ['setup-check-config', 'migrate', 'access', 'deploy-api', 'deploy-web', 'outside']);
  for (const { name, has } of programs()) {
    assert.deepEqual([has.STRIPE_SECRET_KEY, has.VERCEL_TOKEN].filter((_, index) => index || !name.startsWith('deploy')).join(''), '', name);
    assert.equal(has.DIRECT_URL, ['migrate', 'access'].includes(name), `${name} and the strongest password`);
  }
  assert.match(output, /^Done: .* The web address is https:\/\/teamflow-invented\.vercel\.app$/m);
  const [api, web] = state().projects;
  assert.deepEqual([api.rootDirectory, web.rootDirectory, api.nodeVersion, web.framework], ['backend-nest', 'frontend', '22.x', 'nextjs']);
  assert.deepEqual([api.ssoProtection, api.resourceConfig], [{ deploymentType: 'all_except_custom_domains' }, { functionDefaultRegions: ['cdg1'] }]);
  for (const { key, type, target } of [...api.envs, ...web.envs]) {
    assert.deepEqual(target, ['production'], key);
    assert.equal(type, /SECRET|KEY|DATABASE_URL/.test(key) && !key.endsWith('PUBLISHABLE_KEY') ? 'sensitive' : 'plain', key);
  }
  assert.ok(!api.envs.some(({ key }) => key === 'DIRECT_URL'));
  const { DATABASE_URL, CORS_ALLOWED_ORIGINS, AGENT_RUNS_ENABLED } = settings('api.env');
  assert.equal(decodeURIComponent(new URL(DATABASE_URL).password), APP_PASSWORD);
  assert.deepEqual([CORS_ALLOWED_ORIGINS, AGENT_RUNS_ENABLED], ['https://teamflow-invented.vercel.app', 'false']);
  assert.equal(decodeURIComponent(new URL(settings('owner.env').DIRECT_URL).password), OWNER_PASSWORD);
});

test('a private try-out goes on with open switches and warns, but stops when data can be read', async () => {
  Object.assign(supabase, { dataApi: 'closed', encryptedOnly: false });
  assert.match((await goForReal()).output, /STOPPED: The Supabase switch/);
  const { code, output } = await go();
  assert.equal(code, 0, output);
  assert.equal([...output.matchAll(/WARNING, .*Before real users come: http/g)].length, 2);
  assert.match((await start('go-online.mjs', ['--plan', '--private-try-out'])).output, /later {2}Enable Data API: off/);
  supabase.dataApi = 'open';
  const stopped = await go();
  assert.equal(stopped.code, 1);
  assert.match(stopped.output, /accounts_user can be READ by anyone/);
});

test('the Data API that reads nothing at all: right once the API online shows that the database is well', async () => {
  supabase.dataApi = 'reads';
  const first = await go(['owner']);
  assert.match(first.output, /STOPPED: Supabase did not answer as expected.*no API of TeamFlow is online yet/);
  const api = { address: `http://127.0.0.1:${servers.http.address().port}` };
  write(join(online, 'made.json'), JSON.stringify({ projects: { api }, passed: {}, agentRuns: false }));
  const { code, output } = await go(['owner']);
  assert.equal(code, 0, output);
  assert.match(output, /Enable Data API: off: right; it answered 503 \(PGRST002\) 6 times/);
});

test('a second run keeps the projects and the secrets', async () => {
  await go();
  const first = [readFileSync(join(online, 'random.env'), 'utf8'), readFileSync(join(online, 'api.env'), 'utf8')];
  const { code, output } = await go();
  assert.equal(code, 0, output);
  assert.match(output, /teamflow-api: exists, address/);
  assert.equal(state().projects.length, 2);
  assert.deepEqual([readFileSync(join(online, 'random.env'), 'utf8'), readFileSync(join(online, 'api.env'), 'utf8')], first);
});

test('the plan and a start without the approval make nothing', async () => {
  rmSync(join(online, 'gemini.env'));
  const plan = await start('go-online.mjs', ['--plan']);
  assert.equal(plan.code, 0, plan.output);
  for (const wanted of [/Project teamflow-api: would be made/, /DATABASE_URL: secret, Production only/, /1_first/, /TO DO {2}The Gemini key/, /setting CLERK_SECRET_KEY: secret, NOT sent/, /PASSWORD_SIGN_IN=off/, /TO DO {2}The publishable key of Clerk.*\n.*--private-try-out/, /TO DO {2}The secret key of Clerk.*\n.*https:\/\/vercel\.com\/asta-builds-projects\/teamflow-api\//]) assert.match(plan.output, wanted);
  for (const args of [[], ['api'], ['--yes'], ['--plan', '--yes-go-online'], ['--yes-go-online', 'everything'], ['--yes-go-online', '--keys-later'], ['--yes-go-online', 'api', '--key-later']]) {
    const { code, output } = await start('go-online.mjs', args);
    assert.equal(code, 1);
    assert.match(output, /Nothing was done/);
  }
  assert.match((await start('go-online.mjs', ['--plan', '--private-try-out'])).output, /done {3}The publishable key of Clerk/);
  assert.deepEqual(readdirSync(online).sort(), ['clerk.env', 'public.env']);
  assert.ok(state().calls.every(({ method }) => method === 'GET'));
  assert.deepEqual(programs(), []);
});

const CLERK_SECRET = `sk_test_${'inventedClerkSecret'.repeat(2)}`;
const saveClerk = (key, more = '') => write(join(online, 'clerk.env'), `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${key}\n${more}`);
/** Each stops at its part, says why, and nothing after it happens. */
const PLANTED = [
  { title: 'Data API still on', part: 'owner', forReal: true, plant: () => (supabase.dataApi = 'closed'), says: /Enable Data API: off.*The owner changes it at https/ },
  { title: 'unencrypted connections allowed', part: 'owner', forReal: true, plant: () => (supabase.encryptedOnly = false), says: /Enforce SSL/ },
  { title: 'Supabase paused', part: 'owner', plant: () => (supabase.dataApi = 'paused'), says: /did not answer as expected.*Resume project/ },
  { title: 'no Gemini key', part: 'owner', plant: () => rmSync(join(online, 'gemini.env')), says: /Gemini key is missing/ },
  { title: 'no publishable key', part: 'owner', plant: () => rmSync(join(online, 'public.env')), says: /needs SUPABASE_PUBLISHABLE_KEY/ },
  { title: 'no database password', part: 'owner', plant: () => write(join(secrets, 'teamflow-db.env'), 'TEAMFLOW_OWNER_PASSWORD=\n'), says: /PASSWORD is missing/ },
  { title: 'no certificate', part: 'owner', plant: () => rmSync(join(secrets, 'supabase-ca.crt')), says: /supabase-ca\.crt is missing/ },
  { title: 'development keys of Clerk, but not as a try-out', part: 'owner', forReal: true, plant: () => {}, says: /development key \(pk_test_\).*--private-try-out/ },
  { title: 'production keys of Clerk on a vercel.app address', part: 'owner', plant: () => saveClerk(clerkKey('live')), says: /production key \(pk_live_\).*vercel\.app.*domain of your own/ },
  { title: 'no clerk.env', part: 'owner', plant: () => rmSync(join(online, 'clerk.env')), says: /clerk\.env in .* needs NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY/ },
  ...['', 'pk_test_', CLERK_KEY.slice(0, -6), `${CLERK_KEY}x`, clerkKey('test', 'x; script-src *'), 'pk_other_abc'].map((key, index) => (
    { title: `a publishable key that is not whole (${index + 1})`, part: 'owner', plant: () => saveClerk(key), says: /clerk\.env in .* needs NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY/ })),
  { title: 'the secret key of Clerk in the place of the public one', part: 'owner', plant: () => saveClerk(CLERK_SECRET), says: /clerk\.env holds a secret key.*only on Vercel/ },
  { title: 'the secret key of Clerk beside the public one', part: 'owner', plant: () => saveClerk(CLERK_KEY, `CLERK_SECRET_KEY=${CLERK_SECRET}\n`), says: /clerk\.env holds a secret key/ },
  { title: 'no secret key of Clerk on Vercel', part: 'settings', plant: () => plantInVercel({ noClerkKey: true }), says: /secret key of Clerk is missing on Vercel.*CLERK_SECRET_KEY.*https:\/\/vercel\.com\/asta-builds-projects\/teamflow-api\/settings/ },
  { title: 'no secret key of Clerk, and the claims switched off', part: 'settings', plant: () => (saveClerk(CLERK_KEY, 'CLERK_SESSION_CLAIMS=off\n'), plantInVercel({ noClerkKey: true })), says: /secret key of Clerk is missing on Vercel.*CLERK_SESSION_CLAIMS=on/ },
  { title: 'a mistyped word about the claims', part: 'owner', plant: () => saveClerk(CLERK_KEY, 'CLERK_SESSION_CLAIMS=yes\n'), says: /CLERK_SESSION_CLAIMS in clerk\.env must be "on" or "off"/ },
  { title: 'another Vercel team', part: 'projects', plant: () => plantInVercel({ otherTeam: true }), says: /not signed in to the Vercel team asta-builds-projects/ },
  { title: 'a stranger\'s project with our name', part: 'projects', plant: () => write(stateFile, JSON.stringify({ calls: [], projects: [{ id: 'prj_9', name: 'teamflow', accountId: 'team_invented', createdAt: Date.now(), envs: [], domains: [] }] })), says: /already has a project teamflow that this command did not make/, projects: 1 },
  { title: 'Vercel makes no project', part: 'projects', plant: () => plantInVercel({ refuse: '/v11/projects' }), says: /Vercel refused/, projects: 0 },
  { title: 'protection not kept', part: 'projects', plant: () => plantInVercel({ ignores: 'ssoProtection' }), says: /did not keep these settings of teamflow-api: ssoProtection/ },
  { title: 'settings refused, with the secrets repeated', part: 'settings', plant: () => plantInVercel({ refuse: '/env', method: 'POST' }), says: /Vercel refused: .*it broke/ },
  { title: 'a setting lost', part: 'settings', plant: () => plantInVercel({ loses: 'CRON_SECRET' }), says: /CRON_SECRET did not arrive/ },
  { title: 'a secret that can be read', part: 'settings', plant: () => plantInVercel({ readable: 'JWT_SECRET' }), says: /JWT_SECRET did not arrive, or a secret can still be read/ },
  { title: 'the API does not build', part: 'check', plant: () => write(plantFile, '{"fails":"build"}'), says: /could not be built/ },
  { title: 'wrong settings', part: 'check', plant: () => write(plantFile, '{"fails":"setup-check-config"}'), says: /settings are not right/ },
  { title: 'a migration fails', part: 'migrate', plant: () => write(plantFile, '{"fails":"migrate"}'), says: /tables could not be made/ },
  { title: 'an open table', part: 'access', plant: () => write(plantFile, '{"fails":"access"}'), says: /access rules of the database are not right/ },
  { title: 'the API does not go online', part: 'api', plant: () => write(plantFile, '{"fails":"deploy-api"}'), says: /teamflow-api did not go online/ },
  { title: 'the web app does not go online', part: 'web', plant: () => write(plantFile, '{"fails":"deploy-web"}'), says: /teamflow did not go online/ },
  { title: 'the outside check fails', part: 'outside', plant: () => write(plantFile, '{"fails":"outside"}'), says: /check from outside found a problem/ },
];
for (const { title, part, plant, says, projects, forReal } of PLANTED) {
  test(`stops at "${part}": ${title}`, async () => {
    plant();
    const { code, output } = await (forReal ? goForReal() : go());
    assert.equal(code, 1, output);
    assert.match(output, says);
    assert.match(output.trim().split('\n').at(-1), /^STOPPED: [^\n]+$/);
    assert.deepEqual([...output.matchAll(/^(\w+): passed$/gm)].map(([, name]) => name), DONE.slice(0, DONE.indexOf(part)));
    if (part === 'owner') assert.deepEqual(state().calls, []);
    if (projects !== undefined) assert.equal(state().projects.length, projects);
  });
}

test('after a failure the later parts refuse to run alone', async () => {
  write(plantFile, '{"fails":"access"}');
  await go();
  for (const name of ['api', 'web', 'outside']) assert.match((await go([name])).output, /has to pass first/);
  write(plantFile, '{}');
  const { code, output } = await go(['access', 'api', 'web', 'outside']);
  assert.equal(code, 0, output);
});

test('a new version has to pass every check again, and only committed files go online', async () => {
  await go();
  write(join(repo, 'backend-nest/package.json'), '{"type":"module"} ');
  assert.match((await go(['api'])).output, /not committed/);
  git('commit', '-qam', 'second');
  assert.match((await go(['api'])).output, /"access" has to pass first/);
});

test('refuses settings that point to another database', async () => {
  await go();
  const file = join(online, 'owner.env');
  for (const [from, to] of [['mghwveazjsjnomyycdlg', 'anotherprojectanother'], ['@127.0.0.1', '@db.example.invalid']]) {
    const good = readFileSync(file, 'utf8');
    write(file, good.replace(from, to));
    const { code, output } = await go(['migrate']);
    assert.equal(code, 1);
    assert.match(output, /DIRECT_URL does not point to the Supabase project/);
    write(file, good);
    await go(['check']);
  }
  assert.equal(programs().filter(({ name }) => name === 'migrate').length, 1);
});

test('goes on with its own project when the line was cut, and asks for an address when none came', async () => {
  plantInVercel({ breakAfterCreate: true, noAddress: true });
  assert.equal((await go()).code, 1);
  plantInVercel({ noAddress: true });
  const { code, output } = await go();
  assert.equal(code, 0, output);
  assert.equal(state().projects.length, 2);
  assert.match(output, /https:\/\/teamflow-api-[0-9a-f]{6}\.vercel\.app/);
});

test('refuses a project connected to Git, a forbidden setting and one that previews can use', async () => {
  await go();
  const good = state();
  const withEnv = (env) => ({ ...good, projects: good.projects.map((project, index) => (index ? project : { ...project, envs: [...project.envs.filter(({ key }) => key !== env.key), env] })) });
  write(stateFile, JSON.stringify({ ...good, projects: good.projects.map((project) => ({ ...project, link: { type: 'github' } })) }));
  assert.match((await go(['projects'])).output, /connected to a Git repository/);
  write(stateFile, JSON.stringify(good));
  await go(['projects']);
  write(stateFile, JSON.stringify(withEnv({ key: 'DIRECT_URL', type: 'sensitive', target: ['production'] })));
  assert.match((await go(['settings'])).output, /DIRECT_URL is set on Vercel and must never be there/);
  write(stateFile, JSON.stringify(withEnv({ key: 'JWT_SECRET', type: 'sensitive', target: ['production', 'preview'] })));
  assert.match((await go(['settings'])).output, /JWT_SECRET on Vercel is not for Production only/);
});

test('agents-on and agents-off; a switch turned off on Vercel is not turned on again by itself', async () => {
  await go();
  const value = () => state().projects[0].envs.find(({ key }) => key === 'AGENT_RUNS_ENABLED').value;
  const limits = join(repo, 'backend-nest/src/limits.ts');
  write(limits, 'AGENT_MAX_RUNS_PER_DAY');
  git('commit', '-qam', 'without a limit');
  assert.match((await go(['agents-on'])).output, /Agents cannot be on with this version: it does not read AI_ACCESS_MODE, so strangers/);
  assert.equal(value(), 'false');
  write(limits, 'AI_ACCESS_MODE AGENT_MAX_RUNS_PER_DAY');
  git('commit', '-qam', 'with both limits');
  assert.equal((await go(['agents-on'])).code, 0);
  assert.equal(value(), 'true');
  const changed = state();
  changed.projects[0].envs.find(({ key }) => key === 'AGENT_RUNS_ENABLED').value = 'false';
  write(stateFile, JSON.stringify(changed));
  assert.match((await go()).output, /Somebody switched the agents off/);
  assert.equal((await go(['agents-off'])).code, 0);
  assert.equal(value(), 'false');
});

const KEY = 'GEMINI_API_KEY';
const keyOnVercel = () => state().projects[0].envs.find(({ key }) => key === KEY);
/** What the owner does on vercel.com, without us. */
const typeOnVercel = (env) => {
  const changed = state();
  const [api] = changed.projects;
  api.envs = [...api.envs.filter(({ key }) => key !== KEY), ...(env ? [{ key: KEY, type: 'sensitive', target: ['production'], updatedAt: 1, ...env }] : [])];
  write(stateFile, JSON.stringify(changed));
};

test('goes online without the key; the owner adds it on Vercel, where every later run leaves it alone', async () => {
  rmSync(join(online, 'gemini.env'));
  const plan = await start('go-online.mjs', ['--plan', '--key-later', '--private-try-out']);
  assert.match(plan.output, /setting GEMINI_API_KEY: NOT sent/);
  assert.match(plan.output, /later {2}The Gemini key/);
  const first = await go(['--key-later']);
  assert.equal(first.code, 0, first.output);
  assert.deepEqual([...first.output.matchAll(/^(\w+): passed$/gm)].map(([, name]) => name), DONE);
  assert.match(first.output, /GEMINI_API_KEY: not sent\. The Gemini key is missing\./);
  assert.equal(keyOnVercel(), undefined);
  assert.ok(!(KEY in settings('api.env')));

  for (const wrong of [null, { target: ['preview'] }]) {
    typeOnVercel(wrong);
    assert.match((await go(['--key-later', 'agents-on'])).output, /STOPPED: The Gemini key is missing.*agents stay off/);
    assert.equal(made().agentRuns, false);
  }
  typeOnVercel(null);
  assert.match((await go()).output, /STOPPED: The Gemini key is missing/);

  typeOnVercel({});
  const typed = keyOnVercel();
  assert.match((await start('go-online.mjs', ['--plan'])).output, /setting GEMINI_API_KEY: on Vercel already, stays as it is/);
  for (const args of [[], ['--key-later'], ['agents-on'], []]) {
    rmSync(join(box, 'programs.json'), { force: true });
    const { code, output } = await go(args);
    assert.equal(code, 0, output);
    assert.match(output, /GEMINI_API_KEY: on Vercel already, stays as it is/);
    assert.equal(programs()[0].MODEL_KEY_ON_VERCEL, 'yes');
  }
  assert.deepEqual(keyOnVercel(), typed);
  assert.equal(settings('api.env').AGENT_RUNS_ENABLED, 'true');
  typeOnVercel(null);
  assert.match((await go(['--key-later', 'settings'])).output, /STOPPED: The Gemini key is missing/);
  assert.equal((await go(['--key-later', 'agents-off'])).code, 0);
});

test('a key changed on Vercel wins over the one of this computer, and is never read', async () => {
  await go();
  const sent = keyOnVercel();
  assert.equal((await go(['settings'])).code, 0);
  assert.notEqual(keyOnVercel().updatedAt, sent.updatedAt, 'our own key is sent again');
  typeOnVercel({ type: 'encrypted', value: 'invented-readable-value' });
  const { code, output } = await go(['settings']);
  assert.equal(code, 0, output);
  assert.match(output, /stays as it is\. The one of this computer is not used/);
  assert.match(output, /WARNING, GEMINI_API_KEY: it can be read on Vercel/);
  assert.equal(keyOnVercel().value, 'invented-readable-value');
  for (const name of ['made.json', 'api.env']) assert.ok(!readFileSync(join(online, name), 'utf8').includes('invented-readable-value'));
  assert.doesNotMatch(output, /invented-readable-value/);
  typeOnVercel({ target: ['production', 'preview'] });
  assert.match((await go(['settings'])).output, /GEMINI_API_KEY on Vercel is not for Production only/);
});

test('Clerk: both projects get the public key, and the secret one on Vercel is only looked for', async () => {
  const { code, output } = await go();
  assert.equal(code, 0, output);
  assert.equal(settings('api.env').CLERK_SESSION_CLAIMS, 'off');
  const visible = (index) => Object.fromEntries(state().projects[index].envs.map(({ key, value }) => [key, value]));
  const api = visible(0);
  assert.deepEqual([api.PASSWORD_SIGN_IN, api.CLERK_PUBLISHABLE_KEY, api.CLERK_AUTHORIZED_PARTIES], ['off', CLERK_KEY, 'https://teamflow-invented.vercel.app']);
  assert.equal(visible(1).NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY, CLERK_KEY);
  assert.ok(!('CLERK_SECRET_KEY' in visible(1)));
  assert.ok(!('CLERK_SECRET_KEY' in settings('api.env')));
  const check = programs().find(({ name }) => name === 'setup-check-config');
  assert.deepEqual([check.CLERK_KEY_ON_VERCEL, check.CLERK_SECRET_KEY, check.PASSWORD_SIGN_IN], ['yes', '', 'off']);
  assert.equal(programs().find(({ name }) => name === 'outside').CLERK_PUBLISHABLE_KEY, CLERK_KEY);

  const typed = (changes) => {
    const changed = state();
    const [project] = changed.projects;
    project.envs = [...project.envs.filter(({ key }) => key !== 'CLERK_SECRET_KEY'), ...(changes ? [{ key: 'CLERK_SECRET_KEY', type: 'sensitive', target: ['production'], updatedAt: 7, ...changes }] : [])];
    write(stateFile, JSON.stringify({ ...changed, calls: [] }));
    return project.envs.at(-1);
  };
  const own = typed({ type: 'encrypted', value: CLERK_SECRET });
  const again = await go();
  assert.equal(again.code, 0, again.output);
  assert.match(again.output, /WARNING, CLERK_SECRET_KEY: it can be read on Vercel/);
  assert.deepEqual(state().projects[0].envs.find(({ key }) => key === 'CLERK_SECRET_KEY'), own);

  // Once the project is there, a missing key stops everything before any change.
  for (const [changes, says] of [[null, /secret key of Clerk is missing on Vercel/], [{ target: ['preview'] }, /is missing on Vercel/], [{ target: ['production', 'preview'] }, /CLERK_SECRET_KEY on Vercel is not for Production only/]]) {
    typed(changes);
    const stopped = await go();
    assert.equal(stopped.code, 1);
    assert.match(stopped.output, says);
    assert.doesNotMatch(stopped.output, /: passed/);
    assert.ok(state().calls.every(({ method }) => method === 'GET'));
  }
});

test('Clerk: works without the secret key when clerk.env says that the session token carries the claims', async () => {
  plantInVercel({ noClerkKey: true });
  saveClerk(CLERK_KEY, 'CLERK_SESSION_CLAIMS=on\n');
  const plan = await start('go-online.mjs', ['--plan', '--private-try-out']);
  assert.match(plan.output, /setting CLERK_SESSION_CLAIMS: not secret/);
  assert.match(plan.output, /check {2}The claims email, email_verified and name.*no secret key is needed/);
  assert.doesNotMatch(plan.output, /TO DO {2}The secret key of Clerk/);
  const { code, output } = await go();
  assert.equal(code, 0, output);
  assert.match(output, /CLERK_SECRET_KEY: not needed, CLERK_SESSION_CLAIMS=on/);
  const api = state().projects[0].envs;
  assert.equal(api.find(({ key }) => key === 'CLERK_SESSION_CLAIMS').value, 'on');
  assert.ok(!api.some(({ key }) => key === 'CLERK_SECRET_KEY'));
  const check = programs().find(({ name }) => name === 'setup-check-config');
  assert.deepEqual([check.CLERK_KEY_ON_VERCEL, check.CLERK_SESSION_CLAIMS], ['', 'on']);

  // Taken back without adding the key: everything stops, and nothing changes online.
  saveClerk(CLERK_KEY);
  write(stateFile, JSON.stringify({ ...state(), calls: [] }));
  const stopped = await go();
  assert.equal(stopped.code, 1);
  assert.match(stopped.output, /secret key of Clerk is missing on Vercel/);
  assert.ok(state().calls.every(({ method }) => method === 'GET'));
});

test('Clerk: no secret key in the web project, and nothing that lets others say who signed in', async () => {
  await go();
  const good = state();
  for (const [index, key, says] of [[1, 'CLERK_SECRET_KEY', /CLERK_SECRET_KEY is set on Vercel in teamflow and must never be there/], [0, 'CLERK_ISSUER', /CLERK_ISSUER is set on Vercel/], [0, 'CLERK_API_URL', /CLERK_API_URL is set on Vercel/]]) {
    const changed = structuredClone(good);
    changed.projects[index].envs.push({ key, type: 'sensitive', target: ['production'] });
    write(stateFile, JSON.stringify(changed));
    assert.match((await go(['settings'])).output, says);
  }
});

test('make-owner passes on what was asked, as the owner role, only when the tables are ready', async () => {
  assert.match((await start('make-owner.mjs', ['--list'])).output, /tables are not ready yet/);
  await go();
  rmSync(join(box, 'programs.json'));
  assert.equal((await start('make-owner.mjs', ['--list'])).code, 0);
  assert.match((await start('make-owner.mjs', ['--account', '7'])).output, /sign out and in again at https:\/\/teamflow-invented\.vercel\.app/);
  assert.deepEqual(programs().map(({ name, args, has }) => [name, ...args, has.DIRECT_URL, has.DATABASE_URL]), [
    ['setup-make-owner', '--list', true, false],
    ['setup-make-owner', '--account', '7', true, false],
  ]);
  write(plantFile, '{"fails":"setup-make-owner"}');
  const { code, output } = await start('make-owner.mjs', ['--account', '7']);
  assert.equal(code, 1);
  assert.match(output, /No account was changed/);
  const file = join(online, 'owner.env');
  write(file, readFileSync(file, 'utf8').replace('@127.0.0.1', '@db.example.invalid'));
  assert.match((await start('make-owner.mjs', ['--list'])).output, /does not point to the Supabase project/);
});

test('undo: lists, asks, and removes only what was made', async () => {
  await go();
  const other = state();
  other.projects.push({ id: 'prj_other', name: 'teamflow-other', accountId: 'team_invented', createdAt: 1, envs: [], domains: [] });
  write(stateFile, JSON.stringify(other));
  write(join(online, 'my-notes.txt'), 'not ours');
  assert.match((await start('undo.mjs', ['--list'])).output, /teamflow-api, with its settings and versions; teamflow, with/);
  assert.match((await start('undo.mjs', [], { ANSWERS: '["no"]' })).output, /Nothing was removed/);
  assert.equal(state().projects.length, 3);
  const kept = await start('undo.mjs', [], { ANSWERS: '["yes","no"]' });
  assert.equal(kept.code, 0, kept.output);
  assert.deepEqual(state().projects.map(({ name }) => name), ['teamflow-other']);
  assert.ok(existsSync(join(online, 'random.env')));
  assert.match((await go(['api'])).output, /has to pass first/);
  assert.equal((await start('undo.mjs', [], { ANSWERS: '["yes"]' })).code, 0);
  assert.deepEqual(readdirSync(online).sort(), ['clerk.env', 'made.json', 'my-notes.txt', 'public.env']);
});

test('undo: says so when Vercel keeps the project', async () => {
  await go();
  plantInVercel({ refuse: '/v9/projects/prj_1', method: 'DELETE' });
  const { code, output } = await start('undo.mjs', [], { ANSWERS: '["yes","yes"]' });
  assert.equal(code, 1);
  assert.match(output, /teamflow-api was not removed/);
  assert.ok(made().projects.api.id);
  assert.ok(existsSync(join(online, 'random.env')));
});

test('the owner\'s two commands', async () => {
  rmSync(join(online, 'gemini.env'));
  assert.match((await start('owner-first-admin.mjs')).output, /tables are not ready yet/);
  const wrong = await start('owner-gemini-key.mjs', [], { ANSWERS: '["short"]' });
  assert.match(wrong.output, /does not look like a Gemini key/);
  assert.ok(!existsSync(join(online, 'gemini.env')));
  assert.match((await start('owner-gemini-key.mjs', [MODEL_KEY])).output, /Do not write the key behind the command/);
  const saved = await start('owner-gemini-key.mjs', [], { ANSWERS: JSON.stringify([` ${MODEL_KEY} `]) });
  assert.equal(saved.code, 0, saved.output);
  assert.equal(settings('gemini.env').GEMINI_API_KEY, MODEL_KEY);
  await start('owner-gemini-key.mjs', [], { ANSWERS: '["no"]' });
  assert.equal(settings('gemini.env').GEMINI_API_KEY, MODEL_KEY);
  await go();
  rmSync(join(box, 'programs.json'));
  assert.match((await start('owner-first-admin.mjs', ['a-password'])).output, /without anything behind it/);
  // The pretend program repeats secrets; the real one never does, and its screen belongs to the owner.
  const noPasswords = await start('owner-first-admin.mjs');
  assert.equal(noPasswords.code, 1);
  assert.match(noPasswords.output, /Passwords are switched off\. Sign up with Clerk at https:\/\/teamflow-invented\.vercel\.app/);
  assert.deepEqual(programs(), []);
  const api = join(online, 'api.env');
  write(api, readFileSync(api, 'utf8').replace('PASSWORD_SIGN_IN=off', 'PASSWORD_SIGN_IN=on'));
  const quiet = everything;
  assert.match((await start('owner-first-admin.mjs')).output, /Now sign in at https:\/\/teamflow-invented\.vercel\.app/);
  everything = quiet;
  assert.deepEqual(programs().map(({ name }) => name), ['setup-first-admin']);
});

test('no secret was ever printed or given as an argument', async () => {
  await go();
  const hidden = [OWNER_PASSWORD, APP_PASSWORD, MODEL_KEY, CLERK_SECRET, ...Object.values(settings('random.env'))].flatMap((value) => [value, encodeURIComponent(value)]);
  const args = JSON.stringify(state().calls);
  assert.ok(everything.length > 10_000 && everything.includes('***'));
  for (const value of hidden) {
    assert.ok(!everything.includes(value), 'a secret was printed');
    assert.ok(!args.includes(value), 'a secret was an argument');
  }
  assert.doesNotMatch(everything, /(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/, 'a random secret of an earlier test was printed');
});

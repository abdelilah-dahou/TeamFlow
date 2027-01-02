// An invented Vercel, Supabase, repository and owner for the tests of go-online and its neighbours. Each test
// file that imports this gets its own, in its own temporary folder, so the files can run at the same time.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer as createHttp } from 'node:http';
import { createServer as createTcp } from 'node:net';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';

const here = fileURLToPath(new URL('..', import.meta.url));
export const box = mkdtempSync(join(tmpdir(), 'teamflow-go-online-test-'));
export const repo = join(box, 'repo');
export const online = join(box, 'online');
export const secrets = join(box, 'secrets');
export const stateFile = join(box, 'vercel.json');
export const plantFile = join(box, 'plant.json');
export const OWNER_PASSWORD = 'Invented/owner:word@1';
export const APP_PASSWORD = 'Invented app word+2';
export const MODEL_KEY = 'invented-model-key-0123456789-abcdef';
/** Invented; the address in it is reserved for examples. */
export const clerkKey = (kind = 'test', host = 'clerk.example.com') => `pk_${kind}_${Buffer.from(`${host}$`).toString('base64')}`;
export const CLERK_KEY = clerkKey();
export const DONE = ['owner', 'projects', 'settings', 'check', 'migrate', 'access', 'api', 'web', 'outside'];

export const servers = {};
/** The two switches of the invented Supabase. */
export const supabase = { dataApi: 'off', encryptedOnly: true };
/** Everything the commands printed, for the last test of each file. */
export const printed = { text: '' };

export const write = (path, text) => writeFileSync(path, text);
export const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'core.hooksPath=none', ...args], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
export const state = () => JSON.parse(readFileSync(stateFile, 'utf8'));
export const plantInVercel = (plant) => write(stateFile, JSON.stringify({ ...state(), plant }));
export const made = () => JSON.parse(readFileSync(join(online, 'made.json'), 'utf8'));
export const settings = (name) => parseEnv(readFileSync(join(online, name), 'utf8'));

export function start(script, args = [], env = {}) {
  const path = Object.keys(process.env).find((name) => name.toUpperCase() === 'PATH');
  const all = { ...process.env, [path]: join(box, 'bin') + delimiter + process.env[path], ...env };
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(repo, 'scripts/online', script), ...args], { cwd: box, env: all });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (output += data));
    child.on('close', (code) => {
      printed.text += output;
      resolve({ code, output });
    });
  });
}
/** Development keys of Clerk are only for a private try-out, so that is the usual way here. */
export const go = (parts = [], env = {}) => start('go-online.mjs', ['--yes-go-online', '--private-try-out', ...parts], env);
export const goForReal = (parts = []) => start('go-online.mjs', ['--yes-go-online', ...parts]);

/** A program of the repository that notes which settings it got, and repeats its secrets on purpose. */
const pretend = (name) => `
  import { existsSync, readFileSync, writeFileSync } from 'node:fs';
  const { DATABASE_URL = '', DIRECT_URL = '', VERCEL = '', STRIPE_SECRET_KEY = '', VERCEL_TOKEN = '', MODEL_KEY_ON_VERCEL = '', CLERK_KEY_ON_VERCEL = '', PASSWORD_SIGN_IN = '', CLERK_PUBLISHABLE_KEY = '', CLERK_SECRET_KEY = '', CLERK_SESSION_CLAIMS = '' } = process.env;
  const name = ${JSON.stringify(name)} + (process.argv[2] && !process.argv[2].startsWith('--') ? '-' + process.argv[2] : '');
  const log = ${JSON.stringify(join(box, 'programs.json'))};
  const before = existsSync(log) ? JSON.parse(readFileSync(log, 'utf8')) : [];
  writeFileSync(log, JSON.stringify([...before, { name, args: process.argv.slice(3), MODEL_KEY_ON_VERCEL, CLERK_KEY_ON_VERCEL, PASSWORD_SIGN_IN, CLERK_PUBLISHABLE_KEY, CLERK_SECRET_KEY, CLERK_SESSION_CLAIMS, has: { DATABASE_URL: !!DATABASE_URL, DIRECT_URL: !!DIRECT_URL, VERCEL, STRIPE_SECRET_KEY, VERCEL_TOKEN } }]));
  if (name === 'setup-bot-workspace') console.log(JSON.parse(readFileSync(${JSON.stringify(plantFile)}, 'utf8')).noWorkspace ? 'nothing' : 'bot workspace: 12');
  console.log(name + ' says ' + DATABASE_URL + ' ' + DIRECT_URL + ' ' + process.env.JWT_SECRET);
  console.error(${JSON.stringify(OWNER_PASSWORD)});
  process.exit(JSON.parse(readFileSync(${JSON.stringify(plantFile)}, 'utf8')).fails === name ? 1 : 0);`;
export const programs = () => (existsSync(join(box, 'programs.json')) ? JSON.parse(readFileSync(join(box, 'programs.json'), 'utf8')) : []);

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
  const relay = join(repo, 'scripts/online/lib/relay.mjs');
  write(relay, readFileSync(relay, 'utf8').replace('PAUSE_MS = 5000', 'PAUSE_MS = 5'));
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

/**
 * A uv and an Orca that only note how they were started, so that no test can reach the real ones. Each is a copy of
 * Node, which takes the first word behind it for a script: "uv run" runs run.js, "orca terminal" runs terminal.js.
 */
export function inventStarters() {
  const end = process.platform === 'win32' ? '.exe' : '';
  for (const [name, script, code] of [['uv', 'run.js', 3], ['orca', 'terminal.js', 0]]) {
    copyFileSync(process.execPath, join(box, 'bin', name + end));
    write(join(repo, script), `require('node:fs').writeFileSync(${JSON.stringify(join(box, 'started.json'))}, JSON.stringify({ program: '${name}', args: process.argv.slice(2), environment: process.env }));\nprocess.exit(${code});`);
  }
}

/** From now on the API of the site is the invented one. */
export const saveMadeAddress = () => write(join(online, 'made.json'), JSON.stringify({ ...made(), projects: { ...made().projects, api: { ...made().projects.api, address: `http://127.0.0.1:${servers.http.address().port}` } } }));

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));
/** What relay-on asks the API: whether it takes this secret. "stuck" is an API that never notices a change. */
export const relay = { stuck: false, asked: 0 };
function relayAnswers(authorization) {
  relay.asked += 1;
  if (relay.stuck || !existsSync(join(online, 'api.env'))) return false;
  const { BOT_RELAY_SECRET, BOT_RELAY_WORKSPACE_ID } = settings('api.env');
  return Number(BOT_RELAY_WORKSPACE_ID) > 0 && authorization === `Bearer ${BOT_RELAY_SECRET}`;
}
function postgresRefusal() {
  const fields = Buffer.from('SFATAL\0CESSLREQUIRED\0MSSL connection is required\0\0');
  const head = Buffer.from([0x45, 0, 0, 0, 0]);
  head.writeInt32BE(fields.length + 4, 1);
  return Buffer.concat([head, fields]);
}

before(async () => {
  /** The invented API: it takes the relay's secret as Vercel stored it, once the API was put online after that. */
  const answers = { off: [406, '{"code":"PGRST106"}'], closed: [401, '{"code":"42501"}'], open: [200, '[]'], paused: [540, ''], reads: [503, '{"code":"PGRST002"}'] };
  servers.http = createHttp(({ url, headers }, res) => {
    if (url.startsWith('/api/agents/bot-relay/')) {
      const [code, detail] = relayAnswers(headers.authorization) ? [404, 'This relay has no such ticket.'] : [403, 'The bot relay is not open to you.'];
      return res.writeHead(code).end(JSON.stringify({ detail }));
    }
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
  Object.assign(relay, { stuck: false, asked: 0 });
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

export const CLERK_SECRET = `sk_test_${'inventedClerkSecret'.repeat(2)}`;
export const saveClerk = (key, more = '') => write(join(online, 'clerk.env'), `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=${key}\n${more}`);

/** The last test of every file: looks at what all the others printed. */
export const testThatNothingLeaked = () => test('no secret was ever printed or given as an argument', async () => {
  await go();
  const hidden = [OWNER_PASSWORD, APP_PASSWORD, MODEL_KEY, CLERK_SECRET, ...Object.values(settings('random.env')), ...(existsSync(join(online, 'relay.env')) ? [settings('relay.env').BOT_RELAY_SECRET] : [])].flatMap((value) => [value, encodeURIComponent(value)]);
  const args = JSON.stringify(state().calls);
  assert.ok(printed.text.length > 10_000 && printed.text.includes('***'));
  for (const value of hidden) {
    assert.ok(!printed.text.includes(value), 'a secret was printed');
    assert.ok(!args.includes(value), 'a secret was an argument');
  }
  assert.doesNotMatch(printed.text, /(?<![0-9a-f])[0-9a-f]{64}(?![0-9a-f])/, 'a random secret of an earlier test was printed');
});

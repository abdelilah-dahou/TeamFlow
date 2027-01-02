// Runs the journeys with local stand-ins for GitHub and the language model, so that agents can really work:
//   node e2e/with-stand-ins.mjs [arguments of "playwright test"]
//   node e2e/with-stand-ins.mjs --clerk      only the journeys where Clerk is the only way to sign in,
//                                            with a stand-in for Clerk on this computer
//   node e2e/with-stand-ins.mjs --clerk-claims   the same without Clerk's secret key
//   node e2e/with-stand-ins.mjs --bots       only the journeys where the built-in agents are off and the relay to
//                                            the Orca bots is open; needs uv, and messages no bot
// It needs Docker, and builds the API and the web app first; E2E_SKIP_BUILD=1 uses the builds from before.
// It listens on ports 18400 and 18401. If another workspace uses them, set E2E_PORT: that port and the next one are taken.
import { spawn } from 'node:child_process';
import { cpSync } from 'node:fs';
import { createServer, connect } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Fakes } from '../parity/lib/fakes.mjs';
import { ROOT, npm, start, waitFor } from '../parity/lib/shell.mjs';
import { newStack, withStack } from '../parity/lib/stacks.mjs';
import { openRelay, RELAY_API } from './bots.mjs';
import { startStandInClerk } from './stand-in-clerk.mjs';

// The web app learns the API's address when it is built, so that address is always the same.
const WEB_PORT = Number(process.env.E2E_PORT || 18400);
const API_PORT = WEB_PORT + 1;
const WEB = `http://127.0.0.1:${WEB_PORT}`;
const REPOSITORY = 'parity-owner/e2e-shop';

const file = (path, code) => `FILE: ${path}\nCODE:\n${code}\n---\n`;
/** What every agent answers: a small change that passes the checks of the stand-in for GitHub. */
const answer = () => `Here it is.\n\n${file('app/totals.py', 'def total(items):\n    return sum(items)')}`;

function buildWeb(settings) {
  const cwd = join(ROOT, 'frontend');
  console.log('Building the web app ...');
  npm(['run', '-s', 'build'], { cwd, env: { INTERNAL_API_URL: `http://127.0.0.1:${API_PORT}`, ...settings } });
  // Same layout as frontend/Dockerfile.
  cpSync(join(cwd, 'public'), join(cwd, '.next/standalone/public'), { recursive: true });
  cpSync(join(cwd, '.next/static'), join(cwd, '.next/standalone/.next/static'), { recursive: true });
}

/** Passes calls on to the API, whose port is new each time. */
async function forward(to, onStop) {
  const server = createServer((from) => {
    const api = connect(Number(new URL(to).port), '127.0.0.1');
    from.pipe(api).pipe(from);
    from.on('error', () => api.destroy());
    api.on('error', () => from.destroy());
  });
  await new Promise((done, failed) => server.on('error', failed).listen(API_PORT, '127.0.0.1', done));
  onStop(() => server.close());
}

/**
 * Starts everything, runs `work({ web, stack, repository })`, and removes everything again.
 * `other`: settings of another kind of TeamFlow, for the API and for the build of the web app.
 */
export async function withTeamFlow(work, other) {
  if (process.env.E2E_SKIP_BUILD) process.env.PARITY_SKIP_BUILD = '1';
  else buildWeb(other?.web);
  const fakes = await new Fakes({ model: answer }).start();
  fakes.store.create(REPOSITORY, { files: { 'requirements.txt': 'pytest\n', 'app/__init__.py': '' } });
  const startAll = async (local, onStop) => {
    const stack = await newStack(local, onStop, { CORS_ALLOWED_ORIGINS: WEB, ...other?.api });
    await forward(stack.base, onStop);
    const app = start(process.execPath, ['server.js'], {
      cwd: join(ROOT, 'frontend/.next/standalone'), env: { PORT: String(WEB_PORT), HOSTNAME: '127.0.0.1', NODE_ENV: 'production' },
    });
    onStop(() => app.child.kill());
    await waitFor(`${WEB}/login`, 'The web app', { details: app.log });
    return stack;
  };
  try {
    return await withStack(startAll, fakes, (stack) => work({ web: WEB, stack, repository: REPOSITORY }));
  } finally {
    fakes.stop();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const withBots = process.argv[2] === '--bots';
  const withClerk = ['--clerk', '--clerk-claims'].includes(process.argv[2]);
  const clerk = withClerk ? await startStandInClerk(WEB, { claims: process.argv[2] === '--clerk-claims' }) : undefined;
  const only = withClerk ? 'clerk' : withBots ? 'bots' : '';
  const chosen = only ? [only, ...process.argv.slice(3)] : process.argv.slice(2);
  process.exitCode = await withTeamFlow(async ({ web, stack, repository }) => {
    const relay = withBots ? await openRelay(stack) : {};
    return new Promise((done) => {
      const cwd = join(ROOT, 'e2e');
      spawn(process.execPath, [join(cwd, 'node_modules/@playwright/test/cli.js'), 'test', ...chosen], {
        cwd, stdio: 'inherit', env: { ...process.env, E2E_BASE_URL: web, E2E_AGENT_REPOSITORY: repository, E2E_CLERK: clerk?.address ?? '', ...relay },
      }).on('exit', (code) => done(code ?? 1));
    });
  }, withBots ? { api: RELAY_API, web: { NEXT_PUBLIC_AGENT_RUNS_ENABLED: 'false' } } : clerk).finally(() => clerk?.stop());
}

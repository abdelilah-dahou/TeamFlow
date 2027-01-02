// Starts a complete, empty TeamFlow for one comparison and removes it again.
// Names and ports are new each time, so several comparisons can run at once.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backendImage, gatewayImage } from './images.mjs';
import { shared } from './settings.mjs';
import { ROOT, npm, run, sleep, start, waitFor } from './shell.mjs';

const NEST = join(ROOT, 'backend-nest');
const id = () => `${process.pid}-${Date.now().toString(36).slice(-5)}`;

const freePort = () => new Promise((done, failed) => {
  const server = createServer().on('error', failed).listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    server.close(() => done(port));
  });
});

/** Runs `work(stack)` and always removes the stack, also after Ctrl+C. */
export async function withStack(startStack, fakes, work) {
  const cleanups = [];
  const clean = () => { while (cleanups.length) try { cleanups.pop()(); } catch (error) { console.error(error.message); } };
  const stopNow = () => { clean(); process.exit(130); };
  process.once('SIGINT', stopNow).once('SIGTERM', stopNow);
  try {
    return await work(await startStack(fakes, (cleanup) => cleanups.push(cleanup)));
  } finally {
    clean();
    process.off('SIGINT', stopNow).off('SIGTERM', stopNow);
  }
}

/** Everything stacks share: the images, or the compiled API. Call it before starting several at the same time. */
export function prepareOnce(python) {
  if (python) {
    process.env.PARITY_BACKEND_IMAGE = backendImage();
    process.env.PARITY_GATEWAY_IMAGE = gatewayImage();
  } else if (!process.env.PARITY_SKIP_BUILD) {
    console.log('Building backend-nest ...');
    npm(['run', '-s', 'build'], { cwd: NEST });
    process.env.PARITY_SKIP_BUILD = '1';
  }
}

/** The version in this folder: a database in Docker, the compiled API on this computer. `more`: other settings. */
export async function newStack(fakes, onStop, more = {}) {
  prepareOnce(false);
  const db = `teamflow-parity-db-${id()}`;
  const password = 'ci-secret-parity-database';
  onStop(() => run('docker', ['rm', '-f', db], { allowFailure: true }));
  run('docker', ['run', '-d', '--name', db, '--tmpfs', '/var/lib/postgresql/data', '-p', '127.0.0.1::5432',
    '-e', `POSTGRES_PASSWORD=${password}`, '-e', 'POSTGRES_DB=teamflow_test', 'pgvector/pgvector:pg17']);
  const port = run('docker', ['port', db, '5432/tcp']).stdout.trim().split('\n')[0].split(':').pop();
  const sql = (text) => run('docker', ['exec', '-i', db, 'psql', '-h', '127.0.0.1', '-U', 'postgres', '-d', 'teamflow_test', '-qAt', '-v', 'ON_ERROR_STOP=1'],
    { input: text, env: {} }).stdout.trim();
  for (let i = 0; run('docker', ['exec', db, 'pg_isready', '-h', '127.0.0.1', '-U', 'postgres'], { allowFailure: true }).status !== 0; i += 1) {
    if (i > 60) throw new Error('The database did not start.');
    await sleep(500);
  }
  const address = (user, name) => `postgresql://${user}:${password}@127.0.0.1:${port}/${name}`;
  const settings = {
    ...shared(fakes.local),
    ADMIN_DATABASE_URL: address('postgres', 'teamflow_test'), WORKFLOW_DATABASE: 'teamflow_workflow',
    TEAMFLOW_OWNER_PASSWORD: password, TEAMFLOW_APP_PASSWORD: password,
    DIRECT_URL: address('teamflow_owner', 'teamflow_test'), WORKFLOW_POSTGRES_URL: address('postgres', 'teamflow_workflow'),
  };
  run(process.execPath, ['scripts/db/setup.mjs'], { cwd: NEST, env: settings });
  run(process.execPath, ['scripts/db/migrate.mjs'], { cwd: NEST, env: settings });
  run(process.execPath, ['node_modules/@workflow/world-postgres/bin/setup.js'], { cwd: NEST, env: settings });

  const apiPort = await freePort();
  const api = start(process.execPath, ['dist/main.js'], {
    cwd: NEST,
    env: {
      ...shared(fakes.local), PORT: String(apiPort), NODE_ENV: 'production',
      DATABASE_URL: address('teamflow_app', 'teamflow_test'), DIRECT_URL: '',
      WORKFLOW_TARGET_WORLD: '@workflow/world-postgres', WORKFLOW_POSTGRES_URL: settings.WORKFLOW_POSTGRES_URL,
      WORKFLOW_POSTGRES_WORKER_CONCURRENCY: '5',
      ...more,
    },
  });
  onStop(() => api.child.kill());
  const base = `http://127.0.0.1:${apiPort}`;
  await waitFor(`${base}/api/health`, 'The API', { details: api.log });
  return { name: 'new', base, fakes: fakes.local, sql, log: api.log, database: address('teamflow_app', 'teamflow_test'), ownerDatabase: settings.DIRECT_URL };
}

/** The Python version, from its images. */
export async function referenceStack(fakes, onStop) {
  const shell = { PARITY_BACKEND_IMAGE: backendImage(), PARITY_GATEWAY_IMAGE: gatewayImage() };
  checkBackendImage(shell.PARITY_BACKEND_IMAGE);
  const folder = mkdtempSync(join(tmpdir(), 'teamflow-reference-'));
  const settings = shared(fakes.docker);
  shell.PARITY_ENV_FILE = join(folder, 'settings.env');
  shell.PARITY_BRIDGE_SECRET = settings.PYTHON_AI_JWT_SECRET;
  writeFileSync(shell.PARITY_ENV_FILE, Object.entries(settings).map(([name, value]) => `${name}=${value}\n`).join(''));
  const project = `teamflow-reference-${id()}`;
  const compose = (args, more) =>
    run('docker', ['compose', '-p', project, '-f', join(ROOT, 'parity/reference/compose.yml'), ...args], { env: shell, ...more });
  onStop(() => {
    // Its own project and its own volume, both made by this run.
    compose(['down', '-v', '--timeout', '2'], { allowFailure: true });
    rmSync(folder, { recursive: true, force: true });
  });
  console.log('Starting the Python version ...');
  try {
    compose(['up', '-d', '--quiet-pull']);
  } catch (error) {
    throw new Error(`${error.message}\n${compose(['logs', '--tail', '60'], { allowFailure: true }).stdout}`);
  }
  const address = (service, port) => `http://${compose(['port', service, port]).stdout.trim()}`;
  const base = address('gateway', '8001');
  const log = () => compose(['logs', '--no-color', '--tail', '80'], { allowFailure: true }).stdout
    .split('\n').filter((line) => !/RouterExplorer|RoutesResolver|Applying |DeprecationWarning/.test(line)).join('\n');
  await waitFor(`${base}/api/health`, 'The old gateway', { details: log });
  for (let i = 0; compose(['exec', '-T', 'worker', 'celery', '-A', 'teamflow', 'inspect', 'ping', '--timeout', '3'], { allowFailure: true }).status !== 0; i += 1) {
    if (i > 10) throw new Error(`The worker did not start.\n${log()}`);
  }
  const sql = (text) => compose(['exec', '-T', 'db', 'psql', '-U', 'parity', '-d', 'parity', '-qAt', '-v', 'ON_ERROR_STOP=1'], { input: text }).stdout.trim();
  return { name: 'reference', base, django: address('django', '8000'), fakes: fakes.docker, sql, log };
}

/** An old image would make a wrong reference, so its Python files must be the ones in backend/. */
function checkBackendImage(image) {
  const list = "import hashlib,pathlib,sys;r=pathlib.Path(sys.argv[1]);h=hashlib.sha256()\n"
    + "for p in sorted(r.rglob('*.py'),key=lambda p:p.relative_to(r).as_posix()):\n"
    + " h.update(p.relative_to(r).as_posix().encode()+p.read_bytes().replace(b'\\r\\n',b'\\n'))\n"
    + 'print(h.hexdigest())';
  const script = `import subprocess\nfor d in ('/app','/repo'): print(subprocess.check_output(['python','-c',${JSON.stringify(list)},d],text=True).strip())`;
  const { stdout } = run('docker', ['run', '--rm', '--network', 'none', '-v', `${join(ROOT, 'backend')}:/repo:ro`, '--entrypoint', 'python', image, '-c', script]);
  const [inImage, inRepo] = stdout.trim().split(/\s+/);
  if (inImage !== inRepo) {
    throw new Error(`The image ${image} was not built from this backend/ folder. Set PARITY_BACKEND_IMAGE to a new name, and it will be built.`);
  }
}

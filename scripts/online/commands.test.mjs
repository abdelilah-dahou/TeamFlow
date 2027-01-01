// The commands for going online, with an invented repository, settings and Vercel.
//   node --test "scripts/online/*.test.mjs"
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const box = mkdtempSync(join(tmpdir(), 'teamflow-online-test-'));
const repo = join(box, 'repo');
let server;
/** The versions the invented online version answers with. */
const online = { api: 'old', web: 'old' };
let base;

/** Runs a script of the copy and returns its exit code and everything it printed. */
function run(script, args, env = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(repo, 'scripts/online', script), ...args], { cwd: repo, env: { ...process.env, ...env } });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (output += data));
    child.on('close', (code) => resolve({ code, output }));
  });
}
const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'core.hooksPath=none', ...args], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** A "npx" that notes what it was asked to send instead of sending it. */
function inventedVercel() {
  const bin = join(box, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'vercel.mjs'), `
    import { spawn } from 'node:child_process';
    import { readdirSync, writeFileSync } from 'node:fs';
    const { VERCEL_ORG_ID, VERCEL_PROJECT_ID } = process.env;
    writeFileSync(${JSON.stringify(join(box, 'sent.json'))}, JSON.stringify({ args: process.argv.slice(2), files: readdirSync('.', { recursive: true }), VERCEL_ORG_ID, VERCEL_PROJECT_ID }));
    // Like the real one: a program that stays behind, in this folder.
    if (process.env.HOLD_MS) {
      const left = spawn(process.execPath, ['-e', 'setTimeout(() => {}, ' + process.env.HOLD_MS + ')'], { detached: true, stdio: 'ignore' });
      writeFileSync(${JSON.stringify(join(box, 'left.txt'))}, String(left.pid));
      left.unref();
    }
    process.exit(Number(process.env.VERCEL_FAILS ?? 0));`);
  writeFileSync(join(bin, 'npx'), `#!/bin/sh\nexec "${process.execPath}" "${join(bin, 'vercel.mjs')}" "$@"\n`, { mode: 0o755 });
  writeFileSync(join(bin, 'npx.cmd'), `@"${process.execPath}" "${join(bin, 'vercel.mjs')}" %*\r\n`);
  const path = Object.keys(process.env).find((name) => name.toUpperCase() === 'PATH');
  return { [path]: bin + delimiter + process.env[path] };
}
let vercel;
const deploy = (args, env = {}) => run('deploy.mjs', args, { ...vercel, API_URL: `${base}/a/`, WEB_URL: base, VERCEL_ORG_ID: 'team_invented', VERCEL_API_PROJECT_ID: 'prj_api', VERCEL_WEB_PROJECT_ID: 'prj_web', ...env });

before(async () => {
  cpSync(here, join(repo, 'scripts/online'), { recursive: true });
  for (const folder of ['backend-nest', 'frontend']) {
    mkdirSync(join(repo, folder));
    writeFileSync(join(repo, folder, 'vercel.json'), '{}');
  }
  git('init', '-q');
  git('add', '.');
  git('commit', '-qm', 'first');
  writeFileSync(join(repo, 'backend-nest/.env'), 'SECRET=never-send-this');
  server = createServer((req, res) => {
    const api = req.url === '/api/health';
    res.writeHead(200, { [api ? 'x-api-version' : 'x-web-version']: api ? online.api : online.web }).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  vercel = inventedVercel();
});
after(() => {
  server.close();
  rmSync(box, { recursive: true, force: true });
});

test('with: gives the settings to the command, and its exit code back', async () => {
  const file = join(box, 'with.env');
  writeFileSync(file, 'INVENTED=value with = and spaces\nEMPTY=\n');
  const script = join(box, 'show.mjs');
  writeFileSync(script, 'console.log(process.env.INVENTED, "EMPTY" in process.env, process.env.VERCEL ?? "-"); process.exit(3);');
  const plain = await run('with.mjs', [file, process.execPath, script], { VERCEL: '' });
  assert.deepEqual([plain.code, plain.output.trim()], [3, 'value with = and spaces false']);
  assert.match((await run('with.mjs', [file, '--as-online', process.execPath, script])).output, /spaces false 1/);
  assert.match((await run('with.mjs', [join(box, 'missing.env'), process.execPath, script])).output, /could not be read \(ENOENT\)/);
});

test('deploy: sends only the committed files of one folder, with the version', async () => {
  const commit = git('rev-parse', 'HEAD');
  online.api = commit.slice(0, 12);
  const { code, output } = await deploy(['api']);
  assert.equal(code, 0, output);
  const sent = JSON.parse(readFileSync(join(box, 'sent.json'), 'utf8'));
  assert.deepEqual(sent.files.map((name) => name.replaceAll('\\', '/')).sort(), ['backend-nest', 'backend-nest/vercel.json']);
  assert.deepEqual([sent.VERCEL_ORG_ID, sent.VERCEL_PROJECT_ID], ['team_invented', 'prj_api']);
  assert.ok(sent.args.includes('--prod') && sent.args.includes(`RELEASE_VERSION=${commit.slice(0, 12)}`));
});

test('deploy: refuses the web app before its API, uncommitted changes and a failed build', async () => {
  online.api = 'old';
  assert.match((await deploy(['web'])).output, /Deploy the API first/);
  online.api = git('rev-parse', 'HEAD').slice(0, 12);
  const failed = await deploy(['web'], { VERCEL_FAILS: '1' });
  assert.equal(failed.code, 1);
  assert.match(failed.output, /did not accept this version/);
  writeFileSync(join(repo, 'frontend/vercel.json'), '{ }');
  assert.match((await deploy(['api'])).output, /Commit your changes first/);
  git('checkout', '--', 'frontend/vercel.json');
});

// Only Windows refuses to remove a folder that a program works in.
test('deploy: a folder that stays in use is a warning, and never hides a failed build', { skip: process.platform !== 'win32' }, async () => {
  const temp = join(box, 'temp');
  mkdirSync(temp);
  online.api = git('rev-parse', 'HEAD').slice(0, 12);
  const held = (ms, env = {}) => deploy(['api'], { TEMP: temp, TMP: temp, HOLD_MS: String(ms), ...env });
  const letGo = () => process.kill(Number(readFileSync(join(box, 'left.txt'), 'utf8')));

  const short = await held(1500);
  assert.equal(short.code, 0, short.output);
  assert.doesNotMatch(short.output, /WARNING/);
  assert.deepEqual(readdirSync(temp), []);

  const long = await held(60_000);
  letGo();
  assert.equal(long.code, 0, long.output);
  const [folder] = readdirSync(temp);
  assert.match(long.output, new RegExp(`WARNING: the temporary folder .*${folder} is still in use`));
  assert.match(long.output, /Version \w+ is online/);

  const failed = await held(60_000, { VERCEL_FAILS: '1' });
  letGo();
  assert.equal(failed.code, 1);
  assert.match(failed.output, /WARNING: the temporary folder/);
  assert.match(failed.output, /did not accept this version/);
  assert.doesNotMatch(failed.output, /is online at/);
});

test('deploy: a dry run sends nothing', async () => {
  rmSync(join(box, 'sent.json'), { force: true });
  const { code, output } = await deploy(['web', '--dry-run']);
  assert.equal(code, 0, output);
  assert.match(output, /1 files, 0\.0 MB/);
  assert.ok(!existsSync(join(box, 'sent.json')));
});

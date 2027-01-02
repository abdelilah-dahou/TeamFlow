// Puts the current commit online in one of the two Vercel projects, and waits until it answers.
//
//   node scripts/online/with.mjs <owner.env> node scripts/online/deploy.mjs api
//   node scripts/online/with.mjs <owner.env> node scripts/online/deploy.mjs web     after the API
//   --dry-run   only says what would be sent
//
// Only committed files of that one folder are sent, from a fresh copy, so a local .env can never go
// along. Vercel builds them; nothing is pushed to GitHub. Needs "vercel login", or VERCEL_TOKEN in CI.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERCEL_CLI } from './lib/target.mjs';

const PARTS = {
  api: { folder: 'backend-nest', project: 'VERCEL_API_PROJECT_ID', address: 'API_URL', path: '/api/health', header: 'x-api-version' },
  web: { folder: 'frontend', project: 'VERCEL_WEB_PROJECT_ID', address: 'WEB_URL', path: '/', header: 'x-web-version' },
};
const root = fileURLToPath(new URL('../..', import.meta.url));
const git = (...args) => execFileSync('git', ['-c', 'core.autocrlf=false', ...args], { cwd: root, encoding: 'utf8' }).trim();

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set`);
  return value;
}

async function onlineVersion({ address, path, header }) {
  try {
    const response = await fetch(new URL(path, required(address)), { signal: AbortSignal.timeout(20000) });
    await response.body?.cancel();
    return response.headers.get(header);
  } catch {
    return null;
  }
}

async function waitForVersion(part, version) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    if ((await onlineVersion(part)) === version) return;
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  throw new Error(`${process.env[part.address]} does not answer with version ${version}. Look at the deployment's logs in Vercel.`);
}

/** The committed files of one folder, unpacked in `copy`. */
function exportCommit(commit, folder, copy) {
  git('archive', '--format=tar', `--output=${join(copy, 'files.tar')}`, commit, folder);
  execFileSync('tar', ['-xf', 'files.tar'], { cwd: copy });
  rmSync(join(copy, 'files.tar'));
  const files = readdirSync(join(copy, folder), { recursive: true }).map((name) => statSync(join(copy, folder, name))).filter((file) => file.isFile());
  const size = files.reduce((sum, file) => sum + file.size, 0);
  console.log(`${files.length} files, ${(size / 1e6).toFixed(1)} MB, from commit ${commit.slice(0, 12)}.`);
}

function sendToVercel(copy, part, version) {
  const args = ['--yes', VERCEL_CLI, 'deploy', '--prod', '--yes', '--env', `RELEASE_VERSION=${version}`, '--build-env', `RELEASE_VERSION=${version}`];
  const env = { ...process.env, VERCEL_ORG_ID: required('VERCEL_ORG_ID'), VERCEL_PROJECT_ID: required(part.project) };
  const { status } = spawnSync('npx', args, { cwd: copy, env, stdio: 'inherit', shell: process.platform === 'win32' });
  if (status !== 0) throw new Error('Vercel did not accept this version. What was online stays online.');
}

/**
 * On Windows a program that Vercel's command line leaves behind can hold the folder for a while. That says
 * nothing about the version, so it is only a warning, and it never replaces the error of a failed build.
 */
async function removeCopy(copy) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return rmSync(copy, { recursive: true, force: true });
    } catch (error) {
      if (attempt === 10) return console.warn(`WARNING: the temporary folder ${copy} is still in use (${error.code}). It only holds the files that were sent; delete it later.`);
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
}

async function main([name, option]) {
  if (!Object.hasOwn(PARTS, name ?? '') || (option && option !== '--dry-run')) throw new Error('Use: deploy.mjs <api|web> [--dry-run]');
  if (git('status', '--porcelain', '--untracked-files=no')) throw new Error('Commit your changes first: only committed files go online.');
  const part = PARTS[name];
  const commit = git('rev-parse', 'HEAD');
  const version = commit.slice(0, 12);
  if (name === 'web' && !option && (await onlineVersion(PARTS.api)) !== version) {
    throw new Error('The API of this commit is not online yet. Deploy the API first.');
  }
  const copy = mkdtempSync(join(tmpdir(), 'teamflow-deploy-'));
  try {
    exportCommit(commit, part.folder, copy);
    if (option) return console.log('Dry run: nothing was sent.');
    sendToVercel(copy, part, version);
  } finally {
    await removeCopy(copy);
  }
  await waitForVersion(part, version);
  console.log(`Version ${version} is online at ${process.env[part.address]}.`);
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});

import { BRANCH, change, depsFor, github, newRepository, NOW, TOKEN } from '../../../test/fake-github.js';
import { VERIFICATION_WORKFLOW_PATH } from '../code/safe-path.js';
import { commitFiles } from '../github/commit-files.js';
import { failedSteps, type PendingVerification, type VerificationResult } from './result.js';
import { checkVerification, startVerification } from './verify-commit.js';
import { waitForVerification } from './wait.js';
import { VERIFICATION_WORKFLOW } from './workflow-file.js';

const PYTHON = { 'README.md': '# Shop\n', 'requirements.txt': 'pytest\n', 'app/totals.py': 'old\n' };
const RUNS = 'GET /actions/runs';

it('has no secret to give away: the test run reads the code and nothing else', () => {
  // A ticket or a file can talk an agent into code that runs here, so nothing worth stealing may be here.
  const permissions = VERIFICATION_WORKFLOW.split('\n').flatMap((line, at, all) => (/^\s*permissions:/.test(line) ? [line, all[at + 1]] : []));
  expect(permissions).toEqual(['permissions:', '  contents: read']);
  expect(VERIFICATION_WORKFLOW).not.toMatch(/\$\{\{/);
  expect(VERIFICATION_WORKFLOW).not.toMatch(/secrets|github\.token|GITHUB_TOKEN|GH_TOKEN|id-token|write|pull_request_target|workflow_run|self-hosted|environment:|^\s*env:/im);
});

type Change = Parameters<typeof change>[0];

/** A project with one commit an agent made. */
async function newProject(files: Record<string, string>, more: Change = {}) {
  const project = await newRepository(files);
  const { sha } = await commitFiles(project.repository, change({ verificationWorkflow: VERIFICATION_WORKFLOW, ...more }));
  return { ...project, sha };
}

// Making a repository takes seconds. Tests that only read use the same one.
const made = new Map<string, ReturnType<typeof newProject>>();
function sharedProject(files: Record<string, string>, more: Change) {
  const key = JSON.stringify([files, more, more && 'verificationWorkflow' in more]);
  if (!made.has(key)) made.set(key, newProject(files, more));
  return made.get(key)!;
}

/** Everything a workflow would do to check that commit, with a clock of its own. */
async function scenario(files: Record<string, string> = PYTHON, more: Change = {}, env: Record<string, string> = {}) {
  return watch(await sharedProject(files, more), env);
}

function watch(project: Awaited<ReturnType<typeof newProject>>, env: Record<string, string> = {}) {
  const { sha } = project;
  const deps = depsFor(project.raw.name, TOKEN, env);
  let now = NOW.getTime();
  deps.now = () => new Date(now);
  const sleeps: number[] = [];
  const sleep = async (ms: number) => {
    sleeps.push(ms);
    now += ms;
  };
  const check = (pending: PendingVerification) => checkVerification(deps, pending);
  const verify = async (commit = sha): Promise<VerificationResult> =>
    waitForVerification(await startVerification(deps, { projectId: 1, sha: commit, filesWritten: 1 }), check, sleep);
  github.calls = [];
  return { ...project, deps, verify, sleeps, waited: () => (now - NOW.getTime()) / 1000 };
}

/** GitHub's list of runs, decided by the number of the call. */
function runsAre(sha: string, answer: (call: number) => object[]) {
  let call = 0;
  github.before = (name) =>
    name === RUNS ? { status: 200, body: { workflow_runs: answer(call++).map((run) => ({ ...ourRun(sha), ...run })) } } : undefined;
}
const ourRun = (sha: string) => ({
  id: Number.parseInt(sha.slice(0, 8), 16), head_sha: sha, path: VERIFICATION_WORKFLOW_PATH, event: 'push',
  status: 'completed', conclusion: 'success', html_url: 'https://github.example/run',
});

describe('testing a commit through GitHub Actions', () => {
  it('green: passed, with its steps, and nothing to wait for', async () => {
    const { verify, sleeps } = await scenario();
    const result = await verify();
    expect(result).toMatchObject({ status: 'passed', executor: 'github_actions', reason: '' });
    expect(result.detailsUrl).toMatch(/^https:\/\/github\.com\/parity-owner\/shop-\d+\/actions\/runs\/1$/);
    expect(result.steps.map(({ name, conclusion, durationSeconds }) => [name, conclusion, durationSeconds])).toEqual([
      ['Checkout', 'success', 5], ['Build and test', 'success', 5],
    ]);
    expect(sleeps).toEqual([]);
  });

  it('red: failed, with the step and the end of its log', async () => {
    const { verify } = await scenario(PYTHON, { files: [{ path: 'app/totals.py', content: 'PARITY_FAIL_BUILD' }] });
    const result = await verify();
    expect(result).toMatchObject({ status: 'failed', reason: 'GitHub Actions verification failed at step(s): Build and test' });
    expect(failedSteps(result)).toHaveLength(1);
    expect(failedSteps(result)[0].outputTail).toContain('assert 3 == 4');
  });

  it('late: waits in short looks until the run starts and ends', async () => {
    const { sha, verify, sleeps, waited } = await scenario();
    runsAre(sha, (call) => (call < 5 ? [] : [{ status: call < 9 ? 'in_progress' : 'completed' }]));
    expect(await verify()).toMatchObject({ status: 'passed', durationSeconds: 135 });
    expect(sleeps).toEqual(Array(9).fill(15_000));
    expect(waited()).toBe(135);
  });

  it('missing: unverified two minutes later', async () => {
    const { sha, verify, waited } = await scenario(PYTHON, { files: [{ path: 'app/totals.py', content: 'PARITY_NO_RUN' }] });
    expect(await verify()).toMatchObject({
      status: 'unverified', reason: `the verification workflow did not start for commit ${sha.slice(0, 7)}`,
    });
    expect(waited()).toBe(120);
  });

  it('too slow: unverified after 420 seconds, or after the time in the settings', async () => {
    const slow = await scenario();
    runsAre(slow.sha, () => [{ status: 'in_progress', conclusion: null }]);
    expect(await slow.verify()).toMatchObject({
      status: 'unverified', reason: "GitHub Actions run timed out with status 'in_progress'", detailsUrl: 'https://github.example/run',
    });
    expect(slow.waited()).toBe(420);

    const short = await scenario(PYTHON, {}, { AGENT_VERIFY_TIMEOUT: '100' });
    runsAre(short.sha, () => [{ status: 'queued', conclusion: null }]);
    expect(await short.verify()).toMatchObject({ status: 'unverified' });
    expect(short.waited()).toBe(100);
  });

  it.each(['cancelled', 'timed_out', 'neutral', 'skipped', 'startup_failure', 'action_required', null])(
    'ended as %s: unverified',
    async (conclusion) => {
      const { sha, verify } = await scenario();
      runsAre(sha, () => [{ conclusion }]);
      expect(await verify()).toMatchObject({ status: 'unverified', reason: `GitHub Actions run concluded ${conclusion ?? 'missing'}` });
    },
  );

  it('does not count a green run of another commit or of another workflow', async () => {
    const { sha, verify } = await scenario();
    runsAre(sha, () => [{ head_sha: 'f'.repeat(40) }, { path: '.github/workflows/other.yml', name: 'TeamFlow Verification' }]);
    expect(await verify()).toMatchObject({ status: 'unverified', reason: expect.stringContaining('did not start') });
  });

  it('tells the red commit from the green one before it', async () => {
    const { repository, sha, verify } = watch(await newProject(PYTHON));
    const red = await commitFiles(repository, change({ files: [{ path: 'app/totals.py', content: 'PARITY_FAIL_BUILD' }], stepId: 'step-2' }));
    expect((await verify(red.sha)).status).toBe('failed');
    expect((await verify(sha)).status).toBe('passed');
  });

  it('prefers the run of the push', async () => {
    const { sha, verify } = await scenario();
    runsAre(sha, () => [{ event: 'workflow_dispatch', conclusion: 'cancelled' }, { event: 'pull_request', conclusion: 'cancelled' }, {}]);
    expect((await verify()).status).toBe('passed');
  });
});

describe('an agent cannot make its own test pass', () => {
  const GREEN = 'on: push\njobs: { verify: { runs-on: ubuntu-latest, steps: [{ run: "true" }] } }\n';
  const entry = { path: VERIFICATION_WORKFLOW_PATH, mode: '100644', type: 'blob', content: GREEN };

  it('its own version of the test run is not committed', async () => {
    const { repository, file, verify } = watch(await newProject(PYTHON));
    const again = await commitFiles(repository, change({
      files: [{ path: VERIFICATION_WORKFLOW_PATH, content: GREEN }, { path: 'app/totals.py', content: 'PARITY_FAIL_BUILD' }], stepId: 'step-2',
    }));
    expect(again.refused.map(({ path }) => path)).toEqual([VERIFICATION_WORKFLOW_PATH]);
    expect(file(VERIFICATION_WORKFLOW_PATH)?.trimEnd()).toBe(VERIFICATION_WORKFLOW.trimEnd());
    expect((await verify(again.sha)).status).toBe('failed');
  });

  it('a test run changed on its branch does not count, even when green', async () => {
    const { push, verify } = watch(await newProject(PYTHON));
    const sha = push(BRANCH, [entry]);
    expect(await verify(sha)).toMatchObject({ status: 'unverified', reason: expect.stringContaining('was changed on this branch') });
    expect(github.calls).not.toContain(RUNS);
  });

  it('a test run that is a link does not count', async () => {
    const { push, verify } = watch(await newProject(PYTHON));
    const sha = push(BRANCH, [{ ...entry, mode: '120000', content: '../../app/totals.py' }]);
    expect(await verify(sha)).toMatchObject({ status: 'unverified', reason: expect.stringContaining('has no TeamFlow verification workflow') });
  });

  it('a test run that people changed on the main branch does count', async () => {
    const { verify } = await scenario({ ...PYTHON, [VERIFICATION_WORKFLOW_PATH]: GREEN });
    expect((await verify()).status).toBe('passed');
  });

  it.each([{}, { scripts: { test: 'echo "Error: no test specified" && exit 1' } }])(
    'a green run that only installed packages does not count: %j',
    async (data) => {
      const { verify } = await scenario({ 'package.json': JSON.stringify(data) });
      expect(await verify()).toMatchObject({ status: 'unverified', reason: 'the project has no build and no test to run yet' });
    },
  );
});

describe('before any test run', () => {
  const start = (deps: any, sha = 'a'.repeat(40), filesWritten = 1) => startVerification(deps, { projectId: 1, sha, filesWritten });

  it('fails when nothing was written, without asking GitHub', async () => {
    expect(await start(depsFor('o/r'), undefined, 0)).toMatchObject({ status: 'failed', executor: 'none', reason: 'nothing was produced to verify' });
    expect(github.calls).toEqual([]);
  });

  it('fails on a broken package.json', async () => {
    const { verify } = await scenario({ 'web/package.json': '{' });
    expect(await verify()).toMatchObject({ status: 'failed', executor: 'static', reason: 'package.json in web is not valid JSON' });
  });

  it.each([
    ['there is nothing to build', { 'README.md': 'x' }, {}, {}, 'static', 'no build toolchain was detected; static checks cannot approve code'],
    ['it is turned off', PYTHON, {}, { AGENT_VERIFY_EXECUTOR: 'none' }, 'none', 'verification is disabled (AGENT_VERIFY_EXECUTOR=none)'],
    ['the project has no test run', PYTHON, { verificationWorkflow: undefined }, {}, 'github_actions', `the repository has no TeamFlow verification workflow at ${VERIFICATION_WORKFLOW_PATH}`],
  ])('is unverified when %s', async (_name, files, more, env, executor, reason) => {
    const { verify } = await scenario(files as Record<string, string>, more, env as Record<string, string>);
    expect(await verify()).toMatchObject({ status: 'unverified', executor, reason });
  });

  it('is unverified without a repository, without a token, or for an unknown commit', async () => {
    const { raw, verify } = await scenario();
    expect(await start(depsFor(''))).toMatchObject({ status: 'unverified', reason: expect.stringContaining('Connect or create') });
    expect(await start(depsFor(raw.name, TOKEN, {}, { isEnabled: false }))).toMatchObject({ status: 'unverified', reason: expect.stringContaining('not connected') });
    expect(await verify('a'.repeat(40))).toMatchObject({ status: 'unverified', reason: `commit aaaaaaa is not in ${raw.name}` });
  });
});

describe('when GitHub fails', () => {
  it('tries again at the next look, at the first one too', async () => {
    const { verify, sleeps } = await scenario();
    let failures = 3;
    github.before = () => (failures-- > 0 ? { status: 502 } : undefined);
    expect((await verify()).status).toBe('passed');
    expect(sleeps).toHaveLength(3);
  });

  it('is unverified when that never ends, or when the limit lasts too long', async () => {
    const down = await scenario();
    github.before = (call) => (call === RUNS ? { status: 503 } : undefined);
    expect(await down.verify()).toMatchObject({ status: 'unverified', reason: 'GitHub Actions verification error: GitHub returned HTTP 503' });
    expect(down.waited()).toBeLessThanOrEqual(420);

    const limited = await scenario();
    github.before = (call) => (call === RUNS ? { status: 429, headers: { 'retry-after': '3600' } } : undefined);
    expect(await limited.verify()).toMatchObject({ status: 'unverified' });
    expect(limited.sleeps).toEqual([]);
  });

  it('says so when only the log is missing, and never shows a token', async () => {
    const { sha, verify } = await scenario(PYTHON, { files: [{ path: 'app/totals.py', content: 'PARITY_FAIL_BUILD' }] }, { AGENT_VERIFY_OUTPUT_LIMIT: '70' });
    const LOG = `GET /actions/jobs/${Number.parseInt(sha.slice(0, 8), 16)}/logs`;
    github.before = (call) => (call === LOG ? { status: 404 } : undefined);
    expect(failedSteps(await verify())[0].outputTail).toContain('not be read: GitHub did not find');
    github.before = (call) => (call === LOG ? { status: 200, body: `${'😀'.repeat(200)}\0 token=${TOKEN} end` } : undefined);
    const tail = failedSteps(await verify())[0].outputTail;
    expect(tail).toContain('***');
    expect(tail).not.toContain(TOKEN);
    expect(tail).not.toContain('\0');
    expect(Buffer.from(tail, 'utf8').toString('utf8')).toBe(tail);
    expect(Array.from(tail)).toHaveLength(70);
  });
});

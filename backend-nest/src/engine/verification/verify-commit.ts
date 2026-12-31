import { createHash } from 'node:crypto';
import { VERIFICATION_WORKFLOW_PATH } from '../code/safe-path.js';
import type { EngineDeps } from '../deps.js';
import { GitHubError } from '../github/errors.js';
import { branchHead, readFile, readTree, type Tree } from '../github/read.js';
import { openProjectRepository, type Repository } from '../github/repository.js';
import { findRun, runSteps, type ActionsRun } from './actions-run.js';
import { detectPlan, packageFiles } from './plan.js';
import { failedSteps, type PendingVerification, type VerificationResult } from './result.js';
import { verificationSettings } from './settings.js';
import { VERIFICATION_WORKFLOW } from './workflow-file.js';

const CHECK_EVERY_MS = 15_000;
/** GitHub normally starts a run within seconds. Without one after this time, none will come. */
const START_LIMIT_MS = 120_000;

type Outcome = VerificationResult | PendingVerification;

const result = (
  status: VerificationResult['status'],
  executor: VerificationResult['executor'],
  reason: string,
  more: Partial<VerificationResult> = {},
): VerificationResult => ({ status, executor, reason, steps: [], durationSeconds: 0, detailsUrl: '', ...more });

const fileId = (content: string) =>
  createHash('sha1').update(`blob ${Buffer.byteLength(content)}\0${content}`).digest('hex');

/**
 * Why a green run of this commit would mean nothing; null when it counts. Agents may not write the
 * test run. Should one get through all the same, the changed file is seen here: it must be TeamFlow's
 * own, or what people already have on the main branch.
 */
async function whyNotTrusted(repository: Repository, tree: Tree): Promise<string | null> {
  const file = tree.files.get(VERIFICATION_WORKFLOW_PATH);
  if (!file?.mode.startsWith('100')) {
    return `the repository has no TeamFlow verification workflow at ${VERIFICATION_WORKFLOW_PATH}`;
  }
  if (file.sha === fileId(VERIFICATION_WORKFLOW)) return null;
  const main = await branchHead(repository, repository.defaultBranch);
  const accepted = main && (await readTree(repository, main)).files.get(VERIFICATION_WORKFLOW_PATH);
  if (accepted && accepted.sha === file.sha) return null;
  return `${VERIFICATION_WORKFLOW_PATH} was changed on this branch, so its result does not count`;
}

async function treeOf(repository: Repository, sha: string): Promise<Tree | null> {
  try {
    return await readTree(repository, sha);
  } catch (error) {
    if (error instanceof GitHubError && (error.status === 404 || error.status === 422)) return null;
    throw error;
  }
}

/** What the files alone decide; null when there is a test run to wait for. */
async function decideFromFiles(repository: Repository, sha: string): Promise<VerificationResult | null> {
  const tree = await treeOf(repository, sha);
  if (!tree) return result('unverified', 'github_actions', `commit ${sha.slice(0, 7)} is not in ${repository.fullName}`);
  const paths = [...tree.files.keys()];
  const packages = new Map<string, string | null>();
  for (const path of packageFiles(paths)) packages.set(path, await readFile(repository, tree, path));
  const plan = detectPlan(paths, (path) => packages.get(path) ?? null);
  if (plan.errors.length) return result('failed', 'static', plan.errors.join('; '));
  if (!plan.steps.length) {
    return result('unverified', 'static', 'no build toolchain was detected; static checks cannot approve code');
  }
  // GitHub would install the packages, do nothing else, and be green.
  if (!plan.steps.some(({ phase }) => phase === 'check')) {
    return result('unverified', 'static', 'the project has no build and no test to run yet');
  }
  if (verificationSettings(repository.deps.env).isOff) {
    return result('unverified', 'none', 'verification is disabled (AGENT_VERIFY_EXECUTOR=none)');
  }
  const problem = await whyNotTrusted(repository, tree);
  return problem ? result('unverified', 'github_actions', problem) : null;
}

/** Waits for the time GitHub gives when that is soon enough. No failure of GitHub ever counts as passed. */
function afterFailure(error: unknown, pending: PendingVerification, deps: EngineDeps): Outcome {
  if (!(error instanceof GitHubError)) throw error;
  const now = deps.now().getTime();
  const { timeoutMs } = verificationSettings(deps.env);
  if (error.retryAt && error.retryAt.getTime() < pending.startedAt + timeoutMs) {
    return { ...pending, waitMs: Math.max(error.retryAt.getTime() - now, 1000) };
  }
  const reason = `GitHub Actions verification error: ${error.message}`;
  return result('unverified', 'github_actions', reason, { durationSeconds: (now - pending.startedAt) / 1000 });
}

/**
 * First look at a commit an agent made: decided at once, or a test run to wait for with
 * `checkVerification`. Safe to run twice. A failure of GitHub is a result, never an exception.
 */
export async function startVerification(
  deps: EngineDeps,
  { projectId, sha, filesWritten }: { projectId: number; sha: string; filesWritten: number },
): Promise<Outcome> {
  if (!filesWritten) return result('failed', 'none', 'nothing was produced to verify');
  const startedAt = deps.now().getTime();
  return checkVerification(deps, { status: 'waiting', projectId, sha, startedAt, filesAccepted: false, waitMs: CHECK_EVERY_MS });
}

async function finished(repository: Repository, run: ActionsRun, durationSeconds: number): Promise<VerificationResult> {
  const steps = await runSteps(repository, run, verificationSettings(repository.deps.env).outputLimit);
  const more = { steps, durationSeconds, detailsUrl: run.html_url };
  if (run.conclusion === 'success') return result('passed', 'github_actions', '', more);
  if (run.conclusion !== 'failure') {
    return result('unverified', 'github_actions', `GitHub Actions run concluded ${run.conclusion ?? 'missing'}`, more);
  }
  const failed = result('failed', 'github_actions', 'GitHub Actions verification failed', more);
  const names = failedSteps(failed).map(({ name }) => name).join(', ');
  return names ? { ...failed, reason: `${failed.reason} at step(s): ${names}` } : failed;
}

/** One short look at the test run. The workflow sleeps between two of them; nothing runs meanwhile. */
export async function checkVerification(deps: EngineDeps, last: PendingVerification): Promise<Outcome> {
  const { projectId, sha, startedAt } = last;
  let pending = last;
  const { timeoutMs } = verificationSettings(deps.env);
  try {
    const repository = await openProjectRepository(deps, projectId);
    if (!pending.filesAccepted) {
      const decided = await decideFromFiles(repository, sha);
      if (decided) return decided;
      pending = { ...pending, filesAccepted: true };
    }
    const run = await findRun(repository, sha);
    const waited = deps.now().getTime() - startedAt;
    if (run?.status === 'completed') return await finished(repository, run, waited / 1000);
    const limit = run ? timeoutMs : Math.min(START_LIMIT_MS, timeoutMs);
    if (waited < limit) return { ...pending, waitMs: Math.min(CHECK_EVERY_MS, limit - waited) };
    const reason = run
      ? `GitHub Actions run timed out with status '${run.status}'`
      : `the verification workflow did not start for commit ${sha.slice(0, 7)}`;
    return result('unverified', 'github_actions', reason, { durationSeconds: waited / 1000, detailsUrl: run?.html_url ?? '' });
  } catch (error) {
    return afterFailure(error, pending, deps);
  }
}

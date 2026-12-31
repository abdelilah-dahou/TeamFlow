import type { RestEndpointMethodTypes } from '@octokit/rest';
import { VERIFICATION_WORKFLOW_PATH } from '../code/safe-path.js';
import { GitHubError, hideToken } from '../github/errors.js';
import type { Repository } from '../github/repository.js';
import type { StepResult } from './result.js';

export type ActionsRun = RestEndpointMethodTypes['actions']['listWorkflowRunsForRepo']['response']['data']['workflow_runs'][number];
type Job = RestEndpointMethodTypes['actions']['listJobsForWorkflowRun']['response']['data']['jobs'][number];

const FIRST_CHOICE = ['push', 'pull_request'];
const CONCLUSIONS: Record<string, StepResult['conclusion']> = {
  success: 'success', failure: 'failure', skipped: 'skipped', timed_out: 'timed_out',
};

/**
 * TeamFlow's test run for exactly this commit, or undefined while GitHub has none. A run of another
 * workflow or of another commit says nothing about this one, whatever its name or its result.
 */
export async function findRun({ client, at }: Repository, sha: string): Promise<ActionsRun | undefined> {
  const { data } = await client.actions.listWorkflowRunsForRepo({ ...at, head_sha: sha, per_page: 100 });
  const rank = ({ event }: ActionsRun) => (FIRST_CHOICE.includes(event) ? FIRST_CHOICE.indexOf(event) : FIRST_CHOICE.length);
  return data.workflow_runs
    .filter((run) => run.head_sha === sha && run.path?.replace(/^\/+/, '') === VERIFICATION_WORKFLOW_PATH)
    .sort((a, b) => rank(a) - rank(b))[0];
}

function secondsBetween(start?: string | null, end?: string | null): number {
  const seconds = (Date.parse(end ?? '') - Date.parse(start ?? '')) / 1000;
  return seconds > 0 ? Math.round(seconds * 100) / 100 : 0;
}

/** The last characters, whole ones, and none that the database refuses. */
const tailOf = (text: string, limit: number) => Array.from(text.replaceAll('\0', '').slice(-2 * limit)).slice(-limit).join('');

async function jobLog({ client, at }: Repository, jobId: number): Promise<string> {
  try {
    const { data } = await client.actions.downloadJobLogsForWorkflowRun({ ...at, job_id: jobId });
    return data instanceof ArrayBuffer ? Buffer.from(data).toString('utf8') : String(data);
  } catch (error) {
    if (!(error instanceof GitHubError)) throw error;
    return `The log could not be read: ${error.message}`;
  }
}

async function stepsOfJob(repository: Repository, job: Job, outputLimit: number): Promise<StepResult[]> {
  const hide = (text: string) => hideToken(text, repository.token, repository.deps.env);
  const steps = (job.steps ?? []).map((step): StepResult => ({
    name: hide(step.name || 'unnamed step'),
    conclusion: CONCLUSIONS[step.conclusion ?? ''] ?? 'error',
    durationSeconds: secondsBetween(step.started_at, step.completed_at),
    outputTail: '',
  }));
  const failed = steps.find(({ conclusion }) => conclusion === 'failure');
  const shownAt = failed ?? (job.conclusion === 'failure' ? steps[0] : undefined);
  // Hidden before it is cut: half a token would not be recognized.
  if (shownAt) shownAt.outputTail = tailOf(hide(await jobLog(repository, job.id)), outputLimit);
  return steps;
}

/** What the run did, with the end of the log where it failed. */
export async function runSteps(repository: Repository, run: ActionsRun, outputLimit: number): Promise<StepResult[]> {
  const { client, at } = repository;
  const { data } = await client.actions.listJobsForWorkflowRun({ ...at, run_id: run.id, per_page: 100 });
  const steps: StepResult[] = [];
  for (const job of data.jobs) steps.push(...(await stepsOfJob(repository, job, outputLimit)));
  return steps;
}

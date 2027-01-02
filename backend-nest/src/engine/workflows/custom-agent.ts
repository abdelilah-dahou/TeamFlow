import { getStepMetadata, RetryableError, sleep } from 'workflow';
import { askModel, beginRun, reportBack, type Asked } from '../custom-agent/run.js';
import { engineDeps } from '../deps.js';
import { GitHubError } from '../github/errors.js';
import type { ModelProgress } from '../model/generate-text.js';
import { logError } from '../safety/log-error.js';
import { stopRun } from '../stop-run.js';

async function begin(traceId: number): Promise<ModelProgress | null> {
  'use step';
  return beginRun(engineDeps(), traceId);
}

async function ask(traceId: number, progress: ModelProgress): Promise<Asked> {
  'use step';
  return askModel(engineDeps(), traceId, progress);
}
// Which attempts make sense is decided inside, so a crash never pays for the same answer again.
ask.maxRetries = 0;

async function report(traceId: number, startedAt: number): Promise<void> {
  'use step';
  const { attempt, maxAttempts } = getStepMetadata();
  try {
    await reportBack(engineDeps(), traceId, startedAt, attempt >= maxAttempts);
  } catch (error) {
    if (error instanceof GitHubError && error.retryAt) throw new RetryableError(error.message, { retryAfter: error.retryAt });
    throw error;
  }
}

async function giveUp(traceId: number, error: unknown): Promise<void> {
  'use step';
  logError(`Run ${traceId} stopped:`, error);
  await stopRun(engineDeps(), traceId, 'Something went wrong in TeamFlow. The details are in its log.');
}

/** A ticket goes to the custom agent it is assigned to, and comes back as a comment to review. */
export async function customAgentWorkflow(traceId: number) {
  'use workflow';
  try {
    let progress = await begin(traceId);
    while (progress) {
      const asked = await ask(traceId, progress);
      if (asked === 'stopped') return;
      if (asked === 'answered') return await report(traceId, progress.startedAt);
      progress = asked.next;
      if (asked.waitMs) await sleep(asked.waitMs);
    }
  } catch (error) {
    await giveUp(traceId, error);
  }
}

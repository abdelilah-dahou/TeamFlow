import { getStepMetadata, RetryableError, sleep } from 'workflow';
import { engineDeps } from '../deps.js';
import { GitHubError } from '../github/errors.js';
import type { Turn } from '../graph/graph-state.js';
import { lookAtTests, startTests } from '../graph/qa.js';
import { askForRelease } from '../graph/release-gate.js';
import { beginRun, failRun } from '../graph/turns.js';
import type { ModelProgress } from '../model/generate-text.js';
import type { PendingVerification } from '../verification/result.js';
import { waitForVerification } from '../verification/wait.js';

/** The steps that the graph and the chain have in common. */

export async function begin(traceId: number) {
  'use step';
  return beginRun(engineDeps(), traceId);
}

async function test(traceId: number, turn: Turn) {
  'use step';
  return startTests(engineDeps(), traceId, turn);
}

async function look(traceId: number, turn: Turn, pending: PendingVerification) {
  'use step';
  return lookAtTests(engineDeps(), traceId, turn, pending);
}

export async function release(traceId: number, turn: Turn) {
  'use step';
  return withPause(({ isLastTry }) => askForRelease(engineDeps(), traceId, turn, isLastTry));
}

export async function fail(traceId: number) {
  'use step';
  await failRun(engineDeps(), traceId);
}

/** For the body of a step that talks to GitHub, which says when it may be asked again. */
export async function withPause<T>(work: (step: { stepId: string; isLastTry: boolean }) => Promise<T>): Promise<T> {
  const { stepId, attempt, maxAttempts } = getStepMetadata();
  try {
    return await work({ stepId, isLastTry: attempt >= maxAttempts });
  } catch (error) {
    throw error instanceof GitHubError && error.retryAt ? new RetryableError(error.message, { retryAfter: error.retryAt }) : error;
  }
}

/** Part of a workflow: one request to the model per step, with pauses between them, until there is an answer or none will come. */
export async function askUntilDone(ask: (progress: ModelProgress | null) => Promise<{ next: ModelProgress; waitMs: number } | null>) {
  let step = await ask(null);
  while (step) {
    if (step.waitMs) await sleep(step.waitMs);
    step = await ask(step.next);
  }
}

/** Part of a workflow: waits until the tests have a result. */
export async function waitForTests(traceId: number, turn: Turn) {
  await waitForVerification(await test(traceId, turn), (pending) => look(traceId, turn, pending), (ms) => sleep(ms));
}

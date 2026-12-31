import { getStepMetadata, RetryableError, sleep } from 'workflow';
import { engineDeps } from '../deps.js';
import { GitHubError } from '../github/errors.js';
import { askDeveloper, handInWork, startWork } from '../graph/developer.js';
import type { Turn } from '../graph/graph-state.js';
import { takeLeadTurn, takeSeoTurn } from '../graph/lead.js';
import { lookAtTests, reportTests, startTests } from '../graph/qa.js';
import { askForRelease } from '../graph/release-gate.js';
import { beginRun, failRun } from '../graph/turns.js';
import type { ModelProgress } from '../model/generate-text.js';
import type { PendingVerification } from '../verification/result.js';
import { waitForVerification } from '../verification/wait.js';

async function begin(traceId: number) {
  'use step';
  return beginRun(engineDeps(), traceId);
}

async function plan(traceId: number, turn: Turn) {
  'use step';
  return turn.node === 'seo' ? takeSeoTurn(engineDeps(), traceId, turn) : takeLeadTurn(engineDeps(), traceId, turn);
}

async function start(traceId: number, turn: Turn) {
  'use step';
  await startWork(engineDeps(), traceId, turn);
}

async function ask(traceId: number, turn: Turn, progress: ModelProgress | null) {
  'use step';
  return askDeveloper(engineDeps(), traceId, turn, progress);
}
// Its own rules decide about a second request, which costs money.
ask.maxRetries = 0;

async function handIn(traceId: number, turn: Turn) {
  'use step';
  const { stepId, attempt, maxAttempts } = getStepMetadata();
  try {
    return await handInWork(engineDeps(), traceId, turn, { stepId, isLastTry: attempt >= maxAttempts });
  } catch (error) {
    throw withPause(error);
  }
}

async function test(traceId: number, turn: Turn) {
  'use step';
  return startTests(engineDeps(), traceId, turn);
}

async function look(traceId: number, turn: Turn, pending: PendingVerification) {
  'use step';
  return lookAtTests(engineDeps(), traceId, turn, pending);
}

async function report(traceId: number, turn: Turn) {
  'use step';
  return reportTests(engineDeps(), traceId, turn, getStepMetadata().stepId);
}

async function release(traceId: number, turn: Turn) {
  'use step';
  const { attempt, maxAttempts } = getStepMetadata();
  try {
    return await askForRelease(engineDeps(), traceId, turn, attempt >= maxAttempts);
  } catch (error) {
    throw withPause(error);
  }
}

async function fail(traceId: number) {
  'use step';
  await failRun(engineDeps(), traceId);
}

/** GitHub says when it may be asked again. */
function withPause(error: unknown) {
  return error instanceof GitHubError && error.retryAt ? new RetryableError(error.message, { retryAfter: error.retryAt }) : error;
}

async function develop(traceId: number, turn: Turn) {
  await start(traceId, turn);
  let step = await ask(traceId, turn, null);
  while (step) {
    if (step.waitMs) await sleep(step.waitMs);
    step = await ask(traceId, turn, step.next);
  }
  return handIn(traceId, turn);
}

async function verify(traceId: number, turn: Turn) {
  await waitForVerification(await test(traceId, turn), (pending) => look(traceId, turn, pending), (ms) => sleep(ms));
  return report(traceId, turn);
}

/** The agents work on a ticket in turns until one of them says who is next: nobody. */
export async function graphWorkflow(traceId: number) {
  'use workflow';
  try {
    let turn = await begin(traceId);
    while (turn) {
      if (turn.node === 'developer') turn = await develop(traceId, turn);
      else if (turn.node === 'qa') turn = await verify(traceId, turn);
      else if (turn.node === 'release') turn = await release(traceId, turn);
      else turn = await plan(traceId, turn);
    }
  } catch (error) {
    await fail(traceId);
    throw error;
  }
}

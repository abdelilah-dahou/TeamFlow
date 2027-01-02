import { getStepMetadata, RetryableError, sleep } from 'workflow';
import { engineDeps } from '../deps.js';
import { GitHubError } from '../github/errors.js';
import type { ModelProgress } from '../model/generate-text.js';
import { publishAnswer } from '../prompt/publish.js';
import { askAgent, beginRun, failRun, finishRun, prepareAgent } from '../prompt/run.js';

async function begin(traceId: number) {
  'use step';
  return beginRun(engineDeps(), traceId);
}

async function prepare(traceId: number, agentKey: string) {
  'use step';
  await prepareAgent(engineDeps(), traceId, agentKey);
}

async function ask(traceId: number, agentKey: string, progress: ModelProgress | null) {
  'use step';
  return askAgent(engineDeps(), traceId, agentKey, progress);
}
// Its own rules decide about a second request, which costs money.
ask.maxRetries = 0;

async function publish(traceId: number, agentKey: string) {
  'use step';
  const { stepId, attempt, maxAttempts } = getStepMetadata();
  try {
    await publishAnswer(engineDeps(), traceId, agentKey, { stepId, isLastTry: attempt >= maxAttempts });
  } catch (error) {
    if (error instanceof GitHubError && error.retryAt) throw new RetryableError(error.message, { retryAfter: error.retryAt });
    throw error;
  }
}

async function finish(traceId: number) {
  'use step';
  await finishRun(engineDeps(), traceId);
}

async function fail(traceId: number) {
  'use step';
  await failRun(engineDeps(), traceId);
}

/** The agents mentioned in a comment answer one after another, so that each reads the ones before. */
export async function promptWorkflow(traceId: number) {
  'use workflow';
  try {
    for (const agentKey of await begin(traceId)) {
      await prepare(traceId, agentKey);
      let step = await ask(traceId, agentKey, null);
      while (step) {
        if (step.waitMs) await sleep(step.waitMs);
        step = await ask(traceId, agentKey, step.next);
      }
      await publish(traceId, agentKey);
    }
    await finish(traceId);
  } catch (error) {
    await fail(traceId);
    throw error;
  }
}

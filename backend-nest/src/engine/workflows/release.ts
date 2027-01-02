import { getStepMetadata, RetryableError, sleep } from 'workflow';
import { engineDeps } from '../deps.js';
import { GitHubError } from '../github/errors.js';
import { beginRelease, deployRelease, finishRelease, mergeRelease } from '../release/run-release.js';

async function begin(approvalId: number) {
  'use step';
  return beginRelease(engineDeps(), approvalId);
}

async function merge(approvalId: number) {
  'use step';
  const { attempt, maxAttempts } = getStepMetadata();
  try {
    return await mergeRelease(engineDeps(), approvalId, attempt >= maxAttempts);
  } catch (error) {
    if (error instanceof GitHubError && error.retryAt) throw new RetryableError(error.message, { retryAfter: error.retryAt });
    throw error;
  }
}

async function deploy(approvalId: number) {
  'use step';
  return deployRelease(engineDeps(), approvalId);
}

async function finish(approvalId: number) {
  'use step';
  await finishRelease(engineDeps(), approvalId);
}

/** Merges an approved release, asks for its deployment and reports. Gets the approval's id and nothing else. */
export async function releaseWorkflow(approvalId: number) {
  'use workflow';
  try {
    if (!(await begin(approvalId))) return;
    if (await merge(approvalId)) {
      let waitMs = await deploy(approvalId);
      while (waitMs) {
        await sleep(waitMs);
        waitMs = await deploy(approvalId);
      }
    }
    await finish(approvalId);
  } catch (error) {
    await finish(approvalId);
    throw error;
  }
}

import type { PendingVerification } from './result.js';

/**
 * The loop of a workflow around `checkVerification`. `check` is a workflow step and `sleep` the one
 * of the workflow package. This file runs inside the workflow itself, so it may import types only.
 */
export async function waitForVerification<Result extends { status: string }>(
  first: Result | PendingVerification,
  check: (pending: PendingVerification) => Promise<Result | PendingVerification>,
  sleep: (ms: number) => Promise<void>,
): Promise<Result> {
  let state = first;
  while (isWaiting(state)) {
    await sleep(state.waitMs);
    state = await check(state);
  }
  return state;
}

const isWaiting = (state: { status: string }): state is PendingVerification => state.status === 'waiting';

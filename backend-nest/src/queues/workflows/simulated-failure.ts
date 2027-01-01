import { FatalError, getWorkflowMetadata } from 'workflow';
import { engineDeps } from '../../engine/deps.js';

export const TEST_FAILURE = 'test-failure';

async function breakDown(message: string) {
  'use step';
  throw new FatalError(message);
}

async function record(runId: string, message: string) {
  'use step';
  const { db } = engineDeps();
  // The step can run twice; the row is there once.
  if (await db.deadLetter.findFirst({ where: { taskId: runId } })) return;
  await db.deadLetter.create({
    data: { taskId: runId, taskName: TEST_FAILURE, kwargs: { message }, exceptionClass: 'Test failure', exceptionMessage: message },
  });
}

/** Fails on purpose, in the background as a real run would, so that people can see the queues page work. */
export async function simulatedFailureWorkflow(message: string) {
  'use workflow';
  const { workflowRunId } = getWorkflowMetadata();
  try {
    await breakDown(message);
  } catch {
    await record(workflowRunId, message);
  }
}

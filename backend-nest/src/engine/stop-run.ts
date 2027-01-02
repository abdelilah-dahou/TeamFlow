import type { Prisma } from '../generated/prisma/client.js';
import { inTransaction, type EngineDeps } from './deps.js';
import { recordAgentEvent } from './events/agent-events.js';

/** Ends a run that cannot go on, and says why on the ticket. A run that has ended stays as it is. */
export async function stopRun(deps: EngineDeps, traceId: number, reason: string): Promise<void> {
  await inTransaction(deps, async (tx) => {
    const run = await tx.db.agentExecutionTrace.findUnique({ where: { id: traceId } });
    if (!run) return;
    const { count } = await tx.db.agentExecutionTrace.updateMany({
      where: { id: traceId, status: 'running' },
      data: {
        status: 'failed',
        finishedAt: deps.now(),
        graphState: { ...(run.graphState as Prisma.JsonObject), error: reason, phase: 'failed' },
      },
    });
    if (!count) return;
    await recordAgentEvent(tx, {
      taskId: run.taskId,
      traceId,
      sessionId: run.sessionId,
      type: 'failed',
      message: `The agent run stopped because: ${reason}`,
      currentWork: 'Run failed',
      remainingWork: ['resolve the blocker', 'retry the run'],
      stepKey: `run:${traceId}:failed`,
    });
  });
}

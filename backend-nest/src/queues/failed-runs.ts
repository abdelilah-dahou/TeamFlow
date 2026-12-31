import type { DeadLetter, Prisma } from '../generated/prisma/client.js';
import type { EngineDeps } from '../engine/deps.js';

export const RUN_QUEUE = 'agent-runs';

/** Any number, but the same everywhere: it names the lock below. The run launcher has its own. */
const LOCK = 714002;

/** What a run that ended badly is called, by the phase it stopped in. */
const REASONS: Record<string, [name: string, message: string]> = {
  timed_out: ['Timed out', 'The run reported nothing for 20 minutes, so it was ended.'],
  start_failed: ['Could not start', 'The background work for this run could not be started.'],
  no_answer: ['No answer', 'The language model gave no answer.'],
};
const FAILED: [string, string] = ['Run failed', 'The run stopped because of an error. Its details are in the log.'];

const FIELDS = {
  task: { select: { projectId: true, organizationId: true } },
  events: { where: { eventType: 'failed' }, orderBy: { id: 'desc' }, take: 1, select: { message: true } },
} satisfies Prisma.AgentExecutionTraceInclude;

type FailedRun = Prisma.AgentExecutionTraceGetPayload<{ include: typeof FIELDS }>;

function toFailure(run: FailedRun): Prisma.DeadLetterCreateManyInput {
  const { phase, error } = run.graphState as { phase?: string; error?: string };
  const [name, message] = REASONS[phase ?? ''] ?? FAILED;
  return {
    traceId: run.id,
    taskId: run.workflowRunId ?? `run-${run.id}`,
    taskName: run.kind,
    queueName: RUN_QUEUE,
    kwargs: { ticket_id: run.taskId, project_id: run.task.projectId, workspace_id: run.task.organizationId },
    exceptionClass: name,
    exceptionMessage: error || run.events[0]?.message || message,
    createdAt: run.finishedAt ?? run.createdAt,
  };
}

/**
 * Gives every failed run its row in the list of failures. It is done when somebody looks, not
 * where runs end: a run whose worker died cannot report itself. A failure whose ticket was worked
 * on again since is settled, so that "run all again" does not do the same work twice. Answers to
 * comments are separate questions: a later one settles nothing.
 */
export async function collectFailedRuns(deps: Pick<EngineDeps, 'db'>): Promise<void> {
  await deps.db.$transaction(async (tx) => {
    // The page asks for its numbers and its list at the same moment.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${LOCK}::bigint)`;
    const runs = await tx.agentExecutionTrace.findMany({
      where: { status: 'failed', deadLetters: { none: {} } },
      include: FIELDS,
      orderBy: { id: 'asc' },
      take: 500,
    });
    if (runs.length) await tx.deadLetter.createMany({ data: runs.map(toFailure) });
    await tx.$executeRaw`
      UPDATE queues_deadlettermessage AS failure SET status = 'resolved', updated_at = now()
      FROM agents_agentexecutiontrace AS run
      WHERE failure.trace_id = run.id AND failure.status = 'pending' AND run.kind <> 'prompt'
        AND EXISTS (
          SELECT 1 FROM agents_agentexecutiontrace AS later
          WHERE later.task_id = run.task_id AND later.id > run.id AND later.kind <> 'prompt'
        )`;
  });
}

export function toDeadLetter(row: DeadLetter) {
  return {
    id: row.id,
    task_id: row.taskId,
    task_name: row.taskName,
    queue_name: row.queueName,
    payload: row.payload,
    args: row.args,
    kwargs: row.kwargs,
    status: row.status,
    exception_class: row.exceptionClass,
    exception_message: row.exceptionMessage,
    traceback: row.traceback,
    retry_count: row.retryCount,
    created_at: row.createdAt.toISOString(),
    last_replayed_at: row.lastReplayedAt?.toISOString() ?? null,
  };
}

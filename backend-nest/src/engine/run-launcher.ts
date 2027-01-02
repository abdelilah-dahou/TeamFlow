import { randomBytes } from 'node:crypto';
import { start } from 'workflow/api';
import { HookConflictError } from 'workflow/errors';
import type { AgentExecutionTrace, Prisma } from '../generated/prisma/client.js';
import type { EngineDeps } from './deps.js';
import { recordAgentEvent } from './events/agent-events.js';
import { logError } from './safety/log-error.js';
import {
  lacksRepository,
  NO_REPOSITORY,
  REPOSITORY_RULE_FIELDS,
  type RunKind,
} from './repository-rule.js';
import { oneStartAtATime, refuseWhenOff, refuseWithoutAi, RunRefusedError, takePlace } from './run-limits.js';
import { RUN_WORKFLOWS } from './workflows/index.js';

/** A run without news for this long is dead: its worker is gone. Same limit as before. */
const STALE_AFTER_MS = 20 * 60 * 1000;

/**
 * Start a workflow at most once per key while its run lives. Every background start in
 * TeamFlow goes through this file, so the workflow engine can be replaced in one place.
 */
export async function startOnce<Args extends unknown[]>(
  workflow: (...args: Args) => Promise<unknown>,
  args: Args,
  key: string,
): Promise<string> {
  try {
    return (await start(workflow, args, { hook: { token: key } })).runId;
  } catch (error) {
    if (HookConflictError.is(error) && error.conflictingRunId) return error.conflictingRunId;
    throw error;
  }
}

export interface RunRequest {
  taskId: number;
  kind: RunKind;
  state?: Prisma.JsonObject;
  /** What the live feed says before the workflow has begun. */
  queued?: { message: string; remainingWork: string[] };
}

/**
 * Create a run row for a ticket and start its workflow. Returns the running run instead when
 * the ticket already has one; the database allows only one, so two clicks cannot start two.
 */
export async function launchRun(
  deps: EngineDeps,
  request: RunRequest,
): Promise<{ trace: AgentExecutionTrace; alreadyRunning: boolean }> {
  const { taskId, kind } = request;
  const workflow = RUN_WORKFLOWS[kind];
  refuseWhenOff(deps.env);
  if (!workflow) throw new RunRefusedError('not_available', 'Agent runs are not available right now.');
  const ticket = await deps.db.task.findUnique({
    where: { id: taskId },
    include: { ...REPOSITORY_RULE_FIELDS, project: { select: { githubRepo: true, organizationId: true } } },
  });
  if (!ticket) throw new RunRefusedError('no_ticket', `Task #${taskId} not found`);
  const organizationId = ticket.organizationId ?? ticket.project.organizationId;
  await refuseWithoutAi(deps, organizationId);
  if (lacksRepository(kind, ticket)) throw new RunRefusedError('no_repository', NO_REPOSITORY);

  // Those of every ticket: a run that died must not hold a place.
  await failStaleRuns(deps);
  const created = await createRun(deps, request, organizationId);
  if (!created) return { trace: await runningRun(deps, request), alreadyRunning: true };

  try {
    if (request.queued) await announce(deps, created, request.queued);
    const workflowRunId = await startOnce(workflow, [created.id], `run:${created.id}`);
    const trace = await deps.db.agentExecutionTrace.update({ where: { id: created.id }, data: { workflowRunId } });
    return { trace, alreadyRunning: false };
  } catch (error) {
    await failRuns(deps, { id: created.id }, 'start_failed');
    logError(`Run ${created.id} could not be started.`, error, deps.env);
    throw new RunRefusedError('start_failed', 'The run could not be started. Try again in a moment.');
  }
}

function announce(deps: EngineDeps, run: AgentExecutionTrace, queued: NonNullable<RunRequest['queued']>) {
  const { id: traceId, taskId, sessionId } = run;
  return recordAgentEvent(deps, {
    ...queued, taskId, traceId, sessionId,
    type: 'queued', currentWork: 'Waiting for worker capacity', stepKey: `run:${traceId}:queued`,
  });
}

/** Marks runs that stopped reporting as failed, so their ticket can be run again. */
export async function failStaleRuns(deps: EngineDeps, where: { taskId?: number } = {}): Promise<number> {
  const createdAt = { lt: new Date(deps.now().getTime() - STALE_AFTER_MS) };
  return failRuns(deps, { ...where, createdAt }, 'timed_out');
}

async function failRuns(deps: EngineDeps, where: Prisma.AgentExecutionTraceWhereInput, phase: string) {
  const runs = await deps.db.agentExecutionTrace.findMany({ where: { ...where, status: 'running' } });
  for (const { id, graphState } of runs) {
    // "running" again: the run may have ended since it was read.
    await deps.db.agentExecutionTrace.updateMany({
      where: { id, status: 'running' },
      data: { status: 'failed', finishedAt: deps.now(), graphState: { ...(graphState as Prisma.JsonObject), phase } },
    });
  }
  return runs.length;
}

/** Null when something runs on the ticket that this run may not work next to. */
async function createRun(
  deps: EngineDeps,
  { taskId, kind, state }: RunRequest,
  organizationId: number | null,
) {
  const sessionId = `${kind}-task-${taskId}-${randomBytes(5).toString('hex')}`;
  try {
    return await deps.db.$transaction(async (tx) => {
      await oneStartAtATime(tx);
      if (await tx.agentExecutionTrace.findFirst({ where: inTheWay(taskId, kind) })) return null;
      await takePlace(tx, deps, organizationId);
      return tx.agentExecutionTrace.create({
        data: { taskId, kind, sessionId, graphState: { ...state, mode: kind, phase: 'queued' } },
      });
    });
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') return null;
    throw error;
  }
}

/** A run starts next to an answer to a comment, but such an answer starts next to nothing. */
const inTheWay = (taskId: number, kind: RunKind) => ({ taskId, status: 'running', ...(kind !== 'prompt' && { kind: { not: 'prompt' } }) });

async function runningRun(deps: EngineDeps, { taskId, kind }: RunRequest) {
  const trace = await deps.db.agentExecutionTrace.findFirst({ where: inTheWay(taskId, kind) });
  // It ended between the two questions.
  if (!trace) throw new RunRefusedError('start_failed', 'The previous run has just ended. Try again.');
  return trace;
}

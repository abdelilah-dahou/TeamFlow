import { randomUUID } from 'node:crypto';
import type { AgentExecutionTrace, DeadLetter, Prisma } from '../generated/prisma/client.js';
import type { EngineDeps } from '../engine/deps.js';
import type { RunKind } from '../engine/repository-rule.js';
import { launchRun, startOnce } from '../engine/run-launcher.js';
import { RunRefusedError } from '../engine/run-limits.js';
import { simulatedFailureWorkflow, TEST_FAILURE } from './workflows/simulated-failure.js';

/** Why a failure was not run again, in words for the person who asked. */
export class NotRunAgainError extends Error {}

export const startTestFailure = (message: string) =>
  startOnce(simulatedFailureWorkflow, [message], `${TEST_FAILURE}:${randomUUID()}`);

type State = Prisma.JsonObject & { agents?: string[]; responses?: number };

/** What a new run of this kind must know. The rest of the old state is about work that ended. */
function freshState({ kind, graphState, steps }: AgentExecutionTrace): Prisma.JsonObject {
  const old = graphState as State;
  switch (kind) {
    case 'custom':
      return { custom_agent_id: old.custom_agent_id, agents: old.agents };
    case 'prompt': {
      const done = new Set((steps as { node?: string }[]).map(({ node }) => node));
      const agents = old.agents ?? [];
      const left = old.responses || old.answered ? agents.filter((key) => !done.has(key)) : agents;
      // Nobody is asking now: a comment that ordered a deployment must not start one later.
      return { prompt: old.prompt, agents: left.length ? left : agents, askedBy: 0, deployment: 'none', answered: 0 };
    }
    case 'chain':
      return { instruction: old.instruction ?? '' };
    default:
      return {};
  }
}

async function runTicketAgain(deps: EngineDeps, traceId: number | null): Promise<string> {
  const run = traceId ? await deps.db.agentExecutionTrace.findUnique({ where: { id: traceId } }) : null;
  if (!run) throw new NotRunAgainError('The ticket of this run was deleted, so it cannot be run again.');
  if (run.kind === 'release') throw new NotRunAgainError('A release needs a new approval, so it cannot be run again from here.');
  if (await deps.db.agentExecutionTrace.findFirst({ where: { taskId: run.taskId, status: 'running' }, select: { id: true } })) {
    throw new NotRunAgainError('Agents are working on this ticket right now.');
  }
  const { trace, alreadyRunning } = await launchRun(deps, { taskId: run.taskId, kind: run.kind as RunKind, state: freshState(run) });
  if (alreadyRunning) throw new NotRunAgainError('Agents are working on this ticket right now.');
  return trace.workflowRunId ?? `run-${trace.id}`;
}

function startAgain(deps: EngineDeps, failure: DeadLetter): Promise<string> {
  if (failure.taskName !== TEST_FAILURE) return runTicketAgain(deps, failure.traceId);
  return startTestFailure(failure.exceptionMessage);
}

/** Starts the same kind of run again. Two clicks start one: the row can be claimed only once. */
export async function runAgain(deps: EngineDeps, failure: DeadLetter): Promise<string> {
  const claimed = await deps.db.deadLetter.updateMany({ where: { id: failure.id, status: 'pending' }, data: { status: 'replayed' } });
  if (!claimed.count) throw new NotRunAgainError('This failure was run again or discarded already.');
  try {
    const runId = await startAgain(deps, failure);
    await deps.db.deadLetter.update({
      where: { id: failure.id },
      data: { retryCount: { increment: 1 }, lastReplayedAt: deps.now() },
    });
    return runId;
  } catch (error) {
    await deps.db.deadLetter.update({ where: { id: failure.id }, data: { status: 'pending' } });
    if (error instanceof RunRefusedError) throw new NotRunAgainError(error.message);
    throw error;
  }
}

import { randomBytes } from 'node:crypto';
import type { Prisma } from '../../generated/prisma/client.js';
import { recordInTransaction } from '../contributions/record.js';
import { commentOn } from '../contributions/ticket-work.js';
import { inTransaction, type EngineDeps } from '../deps.js';
import { recordAgentEvent } from '../events/agent-events.js';
import { GitHubError } from '../github/errors.js';
import { commitTicketAnswer } from '../github/ticket-change.js';
import { ModelUnavailableError } from '../model/errors.js';
import { attemptModel, firstAttempt, type ModelProgress } from '../model/generate-text.js';
import type { ModelResult } from '../model/types.js';
import { findSimilar } from '../rag/knowledge.js';
import { stripCardMarkers, withoutNul } from '../safety/text-safety.js';
import { stopRun } from '../stop-run.js';
import { handOverForReview } from './hand-over.js';
import { systemPrompt, ticketPrompt } from './prompts.js';

/**
 * One ticket through the custom agent it is assigned to, in the steps of the workflow
 * ../workflows/custom-agent.ts. Each function reads what it needs again and stops by itself
 * when the run has ended meanwhile. Texts stay in the database, never in the workflow.
 */

const TIME_LIMIT_MS = 15 * 60 * 1000;
const COMMENTS = 10;
const FILES = 3;
const GONE_BEFORE = 'The agent was turned off or removed before it started.';
const GONE_SINCE = 'The agent was turned off or removed while it was working.';

/** Null when there is nothing more to do; the reason is then already on the ticket. */
async function openRun(deps: EngineDeps, traceId: number, gone = GONE_SINCE) {
  const trace = await deps.db.agentExecutionTrace.findUnique({
    where: { id: traceId, status: 'running' },
    include: { task: { include: { project: { select: { name: true } } } } },
  });
  if (!trace) return null;
  const { custom_agent_id: id } = trace.graphState as { custom_agent_id?: number };
  const { organizationId } = trace.task;
  const agent = id && organizationId
    ? await deps.db.customAgent.findFirst({ where: { id, user: { organizationId, isActive: true } }, include: { user: true } })
    : null;
  if (agent && organizationId) return { trace, agent, ticket: trace.task, organizationId };
  await stopRun(deps, traceId, gone);
  return null;
}

type OpenRun = NonNullable<Awaited<ReturnType<typeof openRun>>>;

const eventOf = ({ trace, agent, ticket }: OpenRun, name: string) => ({
  taskId: ticket.id,
  traceId: trace.id,
  sessionId: trace.sessionId,
  senderKey: agent.user.agentKey,
  stepKey: `run:${trace.id}:${name}`,
});

export async function beginRun(deps: EngineDeps, traceId: number): Promise<ModelProgress | null> {
  const run = await openRun(deps, traceId, GONE_BEFORE);
  if (!run) return null;
  await recordAgentEvent(deps, {
    ...eventOf(run, 'started'),
    type: 'started',
    message: `${run.agent.user.name} is working on ticket #${run.ticket.id}.`,
    currentWork: `Working as ${run.agent.title}`,
    remainingWork: ['do the work', 'report back'],
  });
  return firstAttempt(deps);
}

async function buildPrompt(deps: EngineDeps, { agent, ticket, organizationId }: OpenRun) {
  const { projectId } = ticket;
  const latest = await deps.db.comment.findMany({
    where: { taskId: ticket.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: COMMENTS,
    include: { author: { select: { name: true, email: true } } },
  });
  const files = await findSimilar(deps, `${ticket.title} ${ticket.description}`, { organizationId, projectId }, FILES);
  const marker = `TICKET-${randomBytes(8).toString('hex')}`;
  return {
    system: systemPrompt({ ...agent, name: agent.user.name }, marker),
    user: ticketPrompt(ticket, { comments: latest.reverse(), files }, marker),
  };
}

/** Where the question stands: ask again after a pause, go on to the report, or stop. */
export type Asked = { next: ModelProgress; waitMs: number } | 'answered' | 'stopped';

export async function askModel(deps: EngineDeps, traceId: number, progress: ModelProgress): Promise<Asked> {
  const run = await openRun(deps, traceId);
  if (!run) return 'stopped';
  if (deps.now().getTime() - progress.startedAt > TIME_LIMIT_MS) {
    await stopRun(deps, traceId, 'The language model did not answer within 15 minutes.');
    return 'stopped';
  }
  const step = await attemptModel(deps, await buildPrompt(deps, run), progress);
  if ('next' in step) return step;
  const { result } = step;
  const text = withoutNul(stripCardMarkers(result.text ?? '')).trim();
  if (text) {
    await keepAnswer(deps, run, text, result);
    return 'answered';
  }
  const reason = result.attempts ? result.error || 'The language model gave an empty answer.' : new ModelUnavailableError().message;
  await stopRun(deps, traceId, reason);
  return 'stopped';
}

const answerStep = ({ agent }: OpenRun, message: string, now: Date) => [
  {
    node: agent.user.agentKey,
    agent_role: agent.user.name,
    action: 'custom_agent_response',
    message,
    timestamp: now.toISOString(),
  },
];

/** Saved at once: the answer was paid for, whatever happens next. */
async function keepAnswer(deps: EngineDeps, run: OpenRun, text: string, { provider, model, totalTokens }: ModelResult) {
  await deps.db.agentExecutionTrace.updateMany({
    where: { id: run.trace.id, status: 'running' },
    data: {
      steps: answerStep(run, text, deps.now()),
      tokensUsed: totalTokens ?? 0,
      graphState: { ...(run.trace.graphState as Prisma.JsonObject), provider, model },
    },
  });
}

/** Commits the files of the answer. Throws only what is worth trying again within the run's time. */
async function saveFiles(deps: EngineDeps, { agent, ticket, trace, organizationId }: OpenRun, answer: string, isLastTry: boolean) {
  const { name, email } = agent.user;
  const commit = (last: boolean) =>
    commitTicketAnswer(deps, {
      ticket, agent: { id: agent.userId, name, email, role: 'custom' }, organizationId, answer, stepId: `run:${trace.id}:commit`, isLastTry: last,
    });
  try {
    return (await commit(isLastTry)).report;
  } catch (error) {
    const until = trace.createdAt.getTime() + TIME_LIMIT_MS;
    if (error instanceof GitHubError && error.retryAt && error.retryAt.getTime() > until) return (await commit(true)).report;
    throw error;
  }
}

/** The files to GitHub, the answer to the ticket, and the ticket to review. */
export async function reportBack(deps: EngineDeps, traceId: number, startedAt: number, isLastTry: boolean): Promise<void> {
  const run = await openRun(deps, traceId);
  if (!run) return;
  const { trace, agent, ticket, organizationId } = run;
  const [{ message: answer }] = trace.steps as { message: string }[];
  const body = agent.canWriteCode ? answer + (await saveFiles(deps, run, answer, isLastTry)) : answer;

  await inTransaction(deps, async (tx) => {
    // First, and only while it runs: whoever comes second writes nothing.
    const now = deps.now();
    const { count } = await tx.db.agentExecutionTrace.updateMany({
      where: { id: traceId, status: 'running' },
      data: {
        status: 'completed',
        steps: answerStep(run, body, now),
        durationSeconds: Math.round((now.getTime() - startedAt) / 10) / 100,
        finishedAt: now,
      },
    });
    if (!count) return;
    const comment = await tx.db.comment.create({
      data: { taskId: ticket.id, authorId: agent.userId, body, stepKey: `run:${traceId}:answer` },
    });
    await recordInTransaction(tx, commentOn({ ...ticket, organizationId }, agent.userId, comment.id));
    await handOverForReview(tx, ticket.id, agent.userId);
    await tx.db.agentExecutionTrace.update({
      where: { id: traceId },
      data: { graphState: { ...(trace.graphState as Prisma.JsonObject), phase: 'completed', comment_id: comment.id } },
    });
    await recordAgentEvent(tx, {
      ...eventOf(run, 'completed'),
      type: 'completed',
      message: body,
      currentWork: 'Waiting for a person to review',
      metadata: { comment_id: comment.id },
    });
  });
}

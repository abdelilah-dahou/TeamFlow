import type { Prisma, Task } from '../../generated/prisma/client.js';
import { workspaceUserWhere } from '../../common/access.js';
import { cut, withoutNul } from '../safety/text-safety.js';
import { recordInTransaction, recordTicketDoneInTransaction } from '../contributions/record.js';
import { commentOn } from '../contributions/ticket-work.js';
import type { EngineDeps } from '../deps.js';
import { recordAgentEvent } from '../events/agent-events.js';
import { commitTicketAnswer } from '../github/ticket-change.js';
import { textOrError } from '../model/generate-text.js';
import { ModelError } from '../model/errors.js';
import type { ModelResult } from '../model/types.js';
import { agentUser } from '../registry/agent-users.js';
import { agentSpec } from '../registry/registry.js';
import { stripCardMarkers } from '../safety/text-safety.js';
import { ordersClosing } from './orders.js';
import { loadRun, saveState, stepKey, type Answer, type PromptRun } from './run-state.js';

type TicketFields = Pick<Task, 'status' | 'assigneeId'>;

/** What an agent's answer does to the ticket. Only QA can close it, and only on a clear order. */
export function ticketUpdate(role: string, ticket: TicketFields, agentId: number, prompt: string): Prisma.TaskUncheckedUpdateInput {
  const started = ticket.status === 'todo' ? { status: 'in_progress' } : {};
  switch (role) {
    case 'pm':
      return ticket.assigneeId ? started : { ...started, assigneeId: agentId };
    case 'tech_lead':
      return { ...started, assigneeId: agentId };
    case 'backend':
    case 'frontend':
      return { status: 'in_review', assigneeId: agentId };
    case 'qa':
      return { status: ordersClosing(prompt) ? 'done' : 'qa', qaRejected: false, assigneeId: agentId };
    case 'devops':
      return { assigneeId: agentId };
    default:
      return {};
  }
}

/** Why there is no answer, and what was done all the same. */
function withoutAnswer(answer: Answer | undefined, run: PromptRun): string {
  let reason = '';
  try {
    textOrError({ text: null, attempts: 0, error: null, ...answer } as ModelResult);
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
    reason = error.message;
  }
  const done = (run.state.work?.tools ?? []).flatMap(({ name, output }) => (output ? [`- \`${name}\`: ${output}`] : []));
  return done.length ? `${reason}\n\n**Actions completed:**\n${done.join('\n')}` : reason;
}

interface Step {
  /** The same for every try of the step. */
  stepId: string;
  isLastTry: boolean;
}

/** Commits the code in the answer, if there is any, and gives the text of the comment. */
async function commentText(deps: EngineDeps, run: PromptRun, agentKey: string, step: Step) {
  const { task, state, organizationId } = run;
  const answer = state.answer?.agentKey === agentKey ? state.answer : undefined;
  const { deployment = null } = state.work ?? {};
  if (!answer?.text?.trim()) return { body: withoutAnswer(answer, run), answered: false, tokens: 0 };
  const { name, role } = agentSpec(agentKey);
  const { id, email } = await agentUser(deps, agentKey, organizationId);
  const agent = { id, name, email, role };
  const { report } = await commitTicketAnswer(deps, { ticket: task, agent, organizationId, answer: answer.text, ...step });
  const body = stripCardMarkers(answer.text) + report + (deployment ? `\n\n${deployment}` : '');
  return { body: withoutNul(body), answered: true, tokens: answer.tokens };
}

/**
 * Puts an agent's answer on the ticket: code, comment, ticket fields, history and notification.
 * All rows are written together, so running it again adds nothing.
 */
export async function publishAnswer(deps: EngineDeps, traceId: number, agentKey: string, step: Step): Promise<void> {
  const run = await loadRun(deps, traceId);
  if (!run) return;
  const key = stepKey(run, agentKey, 'comment');
  const comment = (await deps.db.comment.findUnique({ where: { stepKey: key } })) ?? (await writeAnswer(deps, run, agentKey, key, step));
  const tools = (run.state.work?.tools ?? []).filter(({ output }) => output);
  await recordAgentEvent(deps, {
    taskId: run.taskId,
    traceId: run.id,
    sessionId: run.sessionId,
    type: 'completed',
    senderKey: agentKey,
    message: comment.body,
    currentWork: 'Prompt response completed',
    remainingWork: [],
    metadata: { comment_id: comment.id, tool_calls: tools },
    stepKey: stepKey(run, agentKey, 'completed'),
  });
}

/** For the agent's calendar: its answer, and the ticket when the answer closed it. */
async function recordAnswer(deps: EngineDeps, run: PromptRun, agentId: number, commentId: number, closed: boolean) {
  const ticket = { ...run.task, organizationId: run.organizationId };
  await recordInTransaction(deps, commentOn(ticket, agentId, commentId));
  if (closed) await recordTicketDoneInTransaction(deps, ticket);
}

async function writeAnswer(deps: EngineDeps, run: PromptRun, agentKey: string, key: string, step: Step) {
  const { name, role } = agentSpec(agentKey);
  const agent = await agentUser(deps, agentKey, run.organizationId);
  const { body, answered, tokens } = await commentText(deps, run, agentKey, step);
  const { taskId, organizationId, state } = run;
  const now = deps.now();
  // One millisecond apart: people read them in this order.
  const activity = (action: string, details: Prisma.InputJsonObject, after: number) => ({
    data: { taskId, actorId: agent.id, action, details, createdAt: new Date(now.getTime() + after) },
  });

  return deps.db.$transaction(async (tx) => {
    const comment = await tx.comment.create({ data: { taskId, authorId: agent.id, body, stepKey: key } });
    const before = await tx.task.findUniqueOrThrow({ where: { id: taskId } });
    const update = answered ? ticketUpdate(role, before, agent.id, state.prompt) : {};
    const after = Object.keys(update).length ? await tx.task.update({ where: { id: taskId }, data: update }) : before;
    if (after.status !== before.status) {
      await tx.taskActivity.create(activity('status_changed', { from: before.status, to: after.status, engine: 'google_antigravity_sdk' }, 0));
    }
    if (answered) {
      const closed = after.status === 'done' && before.status !== 'done';
      await recordAnswer({ ...deps, db: tx as EngineDeps['db'] }, run, agent.id, comment.id, closed);
    }
    await tx.taskActivity.create(
      activity('antigravity_prompt_executed', { agent: name, session_id: run.sessionId, new_status: after.status }, 1),
    );
    const person = await tx.user.findFirst({ where: { id: state.askedBy, ...workspaceUserWhere(organizationId) }, select: { id: true } });
    if (person) {
      await tx.notification.create({
        data: {
          recipientId: person.id,
          actorId: agent.id,
          title: `Antigravity Agent (${name}) Responded`,
          message: cut(body, 120),
          link: `/projects/${run.task.projectId}`,
          organizationId,
        },
      });
    }
    const said = { node: agentKey, agent_role: name, action: 'prompt_response', message: body, timestamp: now.toISOString() };
    await tx.agentExecutionTrace.update({
      where: { id: run.id },
      data: { steps: [...(run.steps as Prisma.InputJsonArray), said], tokensUsed: { increment: tokens } },
    });
    await saveState(tx, run, { answered: state.answered + Number(answered) });
    return comment;
  });
}

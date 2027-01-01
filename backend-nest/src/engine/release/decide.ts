import type { ApprovalRequest, Prisma } from '../../generated/prisma/client.js';
import type { EngineDeps } from '../deps.js';
import { recordAgentEvent } from '../events/agent-events.js';
import { logError } from '../safety/log-error.js';
import { agentUser } from '../registry/agent-users.js';
import { startOnce } from '../run-launcher.js';
import { releaseWorkflow } from '../workflows/release.js';
import { askAgain, NOT_BEGUN } from './ask-again.js';
import { sessionOf } from './request.js';
import { personWhoMayDecide } from './right-to-decide.js';

/** Within this time after an approval, its release may still be on its way. */
const STARTING_MS = 60 * 1000;

type Refusal = 'not_found' | 'not_allowed' | 'no_reason' | 'already_decided' | 'not_available' | 'not_started';

/** Why a decision was not taken, in words for the person who took it. */
export class DecisionRefusedError extends Error {
  constructor(
    readonly reason: Refusal,
    message: string,
  ) {
    super(message);
  }
}

export interface Decision {
  approvalId: number;
  organizationId: number;
  userId: number;
  reason: string;
}

type Person = NonNullable<Awaited<ReturnType<typeof personWhoMayDecide>>>;

async function openQuestion(deps: EngineDeps, { approvalId, organizationId, userId }: Decision) {
  const approval = await deps.db.approvalRequest.findFirst({ where: { id: approvalId, organizationId } });
  if (!approval) throw new DecisionRefusedError('not_found', 'Approval request not found.');
  const person = await personWhoMayDecide(deps.db, userId, organizationId);
  if (!person) throw new DecisionRefusedError('not_allowed', 'Only a workspace owner or admin can decide releases');
  return { approval, person };
}

/** The decision, its comment and its event, or nothing: of two people at the same moment one wins. */
async function record(
  deps: EngineDeps,
  approval: ApprovalRequest,
  person: Person,
  decided: {
    where: Prisma.ApprovalRequestWhereInput;
    status: 'approved' | 'rejected';
    reason: string;
    event: { type: 'progress' | 'blocked'; message: string; currentWork: string; remainingWork: string[] };
    comment?: string;
  },
): Promise<void> {
  const { id, taskId, traceId, organizationId } = approval;
  const { where, status, reason, event, comment } = decided;
  // Before the transaction: it makes the account at first use, and may fail doing so.
  await agentUser(deps, 'devops', organizationId);
  const sessionId = await sessionOf(deps.db, approval);
  await deps.db.$transaction(async (tx) => {
    const { count } = await tx.approvalRequest.updateMany({
      where: { id, ...where },
      data: { status, decidedAt: deps.now(), decidedById: person.id, decisionReason: reason },
    });
    if (!count) {
      const now = await tx.approvalRequest.findUnique({ where: { id } });
      throw new DecisionRefusedError('already_decided', `Approval #${id} is ${now?.status ?? 'gone'}, not pending.`);
    }
    if (comment) await tx.comment.create({ data: { taskId, authorId: person.id, body: comment } });
    await recordAgentEvent({ ...deps, db: tx as EngineDeps['db'] }, {
      ...event, taskId, sessionId, traceId: traceId ?? undefined, senderKey: 'devops',
      metadata: { approval_id: id, decision: status, reason },
    });
  });
}

/**
 * Approves exactly the commit in the question and starts its release. An approval whose release
 * never began can be approved once more; the release checks the person and the commit again.
 */
export async function approveRelease(deps: EngineDeps, decision: Decision): Promise<void> {
  if (deps.env.AGENT_RUNS_ENABLED === 'false') {
    throw new DecisionRefusedError('not_available', 'Agent runs are switched off, so no release can start. Nothing was approved.');
  }
  const { approval, person } = await openQuestion(deps, decision);
  const { id } = approval;
  const longAgo = { lt: new Date(deps.now().getTime() - STARTING_MS) };
  await record(deps, approval, person, {
    where: { OR: [{ status: 'pending' }, { ...NOT_BEGUN, workflowRunId: null, decidedAt: longAgo }] },
    status: 'approved',
    reason: decision.reason,
    event: {
      type: 'progress',
      message: `${person.name || person.email} approved the release; merging now.`,
      currentWork: 'Enqueuing release execution',
      remainingWork: ['execute release'],
    },
  });
  const workflowRunId = await startOnce(releaseWorkflow, [id], `approval:${id}`).catch(async (error) => {
    logError(`The release of approval ${id} could not be started.`, error, deps.env);
    // The answer may have been lost after the start: then the release has begun, or finds that it may not.
    if (!(await askAgain(deps, approval))) return null;
    throw new DecisionRefusedError('not_started', 'The release could not be started, so nothing was merged. Approve it again in a moment.');
  });
  if (workflowRunId) await deps.db.approvalRequest.update({ where: { id }, data: { workflowRunId } });
}

export async function rejectRelease(deps: EngineDeps, decision: Decision): Promise<void> {
  const reason = decision.reason.trim();
  const { approval, person } = await openQuestion(deps, decision);
  if (!reason) throw new DecisionRefusedError('no_reason', 'A reason is required to reject a release.');
  const name = person.name || person.email;
  await record(deps, approval, person, {
    where: { status: 'pending' },
    status: 'rejected',
    reason,
    comment: `**Release rejected by ${name}:**\n\n${reason}\n\nThe ticket remains in QA.`,
    event: { type: 'blocked', message: `${name} rejected the release: ${reason}`, currentWork: 'Release rejected', remainingWork: [] },
  });
}

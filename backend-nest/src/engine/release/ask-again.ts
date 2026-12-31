import { Prisma, type ApprovalRequest } from '../../generated/prisma/client.js';
import type { EngineDeps } from '../deps.js';
import { recordAgentEvent } from '../events/agent-events.js';
import { agentUser } from '../registry/agent-users.js';
import { confirmationCard, sessionOf } from './request.js';

/** A release that has not begun by then was lost on the way. */
const LOST_AFTER_MS = 20 * 60 * 1000;

const DID_NOT_START =
  'The approved release did not start, so nothing was merged. A workspace owner or admin must approve it again.';

/** Approved, and the release has not touched it. Its first step writes `result`, so the two exclude each other. */
export const NOT_BEGUN = { status: 'approved', result: { equals: Prisma.DbNull } } satisfies Prisma.ApprovalRequestWhereInput;

/**
 * Puts an approval back to waiting because its release never began. It never starts one: a merge
 * hours after the decision would surprise people. False when the release has begun after all.
 */
export async function askAgain(deps: EngineDeps, approval: ApprovalRequest): Promise<boolean> {
  const { id, taskId, organizationId, traceId } = approval;
  const where = { id, ...NOT_BEGUN };
  const agent = await agentUser(deps, 'devops', organizationId);
  const sessionId = await sessionOf(deps.db, approval);
  try {
    return await deps.db.$transaction(async (tx) => {
      const { count } = await tx.approvalRequest.updateMany({
        where,
        data: { status: 'pending', decidedAt: null, decidedById: null, decisionReason: '', workflowRunId: null },
      });
      if (!count) return false;
      await tx.comment.create({ data: { taskId, authorId: agent.id, body: `**${agent.name} - ${agent.role}**\n\n${DID_NOT_START}` } });
      await recordAgentEvent({ ...deps, db: tx as EngineDeps['db'] }, {
        taskId, sessionId, traceId: traceId ?? undefined, senderKey: 'devops', type: 'blocked', message: DID_NOT_START,
        currentWork: 'Waiting for release approval',
        remainingWork: ['human approval', 'release to main', 'staging deployment'],
        metadata: confirmationCard(approval),
      });
      return true;
    });
  } catch (error) {
    if ((error as { code?: string }).code !== 'P2002') throw error;
    // The ticket has a newer question already; only that one counts.
    const { count } = await deps.db.approvalRequest.updateMany({ where, data: { status: 'superseded' } });
    return count > 0;
  }
}

/** For the daily clean-up. */
export async function askAgainForLostReleases(deps: EngineDeps): Promise<number> {
  const decidedAt = { lt: new Date(deps.now().getTime() - LOST_AFTER_MS) };
  const lost = await deps.db.approvalRequest.findMany({ where: { ...NOT_BEGUN, decidedAt } });
  let count = 0;
  for (const approval of lost) count += Number(await askAgain(deps, approval));
  return count;
}

import type { ApprovalRequest, Prisma } from '../../generated/prisma/client.js';
import type { EngineDeps } from '../deps.js';

/** What a person is asked to release. `headSha` is the commit that was tested. */
export type ReleaseRequest = Pick<
  Prisma.ApprovalRequestUncheckedCreateInput,
  'organizationId' | 'taskId' | 'traceId' | 'branch' | 'headSha' | 'repo' | 'prUrl'
> & { engine: 'graph' | 'chain' };

export const releaseTitle = (taskId: number) => `Release #${taskId} to main`;
export const releaseDescription = ({ branch, headSha }: Pick<ApprovalRequest, 'branch' | 'headSha'>) =>
  `Merge ${branch} at ${headSha.slice(0, 7)} into main, then request a staging deployment.`;

/** Asks for an approval. An older question about the same ticket no longer counts. */
export async function requestRelease(tx: Prisma.TransactionClient, request: ReleaseRequest): Promise<ApprovalRequest> {
  await tx.approvalRequest.updateMany({ where: { taskId: request.taskId, status: 'pending' }, data: { status: 'superseded' } });
  return tx.approvalRequest.create({ data: request });
}

/** The events of a release belong to the run that asked for it. */
export async function sessionOf(db: EngineDeps['db'], { traceId, taskId }: Pick<ApprovalRequest, 'traceId' | 'taskId'>): Promise<string> {
  const run = traceId && (await db.agentExecutionTrace.findUnique({ where: { id: traceId }, select: { sessionId: true } }));
  return run ? run.sessionId : `approval-task-${taskId}`;
}

/** What the web app needs to show the question with its two buttons. */
export function confirmationCard({ id, taskId, branch, headSha, repo, prUrl }: ApprovalRequest) {
  return {
    requires_confirmation: true,
    approval_id: id,
    tool_name: 'release',
    confirmation_title: releaseTitle(taskId),
    confirmation_description: releaseDescription({ branch, headSha }),
    danger_level: 'high',
    requires_reason: false,
    tool_args: { branch, head_sha: headSha, repo, pr_url: prUrl },
  };
}

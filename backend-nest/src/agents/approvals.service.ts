import { HttpException, Injectable, NotFoundException } from '@nestjs/common';
import {
  approveRelease,
  DecisionRefusedError,
  rejectRelease,
  type Decision,
} from '../engine/release/decide.js';
import { releaseDescription, releaseTitle } from '../engine/release/request.js';
import { visibleTasks } from '../common/access.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { agentOrganizationId } from './agent-access.js';

const REFUSAL_STATUS: Record<DecisionRefusedError['reason'], number> = {
  no_reason: 400,
  not_allowed: 403,
  not_found: 404,
  already_decided: 409,
  not_available: 503,
  not_started: 503,
};

const APPROVAL_INCLUDE = {
  task: { select: { title: true } },
  decidedBy: { select: { id: true, name: true, email: true } },
} satisfies Prisma.ApprovalRequestInclude;

type ApprovalRow = Prisma.ApprovalRequestGetPayload<{ include: typeof APPROVAL_INCLUDE }>;

function toApproval(row: ApprovalRow) {
  const { decidedBy } = row;
  return {
    id: row.id,
    task: row.taskId,
    task_title: row.task.title,
    kind: row.kind,
    status: row.status,
    title: releaseTitle(row.taskId),
    description: releaseDescription(row),
    danger_level: 'high',
    branch: row.branch,
    head_sha: row.headSha,
    repo: row.repo,
    pr_url: row.prUrl,
    engine: row.engine,
    requested_at: row.requestedAt.toISOString(),
    decided_at: row.decidedAt?.toISOString() ?? null,
    decided_by: decidedBy && { id: decidedBy.id, name: decidedBy.name || decidedBy.email },
    decision_reason: row.decisionReason,
    // While a release is at work the row holds its progress, which is nobody's result.
    result: ['executed', 'failed'].includes(row.status) ? row.result : null,
  };
}

@Injectable()
export class ApprovalsService {
  constructor(private prisma: PrismaService) {}

  async listApprovals(user: any, taskId?: number, status?: string) {
    const rows = await this.prisma.approvalRequest.findMany({
      where: { organizationId: agentOrganizationId(user), task: visibleTasks(user), ...(taskId && { taskId }), ...(status && { status }) },
      include: APPROVAL_INCLUDE,
      orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toApproval);
  }

  async getApproval(user: any, approvalId: number) {
    const row = await this.prisma.approvalRequest.findFirst({
      where: { id: approvalId, organizationId: agentOrganizationId(user), task: visibleTasks(user) },
      include: APPROVAL_INCLUDE,
    });
    if (!row) throw new NotFoundException({ detail: 'Approval request not found.' });
    return toApproval(row);
  }

  approveRelease(user: any, approvalId: number, reason: string) {
    return this.decide(approveRelease, user, approvalId, reason);
  }

  rejectRelease(user: any, approvalId: number, reason: string) {
    return this.decide(rejectRelease, user, approvalId, reason);
  }

  private async decide(action: typeof approveRelease, user: any, approvalId: number, reason: string) {
    const decision: Decision = { approvalId, organizationId: agentOrganizationId(user), userId: user.id, reason };
    const deps = { db: this.prisma, fetch, env: process.env, now: () => new Date() };
    try {
      await action(deps, decision);
    } catch (error) {
      if (!(error instanceof DecisionRefusedError)) throw error;
      throw new HttpException({ detail: error.message }, REFUSAL_STATUS[error.reason]);
    }
    return this.getApproval(user, approvalId);
  }
}

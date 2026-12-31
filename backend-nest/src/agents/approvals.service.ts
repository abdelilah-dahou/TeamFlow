import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { bridgeHeaders, requirePythonServiceUrl } from '../common/python-bridge.js';
import { releaseDescription, releaseTitle } from '../engine/release/request.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { agentOrganizationId } from './agent-access.js';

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
    result: row.result,
  };
}

@Injectable()
export class ApprovalsService {
  constructor(
    private prisma: PrismaService,
    private httpService: HttpService,
  ) {}

  /**
   * Releases are decided by a human who owns the workspace. The tech lead role is an
   * AI seat, so unlike dispatch it may not approve. Django re-checks this.
   */
  private assertMayDecideReleases(user: any) {
    if (
      !user.isStaff &&
      !user.isSuperuser &&
      !['ceo', 'admin'].includes(user.role)
    ) {
      throw new ForbiddenException(
        'Only a workspace owner or admin can decide releases',
      );
    }
  }

  private async bridgeToDjango(path: string, user: any, body: { reason: string }) {
    const baseUrl = requirePythonServiceUrl();
    try {
      const response = await this.httpService.axiosRef.post(`${baseUrl}${path}`, body, {
        headers: bridgeHeaders(user),
        timeout: 10000,
      });
      return response.data;
    } catch (error) {
      const response = (
        error as { response?: { status?: number; data?: any } }
      ).response;
      if (response?.status && response.status >= 400 && response.status < 500) {
        throw new HttpException(
          response.data ?? { detail: 'Request rejected' },
          response.status,
        );
      }
      // A timeout may happen after Django already recorded the decision.
      throw new ServiceUnavailableException(
        'The release decision could not be confirmed. Check the ticket before retrying.',
      );
    }
  }

  async listApprovals(user: any, taskId?: number, status?: string) {
    const rows = await this.prisma.approvalRequest.findMany({
      where: { organizationId: agentOrganizationId(user), ...(taskId && { taskId }), ...(status && { status }) },
      include: APPROVAL_INCLUDE,
      orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }],
    });
    return rows.map(toApproval);
  }

  async getApproval(user: any, approvalId: number) {
    const row = await this.prisma.approvalRequest.findFirst({
      where: { id: approvalId, organizationId: agentOrganizationId(user) },
      include: APPROVAL_INCLUDE,
    });
    if (!row) throw new NotFoundException({ detail: 'Approval request not found.' });
    return toApproval(row);
  }

  async approveRelease(user: any, approvalId: number, reason: string) {
    agentOrganizationId(user);
    this.assertMayDecideReleases(user);
    return this.bridgeToDjango(
      `/api/agents/approvals/${approvalId}/approve/`,
      user,
      { reason: reason || '' },
    );
  }

  async rejectRelease(user: any, approvalId: number, reason: string) {
    agentOrganizationId(user);
    this.assertMayDecideReleases(user);
    const clean = (reason || '').trim();
    if (!clean) {
      throw new HttpException(
        { detail: 'A reason is required to reject a release.' },
        HttpStatus.BAD_REQUEST,
      );
    }
    return this.bridgeToDjango(
      `/api/agents/approvals/${approvalId}/reject/`,
      user,
      { reason: clean },
    );
  }
}

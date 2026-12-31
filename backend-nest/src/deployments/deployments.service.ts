import { requireOrganization, requireProject, visibleProjects } from '../common/access.js';
import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  NotFoundException,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { EngineDeps } from '../engine/deps.js';
import { cut } from '../engine/safety/text-safety.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateDeploymentDto } from './dto/create-deployment.dto.js';
import { DeploymentNotConfiguredError } from './provider.js';
import { providerCallback } from './provider-callback.js';
import { runDeployment, type DeploymentRequest } from './run-deployment.js';

/**
 * Deployment history, and requests handed to the configured provider. Without a provider the
 * API answers 503 and records nothing.
 */
@Injectable()
export class DeploymentsService {
  constructor(private prisma: PrismaService) {}

  private deps(): EngineDeps {
    return { db: this.prisma, fetch, env: process.env, now: () => new Date() };
  }

  private async execute(request: DeploymentRequest, message: string) {
    let outcome;
    try {
      outcome = await runDeployment(this.deps(), request);
    } catch (error) {
      if (error instanceof DeploymentNotConfiguredError) throw new ServiceUnavailableException(error.message);
      throw error;
    }
    const { project, actor, action } = request;
    const row = outcome.deployment;
    const what = action === 'rollback' ? 'Rollback' : 'Deployment';
    await this.notifyTeam(request, `${what} ${row.status}: ${project.name} (${row.environment})`, message);
    const deployment = this.mapDeployment({ ...row, project, triggeredBy: actor });
    if (!outcome.accepted) {
      throw new BadGatewayException({ detail: 'The deployment provider rejected the request.', deployment });
    }
    return deployment;
  }

  /** Workspace owners and admins, and its tech lead and DevOps agents, except who asked. */
  private async notifyTeam({ actor, organizationId }: DeploymentRequest, title: string, message: string) {
    if (!organizationId) return;
    try {
      const recipients = await this.prisma.user.findMany({
        where: {
          id: { not: actor.id },
          OR: [
            { agentKey: '', memberships: { some: { organizationId, status: 'active', role: { in: ['ceo', 'admin'] } } } },
            { agentKey: { not: '' }, organizationId, role: { in: ['tech_lead', 'devops'] } },
          ],
        },
        select: { id: true },
      });
      const shared = { actorId: actor.id, title: cut(title, 255), message, link: '/deployments', organizationId };
      await this.prisma.notification.createMany({ data: recipients.map(({ id }) => ({ ...shared, recipientId: id })) });
    } catch (error) {
      // The provider is already at work: an error here would make people start it again.
      console.error('Deployment notifications could not be created:', error);
    }
  }

  async providerCallback(id: number, body: Buffer, signature: string) {
    return providerCallback(this.deps(), id, body, signature);
  }

  private isPrivileged(user: any): boolean {
    return (
      user.isStaff ||
      user.isSuperuser ||
      ['ceo', 'tech_lead', 'admin', 'devops'].includes(user.role)
    );
  }

  private mapDeployment(d: any) {
    return {
      id: d.id,
      project: d.projectId,
      project_name: d.project?.name,
      environment: d.environment,
      status: d.status,
      commit_sha: d.commitSha,
      branch: d.branch,
      logs: d.logs,
      duration_seconds: d.durationSeconds,
      triggered_by: d.triggeredById,
      triggered_by_name: d.triggeredBy?.name || d.triggeredBy?.email,
      started_at: d.startedAt.toISOString(),
      finished_at: d.finishedAt ? d.finishedAt.toISOString() : null,
    };
  }

  async findAll(
    user: any,
    query?: { project?: number; environment?: string; status?: string },
  ) {
    const where: any = {
      organizationId: requireOrganization(user),
      project: visibleProjects(user),
    };
    if (query?.project) where.projectId = query.project;
    if (query?.environment) where.environment = query.environment;
    if (query?.status) where.status = query.status;

    const deployments = await this.prisma.deployment.findMany({
      where,
      include: {
        project: true,
        triggeredBy: true,
      },
      orderBy: { startedAt: 'desc' },
    });

    return deployments.map((d) => this.mapDeployment(d));
  }

  async findOne(id: number, user: any) {
    const organizationId = requireOrganization(user);
    const deployment = await this.prisma.deployment.findUnique({
      where: { id },
      include: {
        project: true,
        triggeredBy: true,
      },
    });

    if (!deployment) {
      throw new NotFoundException(`Deployment with ID ${id} not found`);
    }

    if (deployment.organizationId !== organizationId) {
      throw new ForbiddenException('Access denied across tenants');
    }

    await requireProject(this.prisma, deployment.projectId, user);

    return this.mapDeployment(deployment);
  }

  async create(dto: CreateDeploymentDto, user: any) {
    if (!this.isPrivileged(user)) {
      throw new ForbiddenException(
        'Only DevOps Engineer, Tech Lead or CEO can trigger deployments.',
      );
    }

    const organizationId = requireOrganization(user);
    const project = await requireProject(this.prisma, dto.project, user);
    const environment = dto.environment || 'staging';
    const branch = dto.branch || 'main';
    return this.execute(
      { project, environment, branch, commitSha: dto.commit_sha?.trim() || '', actor: user, organizationId },
      `${user.name || user.email} requested a deployment of ${branch} to ${environment}.`,
    );
  }

  async rollback(id: number, user: any) {
    if (!this.isPrivileged(user)) {
      throw new ForbiddenException(
        'Only DevOps Engineer, Tech Lead or CEO can trigger rollback.',
      );
    }

    const organizationId = requireOrganization(user);
    const targetDeployment = await this.prisma.deployment.findUnique({
      where: { id },
    });

    if (!targetDeployment) {
      throw new NotFoundException(`Deployment with ID ${id} not found`);
    }

    if (targetDeployment.organizationId !== organizationId) {
      throw new NotFoundException('Deployment not found');
    }

    const project = await requireProject(this.prisma, targetDeployment.projectId, user);
    const { status, environment, branch, commitSha } = targetDeployment;
    if (status !== 'success' || !commitSha) {
      throw new BadRequestException({
        detail: 'Only a successful deployment with a recorded commit can be restored.',
      });
    }
    return this.execute(
      { project, environment, branch, commitSha, actor: user, organizationId, action: 'rollback' },
      `${user.name || user.email} requested a rollback to ${commitSha}.`,
    );
  }
}

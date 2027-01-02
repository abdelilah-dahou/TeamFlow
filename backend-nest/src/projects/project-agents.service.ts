import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { assertMayRunAgents } from '../agents/agent-access.js';
import { refusalAnswer } from '../agents/run-refused.js';
import { isPrivileged, type WorkspaceUser } from '../common/access.js';
import type { EngineDeps } from '../engine/deps.js';
import { ModelError, ModelResponseInvalidError } from '../engine/model/errors.js';
import { decomposePlan } from '../engine/pm/decompose-plan.js';
import { failStaleRuns, startOnce } from '../engine/run-launcher.js';
import { withPlanningPlace } from '../engine/run-limits.js';
import { logError } from '../engine/safety/log-error.js';
import { repositoryWorkflow } from '../engine/workflows/repository.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TASK_DETAILS, TasksService } from '../tasks/tasks.service.js';

type Person = WorkspaceUser & { name: string };
export interface RepositoryOptions {
  repo_name?: unknown;
  private?: unknown;
  org?: unknown;
  /** Ignored: the project has its own description. */
  description?: unknown;
}

/** Longer than any real plan; what is longer only costs money. */
const MAX_PLAN = 20_000;

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** What agents do for a whole project: the PM plans its tickets, DevOps creates its repository. */
@Injectable()
export class ProjectAgentsService {
  constructor(
    private prisma: PrismaService,
    private tasks: TasksService,
  ) {}

  private deps(): EngineDeps {
    return { db: this.prisma, fetch, env: process.env, now: () => new Date() };
  }

  private async projectOf(id: number, user: Person) {
    const project = await this.prisma.project.findUnique({ where: { id }, });
    if (!project) throw new NotFoundException(`Project with ID ${id} not found`);
    const { organizationId } = project;
    if (!organizationId || organizationId !== user.organizationId) throw new ForbiddenException('Access denied across tenants');
    return { ...project, organizationId };
  }

  async generateTasks(projectId: number, plan: unknown, user: Person) {
    if (!text(plan)) throw new BadRequestException('A plan or feature prompt is required.');
    if (Array.from(text(plan)).length > MAX_PLAN) throw new BadRequestException(`The plan is too long: at most ${MAX_PLAN} characters.`);
    const project = await this.projectOf(projectId, user);
    assertMayRunAgents(user, 'turn a plan into tickets');
    const { ticketIds, summary } = await this.decompose({ project, creator: user, plan: text(plan) });
    const tickets = await this.prisma.task.findMany({ where: { id: { in: ticketIds } }, include: TASK_DETAILS, orderBy: { id: 'asc' } });
    return {
      ok: true,
      project_id: projectId,
      tasks_created_count: ticketIds.length,
      pm_summary: summary,
      tasks_data: tickets.map((ticket) => this.tasks.mapTask(ticket)),
    };
  }

  private async decompose(request: Parameters<typeof decomposePlan>[1]) {
    try {
      const deps = this.deps();
      await failStaleRuns(deps);
      return await withPlanningPlace(deps, request.project.organizationId, () => decomposePlan(deps, request));
    } catch (error) {
      if (!(error instanceof ModelError)) throw refusalAnswer(error);
      if (error.status === 503) throw new ServiceUnavailableException(error.message);
      throw new BadGatewayException(
        error instanceof ModelResponseInvalidError ? 'The PM agent could not decompose the plan' : error.message,
      );
    }
  }

  async createRepository(projectId: number, options: RepositoryOptions, user: Person) {
    const project = await this.projectOf(projectId, user);
    if (!isPrivileged(user) && project.ownerId !== user.id) {
      throw new ForbiddenException('Only the project owner or a privileged user can provision repositories');
    }
    if (process.env.AGENT_RUNS_ENABLED === 'false') {
      throw new ServiceUnavailableException('Agent runs are not available right now.');
    }
    const request = {
      projectId,
      userId: user.id,
      name: text(options.repo_name),
      org: text(options.org),
      isPrivate: Boolean(options.private),
    };
    try {
      // Two clicks create one repository.
      await startOnce(repositoryWorkflow, [request], `repository:${projectId}`);
    } catch (error) {
      logError(`Project ${projectId}: the repository workflow could not be started:`, error);
      throw new ServiceUnavailableException('The repository could not be requested. Try again in a moment.');
    }
    return { ok: true, status: 'queued', message: 'Repository provisioning queued.', project_id: projectId };
  }
}

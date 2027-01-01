import {
  BadRequestException,
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import type { Prisma } from '../generated/prisma/client.js';
import { TICKET_AGENT, ticketAgent, type TicketAgent } from '../custom-agents/ticket-agent.js';
import type { EngineDeps } from '../engine/deps.js';
import { ModelUnavailableError } from '../engine/model/errors.js';
import { activeModel } from '../engine/model/providers.js';
import { visibleTasks } from '../common/access.js';
import { bridgeHeaders, requirePythonServiceUrl } from '../common/python-bridge.js';
import { launchRun, RunRefusedError, type RunRequest } from '../engine/run-launcher.js';
import {
  dispatchKind,
  lacksRepository,
  NO_REPOSITORY,
  type RunKind,
  type TicketForRun,
} from '../engine/repository-rule.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { agentOrganizationId, assertMayRunAgents } from './agent-access.js';

export const TRACE_INCLUDE = {
  task: {
    select: {
      title: true,
      projectId: true,
      project: { select: { name: true } },
    },
  },
} satisfies Prisma.AgentExecutionTraceInclude;

type TraceRow = Prisma.AgentExecutionTraceGetPayload<{ include: typeof TRACE_INCLUDE }>;

export function toTrace(t: TraceRow) {
  return {
    id: t.id,
    task: t.taskId,
    task_title: t.task?.title,
    project_id: t.task?.projectId,
    project_name: t.task?.project?.name,
    session_id: t.sessionId,
    status: t.status,
    graph_state: t.graphState,
    steps: t.steps,
    tokens_used: t.tokensUsed,
    cost_usd: t.costUsd.toNumber(),
    duration_seconds: t.durationSeconds,
    // Kept for the web app and CLI, which hide the link when it is empty (Langfuse was dropped).
    langfuse_url: '',
    created_at: t.createdAt.toISOString(),
    finished_at: t.finishedAt ? t.finishedAt.toISOString() : null,
  };
}

const REFUSAL_STATUS: Record<RunRefusedError['reason'], number> = {
  no_ticket: 404,
  no_repository: 400,
  too_many_runs: 429,
  not_available: 503,
  start_failed: 503,
};

@Injectable()
export class AgentRunsService {
  constructor(
    private prisma: PrismaService,
    private httpService: HttpService,
  ) {}

  async getTraces(user: any) {
    const traces = await this.prisma.agentExecutionTrace.findMany({
      where: {
        task: {
          ...visibleTasks(user),
          organizationId: agentOrganizationId(user),
        },
      },
      include: TRACE_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    return traces.map(toTrace);
  }

  async getTracesForTask(taskId: number, user: any) {
    const organizationId = agentOrganizationId(user);
    const task = await this.prisma.task.findFirst({
      where: {
        id: taskId,
        organizationId,
        ...visibleTasks(user),
      },
    });
    if (!task) {
      throw new NotFoundException(`Task #${taskId} not found`);
    }

    const traces = await this.prisma.agentExecutionTrace.findMany({
      where: {
        taskId,
        task: {
          organizationId,
        },
      },
      include: TRACE_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return traces.map(toTrace);
  }

  private async requireRunnableTicket(
    taskId: number,
    organizationId: number,
    kindOf: (ticket: TicketForRun) => RunKind,
  ) {
    const ticket = await this.prisma.task.findFirst({
      where: { id: taskId, organizationId },
      include: TICKET_AGENT,
    });
    if (!ticket) throw new NotFoundException(`Task #${taskId} not found`);
    if (lacksRepository(kindOf(ticket), ticket)) {
      throw new BadRequestException({ detail: NO_REPOSITORY });
    }
    return ticket;
  }

  /** The ticket's own agent works on it when it is assigned to one; any other ticket goes to the graph. */
  async dispatch(taskId: number, user: any) {
    const organizationId = agentOrganizationId(user);
    assertMayRunAgents(user);
    const ticket = await this.requireRunnableTicket(taskId, organizationId, dispatchKind);
    const agent = ticketAgent(ticket);
    if (!agent) return this.start({ taskId, kind: 'graph' }, 'Multi-agent swarm queued.');

    if (!(await activeModel(this.deps()))) throw new HttpException({ detail: new ModelUnavailableError().message }, 503);
    const { name, agentKey } = agent.user;
    const queued = {
      message: `The ticket is queued for ${name}.`,
      remainingWork: ['read the ticket', 'do the work', 'report back'],
    };
    const state = { custom_agent_id: agent.id, agents: [agentKey] };
    return this.start({ taskId, kind: 'custom', state, queued }, `${name} queued.`);
  }

  private deps = (): EngineDeps => ({ db: this.prisma, fetch, env: process.env, now: () => new Date() });

  private async start(request: RunRequest, message: string) {
    try {
      const { trace } = await launchRun(this.deps(), request);
      const { task, ...row } = await this.prisma.agentExecutionTrace.findUniqueOrThrow({
        where: { id: trace.id },
        include: { task: { select: { ...TRACE_INCLUDE.task.select, status: true } } },
      });
      return { message, trace: toTrace({ ...row, task }), task_status: task.status };
    } catch (error) {
      if (error instanceof RunRefusedError) throw new HttpException({ detail: error.message }, REFUSAL_STATUS[error.reason]);
      throw error;
    }
  }

  async executeSwarmChain(taskId: number, instruction: string, user: any) {
    const organizationId = agentOrganizationId(user);
    assertMayRunAgents(user);
    await this.requireRunnableTicket(taskId, organizationId, () => 'chain');
    const baseUrl = requirePythonServiceUrl();
    try {
      const response = await this.httpService.axiosRef.post(
        `${baseUrl}/api/agents/swarm-chain/${taskId}/`,
        { instruction: instruction || '' },
        { headers: bridgeHeaders(user), timeout: 15000 },
      );
      if (response.status !== 202 && response.status !== 200) {
        throw new Error('Unexpected swarm-chain response');
      }
      return response.data;
    } catch (error) {
      const status = (error as { response?: { status?: number } }).response
        ?.status;
      if (status === 403 || status === 404) {
        throw new HttpException(
          'Swarm chain execution denied by Python service',
          status,
        );
      }
      throw new ServiceUnavailableException(
        'Swarm chain execution could not be confirmed. Check execution traces before retrying.',
      );
    }
  }
}

import {
  HttpException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import type { Prisma } from '@prisma/client';
import { visibleTasks } from '../common/access.js';
import { bridgeHeaders, requirePythonServiceUrl } from '../common/python-bridge.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { agentOrganizationId, assertMayRunAgents } from './agent-access.js';

const TRACE_INCLUDE = {
  task: {
    select: {
      title: true,
      projectId: true,
      project: { select: { name: true } },
    },
  },
} satisfies Prisma.AgentExecutionTraceInclude;

type TraceRow = Prisma.AgentExecutionTraceGetPayload<{ include: typeof TRACE_INCLUDE }>;

function formatLangfuseUrl(url: string, sessionId: string): string {
  if (url) return url;
  const baseUrl = process.env.LANGFUSE_UI_HOST?.replace(/\/$/, '');
  const projectId = process.env.LANGFUSE_PROJECT_ID;
  if (!baseUrl || !projectId || !sessionId) return '';
  return `${baseUrl}/project/${projectId}/sessions/${sessionId}`;
}

function toTrace(t: TraceRow) {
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
    langfuse_url: formatLangfuseUrl(t.langfuseUrl, t.sessionId),
    created_at: t.createdAt.toISOString(),
    finished_at: t.finishedAt ? t.finishedAt.toISOString() : null,
  };
}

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

  async dispatch(taskId: number, user: any) {
    const organizationId = agentOrganizationId(user);
    assertMayRunAgents(user);
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, organizationId },
    });
    if (!task) throw new NotFoundException(`Task #${taskId} not found`);

    try {
      const response = await this.httpService.axiosRef.post(
        `${requirePythonServiceUrl()}/api/agents/dispatch/${taskId}/`,
        {},
        { headers: bridgeHeaders(user), timeout: 10000 },
      );
      if (response.status !== 202)
        throw new Error('Unexpected dispatch response');
      return response.data;
    } catch (error) {
      const upstream = (
        error as { response?: { status?: number; data?: { detail?: unknown } } }
      ).response;
      const status = upstream?.status;
      if (status === 403 || status === 404) {
        throw new HttpException(
          'Agent dispatch denied by Python service',
          status,
        );
      }
      // Django refused before queueing anything, and says why (no model, agent off).
      const detail = [upstream?.data?.detail].flat()[0];
      if ((status === 400 || status === 503) && typeof detail === 'string') {
        throw new HttpException({ detail }, status);
      }
      // A timeout may occur after acceptance. Do not retry or fabricate a trace.
      throw new ServiceUnavailableException(
        'Agent dispatch could not be confirmed. Check execution traces before retrying.',
      );
    }
  }

  async executeSwarmChain(taskId: number, instruction: string, user: any) {
    const organizationId = agentOrganizationId(user);
    assertMayRunAgents(user);
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, organizationId },
    });
    if (!task) throw new NotFoundException(`Task #${taskId} not found`);

    try {
      const response = await this.httpService.axiosRef.post(
        `${requirePythonServiceUrl()}/api/agents/swarm-chain/${taskId}/`,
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

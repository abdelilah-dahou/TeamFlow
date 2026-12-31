import { Injectable } from '@nestjs/common';
import { activeModel } from '../engine/model/providers.js';
import type { ModelDeps } from '../engine/model/types.js';
import { agentRoster } from '../engine/registry/registry.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { agentOrganizationId } from './agent-access.js';

const ready = (is: unknown) => (is ? 'ready' : 'offline');

/** Without one of these, Workflow keeps its runs in local files, which do not work online. */
function backgroundRunsConfigured(env: ModelDeps['env']): boolean {
  return env.AGENT_RUNS_ENABLED !== 'false' && Boolean(env.WORKFLOW_TARGET_WORLD || env.VERCEL_DEPLOYMENT_ID);
}

@Injectable()
export class AgentStatusService {
  constructor(private prisma: PrismaService) {}

  async getStatus(user: any, deps: ModelDeps = { env: process.env, fetch, now: () => new Date() }) {
    const organizationId = agentOrganizationId(user);
    const runs = { task: { organizationId } };
    const [model, embeddings, total, completed] = await Promise.all([
      activeModel(deps),
      this.prisma.codebaseEmbedding.count({ where: { organizationId } }),
      this.prisma.agentExecutionTrace.count({ where: runs }),
      this.prisma.agentExecutionTrace.count({ where: { ...runs, status: 'completed' } }),
    ]);
    const agents = agentRoster(Boolean(model)).map((agent) => ({ ...agent, engine: model ?? 'No model configured' }));
    return {
      orchestration_framework: 'Vercel Workflow',
      model_engine_status: ready(model),
      worker_queue_status: ready(backgroundRunsConfigured(deps.env)),
      // Events are rows in the database, which has just answered.
      event_bus_status: 'ready',
      vector_store: 'PostgreSQL + pgvector',
      observability: 'None',
      memory_queue: 'Vercel Workflow',
      total_agent_seats: agents.length,
      active_agents: agents,
      rag_embeddings_count: embeddings,
      total_swarms_executed: total,
      successful_swarms: completed,
    };
  }
}

import { Injectable } from '@nestjs/common';
import { activeModel } from '../engine/model/providers.js';
import type { ModelDeps } from '../engine/model/types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { agentOrganizationId } from './agent-access.js';

/** The built-in seats as the status page lists them. Step 4 moves the full registry to src/engine/registry. */
const SEATS = [
  ['pm', 'pm', 'Athena (AI)', 'Project Manager & Delivery Architect'],
  ['tech_lead', 'tech_lead', 'Sarah Jenkins (AI)', 'Tech Lead & System Architect'],
  ['backend_core', 'backend', 'Marcus Aurelius (AI)', 'Senior Backend Engineer (Core Systems)'],
  ['backend_integrations', 'backend', 'Julius Caesar (AI)', 'Senior Backend Engineer (Integrations & Queues)'],
  ['frontend_app', 'frontend', 'Cleopatra (AI)', 'Senior Frontend Engineer (Next.js & App Surfaces)'],
  ['frontend_design_system', 'frontend', 'Alexander (AI)', 'UI Design System Engineer (Components & Tokens)'],
  ['qa', 'qa', 'Alan Turing (AI)', 'QA & Test Automation Specialist'],
  ['devops', 'devops', 'Joan of Arc (AI)', 'DevOps & Infrastructure Engineer'],
  ['designer', 'designer', 'Leonardo Da Vinci (AI)', 'UI/UX Designer & Accessibility Architect'],
  ['seo', 'seo', 'Ada Lovelace (AI)', 'Technical SEO Specialist & Performance Auditor'],
] as const;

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
    return {
      orchestration_framework: 'Vercel Workflow',
      model_engine_status: ready(model),
      worker_queue_status: ready(backgroundRunsConfigured(deps.env)),
      // Events are rows in the database, which has just answered.
      event_bus_status: 'ready',
      vector_store: 'PostgreSQL + pgvector',
      observability: 'None',
      memory_queue: 'Vercel Workflow',
      total_agent_seats: SEATS.length,
      active_agents: SEATS.map(([key, role, name, title]) => ({
        key,
        role,
        name,
        title,
        engine: model ?? 'No model configured',
        status: ready(model),
      })),
      rag_embeddings_count: embeddings,
      total_swarms_executed: total,
      successful_swarms: completed,
    };
  }
}

import type { Prisma } from '../../generated/prisma/client.js';
import type { EngineDeps } from '../deps.js';
import type { ToolRun } from './tools.js';

/** What the model said to one agent. */
export type Answer = { agentKey: string; text: string | null; error: string | null; attempts: number; tokens: number };

/**
 * Where a run of comment answers stands. It is kept in the run's own row: Vercel stores what the
 * steps give each other, so texts do not go through the workflow.
 */
export type PromptState = {
  mode: 'prompt';
  phase: string;
  /** The comment. */
  prompt: string;
  /** Keys of the agents that answer, in order, each once. */
  agents: string[];
  /** Id of the person who wrote the comment. */
  askedBy: number;
  /** A deployment is started at most once in a run, also when a step runs twice. */
  deployment: 'none' | 'requested';
  answered: number;
  /** What the present agent did before answering. */
  work?: { agentKey: string; tools: ToolRun[]; context: string[]; deployment: string | null };
  answer?: Answer;
};

const RUN_FIELDS = {
  task: { include: { project: { select: { name: true, description: true, githubRepo: true, organizationId: true } } } },
} satisfies Prisma.AgentExecutionTraceInclude;

type Row = Prisma.AgentExecutionTraceGetPayload<{ include: typeof RUN_FIELDS }>;
export type PromptRun = Row & { state: PromptState; organizationId: number };

/** The run, or null when it is over: failed because it took too long, or its ticket was deleted. */
export async function loadRun(deps: EngineDeps, id: number): Promise<PromptRun | null> {
  const row = await deps.db.agentExecutionTrace.findUnique({ where: { id }, include: RUN_FIELDS });
  if (row?.status !== 'running') return null;
  const organizationId = row.task.organizationId ?? row.task.project.organizationId;
  if (!organizationId) throw new Error('Agent runs need a ticket that belongs to a workspace.');
  return { ...row, organizationId, state: row.graphState as unknown as PromptState };
}

export async function saveState(db: Pick<EngineDeps['db'], 'agentExecutionTrace'>, run: PromptRun, patch: Partial<PromptState>): Promise<void> {
  run.state = { ...run.state, ...patch };
  await db.agentExecutionTrace.updateMany({ where: { id: run.id, status: 'running' }, data: { graphState: run.state } });
}

/** One name per thing a run writes, so that a step that runs twice writes it once. */
export const stepKey = (run: { id: number }, ...parts: string[]) => ['run', run.id, ...parts].join(':');

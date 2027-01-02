import type { Prisma } from '../../generated/prisma/client.js';
import type { EngineDeps } from '../deps.js';
import type { VerificationResult } from '../verification/result.js';
import type { DeveloperRole } from './prompts.js';

type Node = 'lead' | 'seo' | 'developer' | 'qa' | 'release';

/** Whose turn it is. This is all the workflow knows, because Vercel stores what its steps answer. */
export interface Turn {
  number: number;
  node: Node;
}

/**
 * Where a run of several agents stands, in the run's own row: of the graph, or of the chain,
 * which takes the same kind of turns in a fixed order. The web app and the CLI read `phase`, `error`,
 * `pr_url`, `branch` and `retrieved_context`.
 */
export type GraphState = {
  mode: 'graph' | 'chain';
  phase: string;
  turn?: Turn;
  /** What the person asked of the chain. */
  instruction?: string;
  retrieved_context?: string[];
  subtasks?: { role: string; task: string }[];
  /** Who writes the code. */
  developer?: DeveloperRole;
  branch?: string;
  /** The commit QA tests, and the only one that may be released. */
  head_sha?: string;
  pr_url?: string;
  pr_number?: number;
  files_modified?: string[];
  rejections?: number;
  qa_result?: string;
  qa_rejection_reason?: string;
  approval_id?: number;
  error?: string;
  /** Only during the turn that needs them. */
  answer?: { text: string | null; error: string | null; attempts: number; tokens: number };
  verification?: VerificationResult;
};

const RUN_FIELDS = {
  task: { include: { project: { select: { name: true, githubRepo: true, organizationId: true } } } },
} satisfies Prisma.AgentExecutionTraceInclude;

type Row = Prisma.AgentExecutionTraceGetPayload<{ include: typeof RUN_FIELDS }>;
export type GraphRun = Row & { state: GraphState; organizationId: number };

/** The run, or null when it is over or its ticket was deleted. */
export async function loadRun(deps: EngineDeps, id: number): Promise<GraphRun | null> {
  const row = await deps.db.agentExecutionTrace.findUnique({ where: { id }, include: RUN_FIELDS });
  if (row?.status !== 'running') return null;
  const organizationId = row.task.organizationId ?? row.task.project.organizationId;
  if (!organizationId) throw new Error('Agent runs need a ticket that belongs to a workspace.');
  return { ...row, organizationId, state: row.graphState as unknown as GraphState };
}

/** Everything in the state is plain data. */
export const asJson = (state: GraphState) => state as unknown as Prisma.InputJsonObject;

/** Finds the row only while the run is at this turn, so a step that runs twice changes nothing the second time. */
export const atTurn = (run: GraphRun) => ({
  id: run.id,
  status: 'running',
  graphState: { path: ['turn', 'number'], equals: run.state.turn!.number },
});

export async function saveState(deps: EngineDeps, run: GraphRun, patch: Partial<GraphState>): Promise<void> {
  run.state = { ...run.state, ...patch };
  await deps.db.agentExecutionTrace.updateMany({ where: atTurn(run), data: { graphState: asJson(run.state) } });
}

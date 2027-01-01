import { aiIsForAll } from '../common/modes.js';
import type { Prisma } from '../generated/prisma/client.js';
import { countHit, forgetHits, limitKey, type Limit } from '../rate-limit/rate-limits.js';
import type { EngineDeps } from './deps.js';
import { logError } from './safety/log-error.js';
import { wholeNumber } from './whole-number.js';

type Refusal = 'no_ticket' | 'no_repository' | 'not_available' | 'start_failed' | 'too_many_runs' | 'no_ai_access';

/** Why a run did not start, in words for the person who asked. */
export class RunRefusedError extends Error {
  constructor(
    readonly reason: Refusal,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Turning a plan into tickets has no ticket yet, so it has no run row. It holds a place here
 * instead: one per workspace, given back at the end, or by itself when the process died.
 */
const PLANNING: Limit = { name: 'agent-plan', hits: 1, seconds: 5 * 60 };

/** What every start of agents asks first. */
export function refuseWhenOff(env: EngineDeps['env']): void {
  if (env.AGENT_RUNS_ENABLED === 'false') {
    throw new RunRefusedError('not_available', 'Agent runs are not available right now.');
  }
}

/** The AI keys belong to the platform, so platform staff decide which workspaces may spend them. */
export async function refuseWithoutAi({ db, env }: Pick<EngineDeps, 'db' | 'env'>, organizationId: number | null): Promise<void> {
  if (aiIsForAll(env)) return;
  const workspace = organizationId && (await db.organization.findUnique({ where: { id: organizationId }, select: { aiAllowed: true } }));
  if (workspace && workspace.aiAllowed) return;
  throw new RunRefusedError('no_ai_access', 'AI agents are not switched on for this workspace. The operator of this TeamFlow has to allow them first.');
}

/** One start at a time: two at the same moment would both see the last free place. */
export async function oneStartAtATime(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(714001)`;
}

/**
 * Takes a place for a start of agents, or refuses. Only inside `oneStartAtATime`. The day is
 * counted last and apart from the runs: a refused start costs nothing, and deleting a ticket
 * with its runs gives nothing back.
 */
export async function takePlace(tx: Prisma.TransactionClient, { env, now }: EngineDeps, organizationId: number | null): Promise<void> {
  const perWorkspace = wholeNumber(env.AGENT_MAX_RUNS_PER_WORKSPACE, 3);
  const perPlatform = wholeNumber(env.AGENT_MAX_RUNS, 20);
  const perDay = wholeNumber(env.AGENT_MAX_RUNS_PER_DAY, 50);
  const workspace = String(organizationId);

  const status = 'running';
  const task = { OR: [{ organizationId }, { organizationId: null, project: { organizationId } }] };
  const plans = await tx.rateLimitBucket.findMany({
    where: { key: { startsWith: `${PLANNING.name}:` }, resetsAt: { gt: now() } },
    select: { key: true },
  });
  const plansHere = plans.filter(({ key }) => key === limitKey(PLANNING, workspace)).length;
  if ((await tx.agentExecutionTrace.count({ where: { status, task } })) + plansHere >= perWorkspace) {
    const message = `This workspace already has ${perWorkspace} agent run(s) at work, which is its limit. Try again when one has ended.`;
    throw new RunRefusedError('too_many_runs', message);
  }
  if ((await tx.agentExecutionTrace.count({ where: { status } })) + plans.length >= perPlatform) {
    throw new RunRefusedError('too_many_runs', 'All places for agent runs are taken right now. Try again in a few minutes.');
  }
  const wait = await countHit(tx, { name: 'agent-runs-day', hits: perDay, seconds: 24 * 60 * 60 }, workspace);
  if (wait) {
    const hours = Math.ceil(wait / 3600);
    const message = `This workspace has started ${perDay} agent run(s) within a day, which is its limit. Try again in ${hours} hour${hours === 1 ? '' : 's'}.`;
    throw new RunRefusedError('too_many_runs', message);
  }
}

/** Does work of the PM agent that belongs to no ticket, counted like a run. */
export async function withPlanningPlace<T>(deps: EngineDeps, organizationId: number, work: () => Promise<T>): Promise<T> {
  refuseWhenOff(deps.env);
  await refuseWithoutAi(deps, organizationId);
  const workspace = String(organizationId);
  await deps.db.$transaction(async (tx) => {
    await oneStartAtATime(tx);
    await takePlace(tx, deps, organizationId);
    if (await countHit(tx, PLANNING, workspace)) {
      throw new RunRefusedError('too_many_runs', 'Another plan of this workspace is being turned into tickets. Try again when that has ended.');
    }
  });
  try {
    return await work();
  } finally {
    await forgetHits(deps.db, PLANNING, workspace).catch((error) =>
      logError(`Workspace ${workspace}: the place of a plan could not be given back.`, error, deps.env),
    );
  }
}

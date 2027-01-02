import type { Prisma } from '../../generated/prisma/client.js';
import { recordInTransaction, type Work } from '../contributions/record.js';
import type { EngineDeps } from '../deps.js';
import { recordAgentEvent, type NewAgentEvent } from '../events/agent-events.js';
import { agentUser } from '../registry/agent-users.js';
import { agentSpec } from '../registry/registry.js';
import { WORDS } from './words.js';
import { asJson, atTurn, loadRun, type GraphRun, type GraphState, type Turn } from './graph-state.js';

/** The longest way through the graph needs twelve: the plan, the SEO step, three rounds of code, review and tests, and the release. */
const MOST_TURNS = 15;
/** The same time after which a run without news counts as dead. */
const LONGEST_RUN_MS = 20 * 60 * 1000;

export type Event = Pick<NewAgentEvent, 'type' | 'message' | 'currentWork' | 'remainingWork' | 'recipientKey' | 'metadata' | 'senderKey'>;
type End = { status: 'completed' | 'failed' | 'awaiting_approval'; error?: string };

/** What one turn leaves behind. */
export interface Outcome {
  /** One line for the list of steps of the run. The chain writes whole lines, with the id of the comment. */
  step: ({ action: string; message: string } & Prisma.InputJsonObject) | ((commentId: number | null) => Prisma.InputJsonObject);
  comment?: string;
  activities?: [action: string, details: Prisma.InputJsonObject][];
  event: Event;
  /** What the agent finished in this turn, when it counts in its calendar. */
  contribution?: Work;
  state?: Partial<GraphState>;
  tokens?: number;
  next: Turn['node'] | End;
}

const eventOf = (run: GraphRun) => ({ taskId: run.taskId, traceId: run.id, sessionId: run.sessionId });
/** One name per thing a turn writes, so that a step that runs twice writes it once. */
const stepKey = (run: GraphRun, name: string) => `run:${run.id}:turn:${run.state.turn?.number ?? 0}:${name}`;

/** The heading of every comment of an agent. */
export function heading(agentKey: string): string {
  const { name, role } = agentSpec(agentKey);
  return `**${name} - ${role}**\n\n`;
}

/** Announces the run and gives its first turn. */
export async function beginRun(deps: EngineDeps, traceId: number): Promise<Turn | null> {
  const run = await loadRun(deps, traceId);
  if (!run) return null;
  if (run.state.turn) return run.state.turn;
  const { queued, started } = WORDS[run.state.mode];
  await recordAgentEvent(deps, { ...eventOf(run), ...queued, stepKey: stepKey(run, 'queued') });
  await recordAgentEvent(deps, { ...eventOf(run), ...started, stepKey: stepKey(run, 'started') });
  const turn: Turn = { number: 1, node: 'lead' };
  const graphState = asJson({ ...run.state, phase: 'running', turn });
  await deps.db.agentExecutionTrace.updateMany({ where: { id: traceId, status: 'running' }, data: { graphState } });
  return turn;
}

/** The run while it is at this turn. Null when the turn is done already, or the run is over or took too long. */
export async function loadTurn(deps: EngineDeps, traceId: number, turn: Turn): Promise<GraphRun | null> {
  const run = await loadRun(deps, traceId);
  if (run?.state.turn?.number !== turn.number) return null;
  if (deps.now().getTime() - run.createdAt.getTime() < LONGEST_RUN_MS) return run;
  await stopRun(deps, run, 'it took longer than 20 minutes');
  return null;
}

/** Whose turn it is now. Null when the run is over. */
export async function presentTurn(deps: EngineDeps, traceId: number): Promise<Turn | null> {
  return (await loadRun(deps, traceId))?.state.turn ?? null;
}

/** Says what an agent is doing during its turn. */
export async function announce(deps: EngineDeps, run: GraphRun, agentKey: string, event: Event): Promise<void> {
  await recordAgentEvent(deps, { ...eventOf(run), senderKey: agentKey, ...event, stepKey: stepKey(run, event.type) });
}

const runFailed = ({ state }: GraphRun, reason: string): Event => ({
  type: 'failed',
  message: `The ${WORDS[state.mode].name} stopped because: ${reason}`,
  currentWork: 'Run failed',
  remainingWork: ['resolve the reported blocker', 'retry the run'],
});

function endOf(run: GraphRun, next: Outcome['next']): End | null {
  if (typeof next === 'object') return next;
  if (run.state.turn!.number < MOST_TURNS) return null;
  return { status: 'failed', error: `it did not come to an end within ${MOST_TURNS} turns` };
}

/** A run that waits for a person has not ended for them, and the chain's last agent has said it all. */
function lastEvent(run: GraphRun, { status, error }: End): Event | null {
  if (status === 'failed') return runFailed(run, error!);
  return status === 'completed' ? WORDS[run.state.mode].finished : null;
}

function endedRow(deps: EngineDeps, run: GraphRun, { status, error }: End): Prisma.AgentExecutionTraceUpdateManyMutationInput {
  const { turn: _turn, answer: _answer, verification: _verification, ...kept } = run.state;
  const now = deps.now();
  return {
    status,
    graphState: asJson({ ...kept, phase: status, ...(error && { error }) }),
    finishedAt: now,
    durationSeconds: (now.getTime() - run.createdAt.getTime()) / 1000,
  };
}

/**
 * Ends a turn: comment, history, events, state and the next turn are written together or not at
 * all. `decide` runs inside that transaction, for a turn that also changes the ticket or asks for
 * an approval. When the turn is done already, nothing happens.
 */
export async function finishTurn(
  deps: EngineDeps,
  run: GraphRun,
  agentKey: string,
  decide: (tx: Prisma.TransactionClient, agentId: number) => Promise<Outcome> | Outcome,
): Promise<void> {
  // Before the transaction: it makes the account at first use, and may fail doing so.
  const agent = await agentUser(deps, agentKey, run.organizationId);
  const { role } = agentSpec(agentKey);
  await deps.db.$transaction(async (tx) => {
    // Holds the row, so the same step running twice at this moment waits here and then finds nothing.
    const { count } = await tx.agentExecutionTrace.updateMany({ where: atTurn(run), data: { status: 'running' } });
    if (!count) return;
    const inside = { ...deps, db: tx as EngineDeps['db'] };
    const { step, comment, activities = [], event, contribution, state, tokens = 0, next } = await decide(tx, agent.id);
    const now = deps.now();
    const written = comment && await tx.comment.create({ data: { taskId: run.taskId, authorId: agent.id, body: comment, stepKey: stepKey(run, 'comment') } });
    for (const [index, [action, details]] of activities.entries()) {
      // One millisecond apart: people read them in this order.
      const createdAt = new Date(now.getTime() + index);
      await tx.taskActivity.create({ data: { taskId: run.taskId, actorId: agent.id, action, details, createdAt } });
    }
    await recordAgentEvent(inside, { ...eventOf(run), senderKey: agentKey, ...event, stepKey: stepKey(run, 'done') });
    if (contribution) {
      const { taskId, organizationId, task } = run;
      await recordInTransaction(inside, { ...contribution, agentId: agent.id, organizationId, projectId: task.projectId, taskId });
    }

    const line = typeof step === 'function' ? step(written ? written.id : null) : { node: agentKey, agent_role: role, ...step };
    const said = { ...line, timestamp: now.toISOString() };
    const steps = [...(run.steps as Prisma.InputJsonArray), said];
    const { answer: _answer, verification: _verification, ...kept } = run.state;
    run.state = { ...kept, ...state };
    const end = endOf(run, next);
    const last = end && lastEvent(run, end);
    if (last) {
      await recordAgentEvent(inside, { ...eventOf(run), ...last, stepKey: stepKey(run, 'end') });
    }
    const turn = { number: run.state.turn!.number + 1, node: next as Turn['node'] };
    const row = end ? endedRow(deps, run, end) : { graphState: asJson({ ...run.state, turn }) };
    await tx.agentExecutionTrace.update({ where: { id: run.id }, data: { ...row, steps, tokensUsed: { increment: tokens } } });
  });
}

/** Ends a run that cannot go on. */
async function stopRun(deps: EngineDeps, run: GraphRun, reason: string): Promise<void> {
  await recordAgentEvent(deps, { ...eventOf(run), ...runFailed(run, reason), stepKey: `run:${run.id}:stopped` });
  await deps.db.agentExecutionTrace.updateMany({
    where: { id: run.id, status: 'running' },
    data: endedRow(deps, run, { status: 'failed', error: reason }),
  });
}

/** For an error nobody expected. Its text is in the log only: it can hold internal details. */
export async function failRun(deps: EngineDeps, traceId: number): Promise<void> {
  const run = await loadRun(deps, traceId);
  if (run) await stopRun(deps, run, 'an internal error in TeamFlow');
}

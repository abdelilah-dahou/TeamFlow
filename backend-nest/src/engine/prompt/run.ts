import type { EngineDeps } from '../deps.js';
import { recordAgentEvent } from '../events/agent-events.js';
import { attemptModel, firstAttempt, type ModelProgress } from '../model/generate-text.js';
import { retrieveContext } from '../rag/knowledge.js';
import { agentSpec } from '../registry/registry.js';
import { newMarkers } from '../safety/quote.js';
import { deployOnOrder } from './deploy-order.js';
import { mentionPrompt } from './mention-prompt.js';
import { loadRun, saveState, stepKey, type PromptRun } from './run-state.js';
import { runTools, type ToolRun } from './tools.js';

const COMMENTS_READ = 5;

const eventOf = (run: PromptRun) => ({ taskId: run.taskId, traceId: run.id, sessionId: run.sessionId });

/** Announces the run. Gives the keys of the agents that will answer; none when the run is over. */
export async function beginRun(deps: EngineDeps, traceId: number): Promise<string[]> {
  const run = await loadRun(deps, traceId);
  if (!run) return [];
  const { agents } = run.state;
  await recordAgentEvent(deps, {
    ...eventOf(run),
    type: 'queued',
    message: `The prompt is queued for ${agents.length} agent seat(s).`,
    currentWork: 'Waiting for worker capacity',
    remainingWork: ['agent analysis', 'available tool work', 'response'],
    metadata: { agents },
    stepKey: stepKey(run, 'queued'),
  });
  await saveState(deps.db, run, { phase: 'running' });
  return agents;
}

/** What an agent does before it answers: it reads about the project and carries out clear orders. */
export async function prepareAgent(deps: EngineDeps, traceId: number, agentKey: string): Promise<void> {
  const run = await loadRun(deps, traceId);
  if (!run || run.state.work?.agentKey === agentKey) return;
  const { task, organizationId, state } = run;
  const { role, title } = agentSpec(agentKey);
  await recordAgentEvent(deps, {
    ...eventOf(run),
    type: 'started',
    senderKey: agentKey,
    message: `I received the prompt and am starting the ${title} work now.`,
    currentWork: `Responding as ${title}`,
    remainingWork: ['analyze context', 'perform available tools', 'report result'],
    stepKey: stepKey(run, agentKey, 'started'),
  });

  const context = await retrieveContext(deps, `${task.title} ${state.prompt}`, { organizationId, projectId: task.projectId });
  const { githubRepo } = task.project;
  const tools: ToolRun[] = await runTools(deps, { ticket: task, githubRepo, role, prompt: state.prompt, contextCount: context.length });
  let deployment: string | null = null;
  if (role === 'devops') {
    const { asked, says } = await deployOnOrder(deps, run);
    if (asked) tools.push({ name: 'request_staging_deployment', output: says! });
    deployment = says;
  }
  await saveState(deps.db, run, { work: { agentKey, tools, context, deployment }, answer: undefined });
}

/**
 * Makes at most one request to the model. Null when the agent has its answer, which stays in the
 * run's row; otherwise when and with what to try again.
 */
export async function askAgent(
  deps: EngineDeps,
  traceId: number,
  agentKey: string,
  progress: ModelProgress | null,
): Promise<{ next: ModelProgress; waitMs: number } | null> {
  const run = await loadRun(deps, traceId);
  if (!run || run.state.answer?.agentKey === agentKey) return null;
  const { task, state } = run;
  const latest = await deps.db.comment.findMany({
    where: { taskId: task.id },
    orderBy: { createdAt: 'desc' },
    take: COMMENTS_READ,
    include: { author: { select: { name: true } } },
  });
  const prompt = mentionPrompt({
    agentKey,
    ticket: task,
    project: task.project,
    prompt: state.prompt,
    context: state.work?.context ?? [],
    comments: latest.reverse().map(({ author, body }) => ({ author: author && author.name, body })),
    toolNames: (state.work?.tools ?? []).map(({ name }) => name),
  }, newMarkers());
  const step = await attemptModel(deps, prompt, progress ?? firstAttempt(deps));
  if ('next' in step) return step;
  const { text, error, attempts, totalTokens } = step.result;
  await saveState(deps.db, run, { answer: { agentKey, text, error, attempts, tokens: totalTokens ?? 0 } });
  return null;
}

/** Ends the run. It has failed when no agent got an answer from the model. */
export async function finishRun(deps: EngineDeps, traceId: number): Promise<void> {
  const run = await loadRun(deps, traceId);
  if (!run) return;
  const { prompt, agents, answered } = run.state;
  const now = deps.now();
  await deps.db.agentExecutionTrace.updateMany({
    where: { id: run.id, status: 'running' },
    data: {
      status: answered ? 'completed' : 'failed',
      graphState: { mode: 'prompt', phase: answered ? 'completed' : 'no_answer', prompt, agents, responses: answered },
      finishedAt: now,
      durationSeconds: (now.getTime() - run.createdAt.getTime()) / 1000,
    },
  });
}

/** For an error nobody expected. Its text is in the log only: it can hold internal details. */
export async function failRun(deps: EngineDeps, traceId: number): Promise<void> {
  const run = await loadRun(deps, traceId);
  if (!run) return;
  const { prompt, agents, answered } = run.state;
  await recordAgentEvent(deps, {
    ...eventOf(run),
    type: 'failed',
    message: 'The agent run stopped because of an internal error.',
    currentWork: 'Run failed',
    remainingWork: ['retry the run'],
    stepKey: stepKey(run, 'failed'),
  });
  await deps.db.agentExecutionTrace.updateMany({
    where: { id: run.id, status: 'running' },
    data: {
      status: 'failed',
      graphState: { mode: 'prompt', phase: 'failed', prompt, agents, responses: answered },
      finishedAt: deps.now(),
    },
  });
}

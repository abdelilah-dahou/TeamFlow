import type { Prisma } from '../../generated/prisma/client.js';
import { ticketBranch } from '../code/read-answer.js';
import type { EngineDeps } from '../deps.js';
import { reasonFor } from '../github/errors.js';
import { branchHead } from '../github/read.js';
import { openProjectRepository } from '../github/repository.js';
import { commitTicketAnswer, type TicketChange } from '../github/ticket-change.js';
import { askForTurn, whyNoAnswer } from '../graph/ask.js';
import type { GraphRun, GraphState, Turn } from '../graph/graph-state.js';
import { finishTurn, loadTurn, presentTurn, type Outcome } from '../graph/turns.js';
import type { ModelProgress } from '../model/generate-text.js';
import { agentUser } from '../registry/agent-users.js';
import { agentSpec } from '../registry/registry.js';
import { chainStep, titled } from './chain-step.js';
import { backendPrompt, frontendPrompt } from './prompts.js';

export function askChainDeveloper(deps: EngineDeps, traceId: number, turn: Turn, progress: ModelProgress | null) {
  return askForTurn(deps, traceId, turn, progress, ({ task, state }, rejection, markers) =>
    state.developer === 'backend'
      ? backendPrompt(task, { instruction: state.instruction, context: state.retrieved_context, rejection }, markers)
      : frontendPrompt(task, { rejection }, markers),
  );
}

interface Work {
  /** What the comment says about files, checks and Git. */
  report: string;
  state: Partial<GraphState>;
}

/** Nothing new was committed: the branch may still have the same files from an earlier run. */
async function earlierHead(deps: EngineDeps, { task }: GraphRun, isLastTry: boolean): Promise<{ sha: string | null } | string> {
  try {
    return { sha: await branchHead(await openProjectRepository(deps, task.projectId), ticketBranch(task)) };
  } catch (error) {
    return reasonFor(error, isLastTry);
  }
}

function stateAfter({ state, task }: GraphRun, { files, pullRequest }: TicketChange, sha: string | null): Work['state'] {
  if (!sha) return {};
  return {
    branch: ticketBranch(task),
    head_sha: sha,
    pr_url: pullRequest?.url ?? state.pr_url ?? task.prUrl,
    pr_number: pullRequest?.number ?? state.pr_number,
    files_modified: [...new Set([...(state.files_modified ?? []), ...files])],
  };
}

/** Puts the files on the ticket's branch, which both developers share. A text is the reason why the chain cannot go on. */
async function save(deps: EngineDeps, run: GraphRun, stepId: string, isLastTry: boolean): Promise<Work | string> {
  const role = run.state.developer!;
  const { organizationId } = run;
  const { id, email } = await agentUser(deps, role, organizationId);
  const agent = { id, name: agentSpec(role).name, email, role };
  const change = await commitTicketAnswer(deps, {
    ticket: run.task, agent, organizationId, answer: run.state.answer!.text!, stepId, isLastTry,
  });
  if (change.problem) return change.problem;
  if (!change.commit) return { report: '\n\nThe answer of the language model has no files in the asked form, so nothing was saved.', state: {} };
  const head = change.commit.committed ? change.commit : await earlierHead(deps, run, isLastTry);
  return typeof head === 'string' ? `The branch could not be read: ${head}` : { report: change.report, state: stateAfter(run, change, head.sha) };
}

function blocked(run: GraphRun, reason: string, hasAnswer: boolean): Outcome {
  const from = run.state.developer!;
  const content = titled(from) + reason;
  return {
    step: chainStep({ step: from === 'backend' ? 2 : 3, from, to: 'tech_lead', action: 'No Code Saved', content }),
    comment: content,
    event: {
      type: 'blocked',
      message: hasAnswer ? 'No code was saved.' : 'No code was generated.',
      currentWork: hasAnswer ? 'Failed to save the code' : 'Failed to generate code',
      remainingWork: [hasAnswer ? 'resolve the reported blocker' : 'configure language model'],
    },
    next: { status: 'failed', error: reason },
  };
}

function backendDone({ task }: GraphRun, { report, state }: Work): Outcome {
  const content =
    `${titled('backend')}**Sprint Daily Standup & Handoff to @frontend_app & @tech_lead:**\n\n` +
    `Hey ${agentSpec('frontend').name}! This is the backend step for **#${task.id} : ${task.title}**.\n\n` +
    `- **Branch:** \`${ticketBranch(task)}\`${report}\n\n` +
    'GitHub Actions tests the branch in the QA step. Ready for @frontend_app Next.js frontend UI integration!';
  return {
    step: chainStep({ step: 2, from: 'backend', to: 'frontend', action: 'Backend Code & Handoff', content }),
    comment: content,
    activities: [['agent_handoff', { from: 'backend', to: 'frontend', step: 'code_backend_completed' }]],
    event: {
      type: 'handoff',
      recipientKey: 'frontend_app',
      message: 'I completed the backend generation step and handed the recorded output to frontend.',
      currentWork: 'Waiting for frontend integration',
      remainingWork: ['frontend step', 'QA decision', 'merge review', 'release step'],
    },
    state: { ...state, developer: 'frontend' },
    next: 'developer',
  };
}

function frontendDone({ task }: GraphRun, { report, state }: Work): Outcome {
  const content =
    `${titled('frontend')}**Sprint Daily Standup & Handoff to @qa & @tech_lead:**\n\n` +
    `Hey ${agentSpec('qa').name}! This is the frontend step for **#${task.id} : ${task.title}**.${report}\n\n` +
    'Ticket moved to **QA / Ready for Test** for @qa Validation Contract check.';
  return {
    step: chainStep({ step: 3, from: 'frontend', to: 'qa', action: 'Frontend Code & QA Ready', content }),
    comment: content,
    activities: [['agent_handoff', { from: 'frontend', to: 'qa', step: 'code_frontend_completed' }]],
    event: {
      type: 'handoff',
      recipientKey: 'qa',
      message: 'I completed the frontend generation step and handed the current result to QA.',
      currentWork: 'Waiting for QA decision',
      remainingWork: ['QA decision', 'merge review', 'release step'],
    },
    state,
    next: 'qa',
  };
}

/** A ticket that a person closed meanwhile stays closed. */
export const moveOpenTicket = (tx: Prisma.TransactionClient, taskId: number, status: string) =>
  tx.task.updateMany({ where: { id: taskId, status: { not: 'done' } }, data: { status } });

/** Saves the files of the answer and hands over: the backend developer to the frontend one, and that one to QA. */
export async function handInChainWork(
  deps: EngineDeps,
  traceId: number,
  turn: Turn,
  { stepId, isLastTry }: { stepId: string; isLastTry: boolean },
): Promise<Turn | null> {
  const run = await loadTurn(deps, traceId, turn);
  if (run) {
    const isBackend = run.state.developer === 'backend';
    const noAnswer = whyNoAnswer(run);
    const work = noAnswer ?? (await save(deps, run, stepId, isLastTry));
    await finishTurn(deps, run, isBackend ? 'backend_core' : 'frontend_app', async (tx) => {
      const tokens = run.state.answer?.tokens;
      if (typeof work === 'string') return { ...blocked(run, work, !noAnswer), tokens };
      const prUrl = work.state.pr_url;
      // The ticket shows the pull request as soon as there is one.
      if (prUrl) await tx.task.update({ where: { id: run.taskId }, data: { prUrl } });
      if (isBackend) return { ...backendDone(run, work), tokens };
      await moveOpenTicket(tx, run.taskId, 'qa');
      return { ...frontendDone(run, work), tokens };
    });
  }
  return presentTurn(deps, traceId);
}

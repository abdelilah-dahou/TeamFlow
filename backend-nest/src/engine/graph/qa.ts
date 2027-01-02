import type { Prisma } from '../../generated/prisma/client.js';
import { testedWork } from '../contributions/ticket-work.js';
import type { EngineDeps } from '../deps.js';
import { commentOnPullRequest } from '../github/pull-requests.js';
import { openProjectRepository } from '../github/repository.js';
import { errorText } from '../safety/log-error.js';
import { sanitizeSensitiveData } from '../safety/secret-scan.js';
import type { PendingVerification, VerificationResult } from '../verification/result.js';
import { checkVerification, startVerification } from '../verification/verify-commit.js';
import { saveState, type GraphRun, type Turn } from './graph-state.js';
import { cleanText, metricsOf, MOST_REJECTIONS, qaComment, stoppedText } from './qa-report.js';
import { announce, finishTurn, loadTurn, presentTurn, type Outcome } from './turns.js';

type Activity = [action: string, details: Prisma.InputJsonObject];

/** The result is in the run's row. It holds logs of the project, so the workflow does not get to see it. */
const DECIDED = { status: 'decided' } as const;
type Look = typeof DECIDED | PendingVerification;

async function keep(deps: EngineDeps, run: GraphRun, result: VerificationResult | PendingVerification): Promise<Look> {
  if (result.status === 'waiting') return result;
  await saveState(deps, run, { verification: result });
  return DECIDED;
}

/** First look at the commit of the developer. */
export async function startTests(deps: EngineDeps, traceId: number, turn: Turn): Promise<Look> {
  const run = await loadTurn(deps, traceId, turn);
  if (!run || run.state.verification) return DECIDED;
  if (run.state.mode === 'graph') {
    await announce(deps, run, 'qa', {
      type: 'progress',
      message: 'I am evaluating the recorded implementation result against the current QA gate.',
      currentWork: 'Evaluating QA decision',
      remainingWork: ['record QA evidence', 'release handoff'],
    });
  }
  const { head_sha: sha = '', files_modified: files = [] } = run.state;
  return keep(deps, run, await startVerification(deps, { projectId: run.task.projectId, sha, filesWritten: files.length }));
}

/** One more look at tests that were still running. */
export async function lookAtTests(deps: EngineDeps, traceId: number, turn: Turn, pending: PendingVerification): Promise<Look> {
  const run = await loadTurn(deps, traceId, turn);
  if (!run || run.state.verification) return DECIDED;
  return keep(deps, run, await checkVerification(deps, pending));
}

const PATH = ['todo', 'in_progress', 'in_review', 'qa'];

/** Moves the ticket to QA, and back to work when it was rejected. One that a person closed stays closed. */
async function moveTicket(tx: Prisma.TransactionClient, taskId: number, result: VerificationResult, reason: string): Promise<Activity[]> {
  const { status } = await tx.task.findUniqueOrThrow({ where: { id: taskId } });
  const at = PATH.indexOf(status);
  if (at < 0) return [];
  const rejected = result.status === 'failed';
  const steps = [...PATH.slice(at), ...(rejected ? ['in_progress'] : [])];
  await tx.task.update({
    where: { id: taskId },
    data: { status: steps.at(-1), qaRejected: rejected, qaRejectionReason: rejected ? reason : '' },
  });
  return steps.slice(1).map((to, index) => ['status_changed', { from: steps[index], to }]);
}

type Decision = Pick<Outcome, 'next' | 'event'> & { action: string; message: string; activity: Activity };

function decide(run: GraphRun, result: VerificationResult, reason: string, rejections: number): Decision {
  const { executor, durationSeconds, steps } = result;
  const event = { currentWork: 'QA decision recorded' };
  if (result.status === 'passed') {
    return {
      action: 'qa_validation',
      message: `QA Agent: Verification passed via ${executor} (${steps.length} steps).`,
      activity: ['qa_validated', { executor, duration_s: durationSeconds, decision: 'passed' }],
      event: {
        ...event, type: 'handoff', recipientKey: 'devops', remainingWork: ['release handoff'],
        message: 'I recorded a passing QA decision and handed the run to the release step.',
      },
      next: 'release',
    };
  }
  if (result.status === 'unverified') {
    return {
      action: 'qa_unverified',
      message: `QA Agent: Workspace unverified: ${reason}.`,
      activity: ['qa_unverified', { executor, reason, decision: 'unverified' }],
      event: {
        ...event, type: 'blocked', recipientKey: 'tech_lead', remainingWork: ['human QA review'],
        message: `Automated verification was not possible: ${reason}. Ticket is waiting for human QA validation.`,
      },
      next: { status: 'completed' },
    };
  }
  const isLast = rejections >= MOST_REJECTIONS;
  return {
    action: 'qa_rejection',
    message: `QA Agent: Verification failed: ${reason}.${isLast ? ` Swarm stopped after ${rejections} rejections.` : ''}`,
    activity: ['qa_rejected', { executor, reason, decision: 'failed' }],
    event: isLast
      ? { ...event, type: 'blocked', recipientKey: 'human', remainingWork: ['human review of repeated QA failures'], message: stoppedText(rejections) }
      : {
          ...event, type: 'blocked', remainingWork: ['resolve QA rejection', 'repeat QA'],
          recipientKey: run.state.developer === 'backend' ? 'backend_core' : 'frontend_app',
          message: `I blocked the release and returned the work for correction: ${reason}`,
        },
    next: isLast ? { status: 'completed' } : 'developer',
  };
}

/** For people who read the pull request only. The ticket has the same text, so a failure here is no reason to stop. */
async function tellPullRequest(deps: EngineDeps, run: GraphRun, comment: string, stepId: string): Promise<void> {
  if (!run.state.pr_number) return;
  try {
    const repository = await openProjectRepository(deps, run.task.projectId);
    await commentOnPullRequest(repository, run.state.pr_number, comment, stepId);
  } catch (error) {
    console.warn(`Run ${run.id}: the QA report is not on the pull request.`, errorText(error));
  }
}

/** Reports the saved result and decides who is next: the release, the developer again, or nobody. */
export async function reportTests(deps: EngineDeps, traceId: number, turn: Turn, stepId: string): Promise<Turn | null> {
  const run = await loadTurn(deps, traceId, turn);
  if (run) {
    const { developer, pr_url: prUrl = '', rejections: before = 0 } = run.state;
    const result = run.state.verification!;
    const reason = cleanText(result.reason, deps.env);
    const rejections = before + Number(result.status === 'failed');
    const comment = sanitizeSensitiveData(qaComment(result, { developer: developer!, prUrl, rejections }, deps.env), deps.env);
    await tellPullRequest(deps, run, comment, stepId);

    const { action, message, activity, event, next } = decide(run, result, reason, rejections);
    const metrics = metricsOf(result);
    const rejection_reason = result.status === 'passed' ? null : reason;
    await finishTurn(deps, run, 'qa', async (tx) => ({
      step: { action, message, qa_result: result.status, rejection_reason, metrics },
      comment,
      activities: [...(await moveTicket(tx, run.taskId, result, reason)), activity],
      event: { ...event, metadata: { qa_result: result.status, reason: rejection_reason, metrics } },
      contribution: testedWork(run.task, run.state.head_sha, result),
      state: { rejections, qa_result: result.status, qa_rejection_reason: rejection_reason ?? '' },
      next,
    }));
  }
  return presentTurn(deps, traceId);
}

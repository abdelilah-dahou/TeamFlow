import type { Prisma } from '../../generated/prisma/client.js';
import { ticketBranch } from '../code/read-answer.js';
import { testedWork } from '../contributions/ticket-work.js';
import type { EngineDeps } from '../deps.js';
import { reasonFor } from '../github/errors.js';
import { branchHead } from '../github/read.js';
import { openProjectRepository } from '../github/repository.js';
import type { GraphRun, Turn } from '../graph/graph-state.js';
import { cleanText, metricsOf } from '../graph/qa-report.js';
import { finishTurn, loadTurn, presentTurn, type Outcome } from '../graph/turns.js';
import { sanitizeSensitiveData } from '../safety/secret-scan.js';
import type { VerificationResult } from '../verification/result.js';
import { chainStep, type Member } from './chain-step.js';
import { checkContract, newContract, type BranchState, type Clause } from './contract.js';
import { moveOpenTicket } from './developer.js';
import { chainQaComment } from './qa-report.js';

async function lookAtBranch(deps: EngineDeps, { task, state }: GraphRun, isLastTry: boolean): Promise<BranchState> {
  const branch = ticketBranch(task);
  const tested = state.head_sha ?? '';
  if (!tested) return { branch, tested, head: { sha: null } };
  try {
    return { branch, tested, head: { sha: await branchHead(await openProjectRepository(deps, task.projectId), branch) } };
  } catch (error) {
    return { branch, tested, head: { problem: reasonFor(error, isLastTry) } };
  }
}

interface Decision {
  action: string;
  to: Member;
  status?: string;
  activity: [action: string, details: Prisma.InputJsonObject];
  event: Outcome['event'];
  next: Outcome['next'];
}

function decide({ status, executor, durationSeconds }: VerificationResult, reason: string, score: number): Decision {
  if (status === 'passed') {
    return {
      action: 'Contract Validation Signoff',
      to: 'tech_lead',
      activity: ['qa_validated', { executor, duration_s: durationSeconds, compliance_score: score, decision: 'approved' }],
      event: {
        type: 'handoff', recipientKey: 'tech_lead',
        message: 'I recorded a passing QA decision and handed the result to the Tech Lead.',
        currentWork: 'Waiting for merge review', remainingWork: ['merge review', 'release step'],
      },
      next: 'release',
    };
  }
  if (status === 'unverified') {
    return {
      action: 'Contract Validation Unverified',
      to: 'tech_lead',
      status: 'qa',
      activity: ['qa_unverified', { executor, reason, decision: 'unverified' }],
      event: {
        type: 'blocked', recipientKey: 'tech_lead',
        message: `QA Gate Unverified: ${reason}. Waiting for human QA validation.`,
        currentWork: 'Waiting for human QA validation', remainingWork: ['human QA review', 'merge review', 'release step'],
      },
      next: { status: 'completed' },
    };
  }
  return {
    action: 'Contract Validation Rejection',
    to: 'backend',
    status: 'in_progress',
    activity: ['qa_rejected', { executor, reason, decision: 'failed' }],
    event: {
      type: 'blocked', recipientKey: 'backend_core',
      message: `QA Gate Rejected: ${reason}`,
      currentWork: 'Verification failed', remainingWork: ['fix code errors', 'repeat QA validation'],
    },
    next: { status: 'completed' },
  };
}

/** Reports the saved result with the contract. Only a pass goes on, to the question about the release; the chain never repeats. */
export async function reportChainTests(deps: EngineDeps, traceId: number, turn: Turn, isLastTry: boolean): Promise<Turn | null> {
  const run = await loadTurn(deps, traceId, turn);
  if (run) {
    const result = run.state.verification!;
    const clean = (text: string) => cleanText(text, deps.env);
    const reason = clean(result.reason);
    const branch = await lookAtBranch(deps, run, isLastTry);
    const saved = run.task.validationContract as unknown as Clause[];
    const contract = checkContract(saved.length ? saved : newContract(run.task.title), result, { reason, branch, now: deps.now(), clean });
    const content = sanitizeSensitiveData(chainQaComment(result, contract, branch.branch, deps.env), deps.env);
    const metrics = metricsOf(result);
    const isRejected = result.status === 'failed';
    const { action, to, status, activity: [name, details], event, next } = decide(result, reason, contract.score);

    await finishTurn(deps, run, 'qa', async (tx) => {
      await tx.task.update({
        where: { id: run.taskId },
        data: {
          validationContract: contract.clauses.map((clause) => ({ ...clause })),
          contractComplianceScore: contract.score,
          qaRejected: isRejected,
          qaRejectionReason: isRejected ? reason : '',
        },
      });
      if (status) await moveOpenTicket(tx, run.taskId, status);
      return {
        step: chainStep({ step: 4, from: 'qa', to, action, content }),
        comment: content,
        activities: [[name, { ...details, metrics }]],
        event: { ...event, metadata: { qa_result: result.status, reason, metrics } },
        contribution: testedWork(run.task, run.state.head_sha, result),
        state: { qa_result: result.status, qa_rejection_reason: reason },
        next,
      };
    });
  }
  return presentTurn(deps, traceId);
}

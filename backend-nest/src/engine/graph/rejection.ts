import type { EngineDeps } from '../deps.js';
import { cut } from '../safety/text-safety.js';
import type { metricsOf } from './qa-report.js';
import { cleanText, SHOWN_LINES } from './qa-report.js';
import type { GraphRun } from './graph-state.js';

const MOST_CHARACTERS = 6000;

interface SaidByQa {
  qa_result?: string;
  metrics?: Pick<ReturnType<typeof metricsOf>, 'steps'>;
}

/** What the tests of this run wrote when they failed last. */
function failedOutput(run: GraphRun): string[] {
  const last = (run.steps as unknown as SaidByQa[]).findLast(({ qa_result }) => qa_result);
  return (last?.metrics?.steps ?? [])
    .filter(({ conclusion, output_tail }) => output_tail && !['success', 'skipped'].includes(conclusion))
    .map(({ name, output_tail }) => `${name}:\n${output_tail.split(/\r?\n/).slice(-SHOWN_LINES).join('\n').trimEnd()}`);
}

/** Why the last work on the ticket was sent back, by QA or by the person who decides the release. Null when it was not. */
export async function whyRejected(deps: EngineDeps, run: GraphRun): Promise<string | null> {
  const { qaRejected, qaRejectionReason } = run.task;
  let reason = qaRejected ? [qaRejectionReason, ...failedOutput(run)].filter(Boolean).join('\n') : '';
  if (!qaRejected) {
    const decided = await deps.db.approvalRequest.findFirst({
      where: { taskId: run.taskId },
      orderBy: { id: 'desc' },
      select: { status: true, decisionReason: true },
    });
    if (decided?.status === 'rejected') reason = decided.decisionReason;
  }
  return reason ? cut(cleanText(reason, deps.env), MOST_CHARACTERS) : null;
}

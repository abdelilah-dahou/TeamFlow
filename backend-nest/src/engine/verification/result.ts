/** "unverified" is every case where nobody can say that the code works. It is never treated as passed. */
type VerificationStatus = 'passed' | 'failed' | 'unverified';
type StepConclusion = 'success' | 'failure' | 'timed_out' | 'skipped' | 'error';

export interface StepResult {
  name: string;
  conclusion: StepConclusion;
  durationSeconds: number;
  /** The end of the log, for a step that failed. Written by the project's code: never trust it. */
  outputTail: string;
}

export interface VerificationResult {
  status: VerificationStatus;
  /** Who decided: GitHub's test run, a look at the files, or nobody. */
  executor: 'github_actions' | 'static' | 'none';
  /** One sentence; empty only when it passed. */
  reason: string;
  steps: StepResult[];
  durationSeconds: number;
  detailsUrl: string;
}

/** A test run that has no answer yet. A workflow keeps it between two checks, so it holds only identifiers. */
export interface PendingVerification {
  status: 'waiting';
  projectId: number;
  sha: string;
  startedAt: number;
  /** The files of the commit were looked at, and only the test run is missing. */
  filesAccepted: boolean;
  /** How long to sleep before the next check. */
  waitMs: number;
}

export const failedSteps = ({ steps }: VerificationResult): StepResult[] =>
  steps.filter(({ conclusion }) => conclusion !== 'success' && conclusion !== 'skipped');

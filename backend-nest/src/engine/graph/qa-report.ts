import { sanitizeSensitiveData } from '../safety/secret-scan.js';
import { neutralizeUntrustedMarkdown } from '../safety/text-safety.js';
import { failedSteps, type StepResult, type VerificationResult } from '../verification/result.js';
import type { DeveloperRole } from './prompts.js';
import { heading } from './turns.js';

export const MOST_REJECTIONS = 3;
export const SHOWN_LINES = 40;

type Env = Record<string, string | undefined>;

/** Everything in a test run was written by the project's own code, so nothing of it is trusted. */
export const cleanText = (text: string, env: Env) => sanitizeSensitiveData(neutralizeUntrustedMarkdown(text), env);

/** The result as the web app has always received it. Steps of GitHub Actions have no exit code. */
export function metricsOf({ status, executor, reason, steps, durationSeconds, detailsUrl }: VerificationResult) {
  return {
    status,
    executor,
    reason,
    duration_s: durationSeconds,
    details_url: detailsUrl,
    steps: steps.map((step) => ({
      name: step.name,
      command: step.name,
      cwd: '.',
      exit_code: null,
      conclusion: step.conclusion as string,
      duration_s: step.durationSeconds,
      output_tail: step.outputTail,
    })),
  };
}

interface Report {
  developer: DeveloperRole;
  prUrl: string;
  /** With the present one. */
  rejections: number;
}

/** The comment of QA, for the ticket and for the pull request: what was tested and what came out. */
export function qaComment(result: VerificationResult, { developer, prUrl, rejections }: Report, env: Env): string {
  const clean = (text: string) => cleanText(text, env);
  const line = ({ name, conclusion }: StepResult) => `\`${clean(name)}\` (cwd: \`.\`, ${conclusion})`;
  const details = result.detailsUrl ? `- **Details:** ${clean(result.detailsUrl)}\n` : '';
  const about = (title: string, gate: string) =>
    `${heading('qa')}**Quality gate ${title}:**\n\n- **Validation Gate:** ${gate}\n- **Executor:** ${result.executor}\n`;
  const reason = `- **Reason:** ${clean(result.reason)}\n`;
  const end = `- **PR:** ${prUrl || 'none'}`;

  if (result.status === 'passed') {
    const steps = result.steps.map((step) => `- ${line(step)}\n`).join('') || '- No steps executed.\n';
    return (
      `${about('sign-off for @devops & @tech_lead', 'PASSED')}- **Total Duration:** ${result.durationSeconds.toFixed(1)}s\n` +
      `- **Verification Steps:**\n${steps}${details}- **Next:** Handing off to DevOps for the merge and release step.\n${end}`
    );
  }
  if (result.status === 'failed') {
    const tag = developer === 'backend' ? '@backend_core' : '@frontend_app';
    const failures = failedSteps(result).map((step) => {
      const tail = step.outputTail.split(/\r?\n/).slice(-SHOWN_LINES).join('\n').trimEnd();
      return `- **Failed Step:** ${line(step)}\n\n\`\`\`\n${clean(tail)}\n\`\`\`\n`;
    });
    const isLast = rejections >= MOST_REJECTIONS;
    const action = `- **Action Required:** ${tag} please inspect the failed step output above, fix the issues in your branch, and re-commit for validation.\n`;
    return (
      `${about(`rejection for ${tag} & @tech_lead`, 'FAILED')}${reason}` +
      `- **Failures:**\n${failures.join('') || '- No specific failed steps recorded.\n'}${details}${action}${end}` +
      (isLast ? `\n${stoppedText(rejections)}` : '')
    );
  }
  return (
    `${about('unverified for @tech_lead', 'UNVERIFIED')}${reason}` +
    `- **Status:** No automated verification was performed. The ticket is waiting for a human reviewer in QA.\n${details}` +
    '- **Enabling Verification:** Automated verification needs a build or a test in the project, and GitHub Actions turned on in its repository.\n' +
    end
  );
}

export const stoppedText = (rejections: number) =>
  `QA has rejected this ticket ${rejections} times. The swarm has stopped; a human needs to look at it.`;

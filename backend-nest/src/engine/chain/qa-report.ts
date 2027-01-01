import { cleanText, SHOWN_LINES } from '../graph/qa-report.js';
import { agentSpec } from '../registry/registry.js';
import { failedSteps, type StepResult, type VerificationResult } from '../verification/result.js';
import { titled } from './chain-step.js';
import type { CheckedContract } from './contract.js';

type Env = Record<string, string | undefined>;

/** The comment of QA: what was tested, what came out, and what the contract says now. */
export function chainQaComment(result: VerificationResult, contract: CheckedContract, branch: string, env: Env): string {
  const clean = (text: string) => cleanText(text, env);
  const { passed, automated, manual } = contract;
  const line = ({ name, conclusion }: StepResult) => `\`${clean(name)}\` (cwd: \`.\`, ${conclusion})`;
  const details = result.detailsUrl ? `\n- **Details:** ${clean(result.detailsUrl)}` : '';
  const counts = `${passed}/${automated} automated assertions passed; ${manual} need manual review`;
  const about = (title: string, gate: string) =>
    `${titled('qa')}**Sprint Quality Gate ${title}:**\n\n- **Validation Gate:** ${gate}\n- **Executor:** ${result.executor}\n- **Reason:** ${clean(result.reason)}\n`;

  if (result.status === 'passed') {
    const steps = result.steps.map((step) => `- ${line(step)}`).join('\n') || '- No steps executed.';
    const clauses = contract.clauses.map(({ id, assertion, status }) => `  - **[${id}]** ${assertion} *(Status: ${status})*`).join('\n');
    return (
      `${titled('qa')}**Sprint Quality Gate Sign-Off for @tech_lead & @devops:**\n\n` +
      `Hey ${agentSpec('tech_lead').name}! I ran automated verification on branch \`${branch}\`:\n\n` +
      `- **Validation Gate:** PASSED\n- **Executor:** ${result.executor}\n- **Total Duration:** ${result.durationSeconds.toFixed(1)}s\n` +
      `- **Verification Steps:**\n${steps}${details}\n\n**Validation Contract (Definition of Done):**\n${clauses}\n\n` +
      `**Quality Report:**\n- **Automated Compliance Score:** \`${contract.score.toFixed(1)}%\` (${counts})\n\n` +
      'Automated verification passed. Handing off to @tech_lead for the merge.'
    );
  }
  if (result.status === 'failed') {
    const failures = failedSteps(result).map((step) => {
      const tail = step.outputTail.split(/\r?\n/).slice(-SHOWN_LINES).join('\n').trimEnd();
      return `- **Failed Step:** ${line(step)}\n\n\`\`\`\n${clean(tail)}\n\`\`\``;
    });
    return (
      `${about('REJECTION for @backend_core & @tech_lead', 'FAILED')}- **Failures:**\n${failures.join('\n') || `- ${clean(result.reason)}`}${details}\n` +
      `- **Validation Contract:** ${counts}\n- **Action Required:** @backend_core please inspect the failed step output above, ` +
      `fix the issues in branch \`${branch}\`, and re-commit for validation.`
    );
  }
  return (
    `${about('UNVERIFIED for @tech_lead', 'UNVERIFIED')}` +
    `- **Status:** No automated verification was performed. The ticket is waiting for a human reviewer in QA.${details}\n` +
    `- **Validation Contract:** ${counts}\n` +
    '- **Enabling Verification:** Automated verification needs a build or a test in the project, and GitHub Actions turned on in its repository.'
  );
}

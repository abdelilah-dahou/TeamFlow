import { parseLooseFileBlocks } from '../code/parse-answer.js';
import { filesToWrite, ticketBranch, ticketCommitMessage, type RefusedFile } from '../code/read-answer.js';
import { runStaticChecks } from '../code/static-checks.js';
import type { EngineDeps } from '../deps.js';
import { neutralizeUntrustedMarkdown } from '../safety/text-safety.js';
import { VERIFICATION_WORKFLOW } from '../verification/workflow-file.js';
import { commitFiles, type CommitResult } from './commit-files.js';
import { GitHubError } from './errors.js';
import { openPullRequest, type PullRequest } from './pull-requests.js';
import { openProjectRepository, type Repository } from './repository.js';

export interface TicketAnswer {
  ticket: { id: number; title: string; projectId: number; project: { name: string } };
  /** Whose name is on the commit. `role` is written in it, as in "feat(backend): ...". */
  agent: { name: string; email: string; role: string };
  /** What the model wrote, with its FILE: and CODE: blocks. */
  answer: string;
  /** The same for every try of the same step, so that it commits once. */
  stepId: string;
  /** On the last try a passing problem of GitHub goes into the report too, instead of being thrown. */
  isLastTry: boolean;
}

export interface TicketChange {
  /** For the end of the agent's comment; empty when the answer has no files. Says only what happened. */
  report: string;
  commit: CommitResult | null;
  pullRequest: PullRequest | null;
}

const NOTHING: TicketChange = { report: '', commit: null, pullRequest: null };
const code = (text: string) => `\`${neutralizeUntrustedMarkdown(text)}\``;

/** The reason, for problems that trying again will not solve. Everything else is thrown. */
function reasonFor(error: unknown, isLastTry: boolean): string {
  if (error instanceof GitHubError && (isLastTry || !error.retryAt)) return neutralizeUntrustedMarkdown(error.message);
  throw error;
}

const skipped = (refused: readonly RefusedFile[]) =>
  refused.map(({ path, reason }) => `- Skipped unsafe path: ${code(path)} (${reason})`);

function pullRequestText({ ticket, agent }: TicketAnswer, written: readonly string[], checks: ReturnType<typeof runStaticChecks>) {
  return [
    `## Autonomous Engineering PR by ${agent.name} (${agent.role})`,
    `**Project:** ${ticket.project.name}\n**Ticket:** #${ticket.id} - ${ticket.title}`,
    `### Modified Files\n${written.map((path) => `- ${code(path)}`).join('\n')}`,
    `### Build & Verification\n- Build Status: ${checks.success ? 'PASSED' : 'FAILED'}\n- Output: ${checks.output}`,
  ].join('\n\n');
}

/**
 * Puts the files of an agent's answer on the ticket's branch, with a pull request, and reports it.
 * For answers to comments and for custom agents. It never touches the main branch and runs nothing.
 * Running it again with the same stepId gives the same commit and pull request.
 */
export async function commitTicketAnswer(deps: EngineDeps, request: TicketAnswer): Promise<TicketChange> {
  const { ticket, agent, answer, stepId, isLastTry } = request;
  const { files, refused } = filesToWrite(parseLooseFileBlocks(answer));
  if (!files.length && !refused.length) return NOTHING;

  const report = [`\n\n### Project Modifications: ${code(ticket.project.name)}`];
  const finish = (lines: string[], more: Partial<TicketChange> = {}): TicketChange => ({
    ...NOTHING, ...more, report: [...report, ...lines].join('\n'),
  });
  if (!files.length) return finish([...skipped(refused), '- Nothing was saved.']);

  const checks = runStaticChecks(files);
  const title = `feat(${agent.role}): ${ticket.title}`;
  let repository: Repository;
  let commit: CommitResult;
  try {
    repository = await openProjectRepository(deps, ticket.projectId);
    commit = await commitFiles(repository, {
      branch: ticketBranch(ticket),
      files,
      message: ticketCommitMessage(ticket, agent.role, checks.success),
      author: agent,
      stepId,
      verificationWorkflow: VERIFICATION_WORKFLOW,
    });
  } catch (error) {
    return finish([...skipped(refused), `- Nothing was saved: ${reasonFor(error, isLastTry)}`]);
  }

  const written = commit.written.map((path) => `- File Modified: ${code(path)}`);
  report.push(...skipped([...refused, ...commit.refused]), ...(commit.committed ? written : []));
  report.push('\n### Build & Static Analysis Verification', `- ${checks.success ? 'Build Result' : 'Build Warning'}: ${checks.output}`);
  report.push('\n### Autonomous Git Lifecycle');
  if (!commit.committed) return finish(['- Commit: no new changes to commit'], { commit });

  report.push(`- Branch: ${code(commit.branch)}`, `- Commit SHA: \`${commit.sha.slice(0, 7)}\` (Author: ${agent.name} \`<${agent.email}>\`)`);
  try {
    const body = pullRequestText(request, commit.written, checks);
    const pullRequest = await openPullRequest(repository, { title: `${title} (#${ticket.id})`, body, branch: commit.branch });
    const label = neutralizeUntrustedMarkdown(`#${ticket.id} - ${title}`).replace(/[[\]]/g, String.raw`\$&`);
    return finish([`- Pull Request: [${label}](${pullRequest.url})`], { commit, pullRequest });
  } catch (error) {
    return finish([`- Pull Request: none opened. ${reasonFor(error, isLastTry)}`], { commit });
  }
}

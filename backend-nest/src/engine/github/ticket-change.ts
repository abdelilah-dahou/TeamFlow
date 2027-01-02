import { parseLooseFileBlocks } from '../code/parse-answer.js';
import { filesToWrite, ticketBranch, ticketCommitMessage, type RefusedFile } from '../code/read-answer.js';
import { runStaticChecks } from '../code/static-checks.js';
import { recordCommit, recordPullRequest } from '../contributions/github-work.js';
import type { EngineDeps } from '../deps.js';
import { neutralizeUntrustedMarkdown } from '../safety/text-safety.js';
import { VERIFICATION_WORKFLOW } from '../verification/workflow-file.js';
import { commitFiles, type CommitResult } from './commit-files.js';
import { reasonFor } from './errors.js';
import { openPullRequest, type PullRequest } from './pull-requests.js';
import { openProjectRepository, type Repository } from './repository.js';

export interface TicketAnswer {
  ticket: { id: number; title: string; projectId: number; project: { name: string } };
  /** Whose name is on the commit. `role` is written in it, as in "feat(backend): ...". */
  agent: { id: number; name: string; email: string; role: string };
  organizationId: number;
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
  /** The agent's own files on the branch, without TeamFlow's test run. */
  files: string[];
  /** Why none of the files of the answer was saved; empty when they were, or when there were none. */
  problem: string;
}

const NOTHING: TicketChange = { report: '', commit: null, pullRequest: null, files: [], problem: '' };
const code = (text: string) => `\`${neutralizeUntrustedMarkdown(text)}\``;

const skipped = (refused: readonly RefusedFile[]) =>
  refused.map(({ path, reason }) => `- Skipped unsafe path: ${code(path)} (${reason})`);

const notAllowed = (refused: readonly RefusedFile[]) =>
  `None of the files may be written, so nothing was saved: ${refused.map(({ path, reason }) => `${code(path)} (${reason})`).join(', ')}.`;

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
  const { ticket, agent, organizationId, answer, stepId, isLastTry } = request;
  const { files, refused } = filesToWrite(parseLooseFileBlocks(answer));
  if (!files.length && !refused.length) return NOTHING;

  const report = [`\n\n### Project Modifications: ${code(ticket.project.name)}`];
  const finish = (lines: string[], more: Partial<TicketChange> = {}): TicketChange => ({
    ...NOTHING, ...more, report: [...report, ...lines].join('\n'),
  });
  if (!files.length) return finish([...skipped(refused), '- Nothing was saved.'], { problem: notAllowed(refused) });

  const checks = runStaticChecks(files);
  const title = `feat(${agent.role}): ${ticket.title}`;
  const message = ticketCommitMessage(ticket, agent.role, checks.success);
  const author = { agentId: agent.id, organizationId, projectId: ticket.projectId, taskId: ticket.id };
  let repository: Repository;
  let commit: CommitResult;
  try {
    repository = await openProjectRepository(deps, ticket.projectId);
    commit = await commitFiles(repository, {
      branch: ticketBranch(ticket),
      files,
      message,
      author: agent,
      stepId,
      verificationWorkflow: VERIFICATION_WORKFLOW,
    });
  } catch (error) {
    const problem = reasonFor(error, isLastTry);
    return finish([...skipped(refused), `- Nothing was saved: ${problem}`], { problem: `Nothing was saved: ${problem}` });
  }
  await recordCommit(deps, author, repository, commit, message);
  const all = [...refused, ...commit.refused];
  const saved = files.map(({ path }) => path).filter((path) => !commit.refused.some((one) => one.path === path));
  const done = { commit, files: saved, problem: saved.length ? '' : notAllowed(all) };

  const written = commit.written.map((path) => `- File Modified: ${code(path)}`);
  report.push(...skipped(all), ...(commit.committed ? written : []));
  report.push('\n### Build & Static Analysis Verification', `- ${checks.success ? 'Build Result' : 'Build Warning'}: ${checks.output}`);
  report.push('\n### Autonomous Git Lifecycle');
  if (!commit.committed) return finish(['- Commit: no new changes to commit'], done);

  report.push(`- Branch: ${code(commit.branch)}`, `- Commit SHA: \`${commit.sha.slice(0, 7)}\` (Author: ${agent.name} \`<${agent.email}>\`)`);
  try {
    const body = pullRequestText(request, commit.written, checks);
    const pullRequest = await openPullRequest(repository, { title: `${title} (#${ticket.id})`, body, branch: commit.branch });
    await recordPullRequest(deps, author, repository, commit, pullRequest);
    const label = neutralizeUntrustedMarkdown(`#${ticket.id} - ${title}`).replace(/[[\]]/g, String.raw`\$&`);
    return finish([`- Pull Request: [${label}](${pullRequest.url})`], { ...done, pullRequest });
  } catch (error) {
    return finish([`- Pull Request: none opened. ${reasonFor(error, isLastTry)}`], done);
  }
}

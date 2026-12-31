import { parseFileBlocks } from '../code/parse-answer.js';
import { filesToWrite, type ProjectFile, type RefusedFile } from '../code/read-answer.js';
import { runStaticChecks } from '../code/static-checks.js';
import type { EngineDeps } from '../deps.js';
import { commitFiles, type CommitResult } from '../github/commit-files.js';
import { reasonFor } from '../github/errors.js';
import { openPullRequest, type PullRequest } from '../github/pull-requests.js';
import { branchHead } from '../github/read.js';
import { openProjectRepository, type Repository } from '../github/repository.js';
import { ModelError } from '../model/errors.js';
import { attemptModel, firstAttempt, textOrError, type ModelProgress } from '../model/generate-text.js';
import type { ModelResult } from '../model/types.js';
import { agentUser } from '../registry/agent-users.js';
import { agentSpec } from '../registry/registry.js';
import { neutralizeUntrustedMarkdown } from '../safety/text-safety.js';
import { VERIFICATION_WORKFLOW } from '../verification/workflow-file.js';
import { saveState, type GraphRun, type Turn } from './graph-state.js';
import { developerBranch, developerCommitMessage, developerPrompt } from './prompts.js';
import { announce, finishTurn, heading, loadTurn, presentTurn, type Outcome } from './turns.js';

const code = (text: string) => `\`${neutralizeUntrustedMarkdown(text)}\``;

/** Says that the work begins. */
export async function startWork(deps: EngineDeps, traceId: number, turn: Turn): Promise<void> {
  const run = await loadTurn(deps, traceId, turn);
  if (!run) return;
  const { id, title } = run.task;
  if (run.state.developer === 'frontend') {
    await announce(deps, run, 'frontend', {
      type: 'thought',
      message: `Reading ticket #${id}: '${title}'.`,
      currentWork: 'Reading the ticket',
      remainingWork: ['generate files', 'static checks', 'commit and push', 'Tech Lead review'],
    });
    await announce(deps, run, 'frontend', {
      type: 'progress',
      message: `Generating the frontend implementation for ticket #${id}.`,
      currentWork: 'Generating frontend files',
    });
  } else {
    await announce(deps, run, 'backend', {
      type: 'progress',
      message: `${agentSpec('backend').name} started the backend step: preparing the repository workspace.`,
      currentWork: 'Implementing backend endpoints and database models',
      remainingWork: ['AST build check', 'commit and push', 'Tech Lead review', 'QA gate'],
    });
  }
}

/**
 * Makes at most one request to the model. Null when the answer is in the run's row; otherwise
 * when and with what to try again.
 */
export async function askDeveloper(
  deps: EngineDeps,
  traceId: number,
  turn: Turn,
  progress: ModelProgress | null,
): Promise<{ next: ModelProgress; waitMs: number } | null> {
  const run = await loadTurn(deps, traceId, turn);
  if (!run || run.state.answer) return null;
  const prompt = developerPrompt(run.state.developer!, run.task, run.state.retrieved_context ?? []);
  const step = await attemptModel(deps, prompt, progress ?? firstAttempt(deps));
  if ('next' in step) return step;
  const { text, error, attempts, totalTokens } = step.result;
  await saveState(deps, run, { answer: { text, error, attempts, tokens: totalTokens ?? 0 } });
  return null;
}

/** Nothing was built: the ticket keeps its status, and the run says why it stopped. */
function blocked(run: GraphRun, reason: string, currentWork = 'Failed to generate code'): Outcome {
  const developer = run.state.developer!;
  return {
    step: { action: 'implementation_blocked', message: `${agentSpec(developer).name} added no code. ${reason}`, pr_url: '' },
    comment: heading(developer) + reason,
    event: { type: 'blocked', recipientKey: 'system', message: 'No code was generated.', currentWork, remainingWork: ['resolve the reported blocker'] },
    tokens: run.state.answer?.tokens,
    next: { status: 'failed', error: reason },
  };
}

function whyNoAnswer({ state }: GraphRun): string | null {
  try {
    textOrError({ text: null, attempts: 0, error: null, ...state.answer } as ModelResult);
    return null;
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
    if (!state.answer?.attempts) return 'No language model is configured, so no code was generated.';
    return `The language model gave no answer, so no code was generated: ${neutralizeUntrustedMarkdown(error.message)}`;
  }
}

const notWritten = (refused: readonly RefusedFile[]) => refused.map(({ path, reason }) => `${code(path)} (${reason})`).join(', ');

interface Work {
  commit: CommitResult;
  /** The agent's own files, without TeamFlow's test run. */
  paths: string[];
  refused: RefusedFile[];
  checks: { passed: boolean; summary: string; files: number };
  pullRequest: PullRequest | null;
  noPullRequest: string;
}

function pullRequestText(run: GraphRun, { commit, checks }: Omit<Work, 'pullRequest' | 'noPullRequest'>): string {
  return (
    `## Scrum Sprint Increment by ${agentSpec(run.state.developer!).name}\n\n` +
    `**Ticket:** #${run.task.id} - ${run.task.title}\n**Branch:** \`${commit.branch}\`\n\n` +
    `### Files\n${commit.written.map((path) => `- ${code(path)}\n`).join('')}` +
    `- Static checks: ${checks.passed ? 'PASSED' : 'FAILED'} (${checks.files} files checked).\n`
  );
}

function checkFiles(files: readonly ProjectFile[]): Work['checks'] {
  const { success, output, filesChecked } = runStaticChecks(files);
  const summary = success ? `static checks passed (${filesChecked} files checked)` : `static checks reported problems: ${output}`;
  return { passed: success, summary, files: filesChecked };
}

interface Try {
  /** The same for every try of the step, so that it commits once. */
  stepId: string;
  /** On the last try a passing problem of GitHub ends the turn too, instead of being thrown. */
  isLastTry: boolean;
}

/** Puts the files on the developer's branch. A text is the reason why there is nothing to go on with. */
async function save(deps: EngineDeps, run: GraphRun, { stepId, isLastTry }: Try): Promise<Work | string> {
  const { task, state, organizationId } = run;
  const role = state.developer!;
  const { files, refused } = filesToWrite(parseFileBlocks(state.answer!.text!));
  if (!files.length) {
    return refused.length
      ? `None of the files may be written, so nothing was saved: ${notWritten(refused)}.`
      : 'The answer of the language model has no files in the asked form, so nothing was saved.';
  }
  const checks = checkFiles(files);
  let repository: Repository;
  let commit: CommitResult;
  try {
    repository = await openProjectRepository(deps, task.projectId);
    commit = await commitFiles(repository, {
      branch: developerBranch(role, task),
      files,
      message: developerCommitMessage(role, task),
      author: { name: agentSpec(role).name, email: (await agentUser(deps, role, organizationId)).email },
      stepId,
      verificationWorkflow: VERIFICATION_WORKFLOW,
    });
    if (!commit.committed && !(await branchHead(repository, commit.branch))) {
      return 'The project already has exactly these files, so there is nothing to test or to release.';
    }
  } catch (error) {
    return `Nothing was saved: ${reasonFor(error, isLastTry)}`;
  }
  const all = [...refused, ...commit.refused];
  const paths = files.map(({ path }) => path).filter((path) => !commit.refused.some((one) => one.path === path));
  if (!paths.length) return `None of the files may be written, so nothing was saved: ${notWritten(all)}.`;

  const work = { commit, paths, refused: all, checks };
  try {
    const title = `feat(${role}): ${task.title} [ticket #${task.id}]`;
    const pullRequest = await openPullRequest(repository, { title, body: pullRequestText(run, work), branch: commit.branch });
    return { ...work, pullRequest, noPullRequest: '' };
  } catch (error) {
    return { ...work, pullRequest: null, noPullRequest: reasonFor(error, isLastTry) };
  }
}

function saved(run: GraphRun, { commit, paths, refused, checks, pullRequest, noPullRequest }: Work): Outcome {
  const developer = run.state.developer!;
  const { name } = agentSpec(developer);
  const { branch, committed, sha } = commit;
  const git = committed
    ? `Committed \`${sha.slice(0, 7)}\` and pushed \`${branch}\`.`
    : `Nothing changed since commit \`${sha.slice(0, 7)}\` on \`${branch}\`.`;
  const blockers = [...(checks.passed ? [] : ['static checks reported problems']), ...(pullRequest ? [] : ['no pull request'])];
  const url = pullRequest?.url ?? '';
  const isBackend = developer === 'backend';
  return {
    step: {
      action: pullRequest ? 'pull_request_created' : 'branch_committed',
      message: `${name} generated ${paths.length} file(s); ${checks.summary}. ${git}`,
      pr_url: url,
    },
    comment:
      `${heading(developer)}**Standup and handoff to Tech Lead:**\n\n` +
      `- **Work:** Generated ${paths.length} file(s): ${paths.map(code).join(', ')}.\n` +
      (refused.length ? `- **Not written:** ${notWritten(refused)}.\n` : '') +
      `- **Checks:** ${checks.summary}.\n- **Git:** ${git}\n- **Blockers:** ${blockers.join(', ') || 'None'}.\n` +
      `- **PR:** ${url || `No pull request was opened. ${noPullRequest}`}`,
    activities: pullRequest ? [['opened_pr', { pr_url: url, branch }]] : [],
    event: {
      type: 'handoff',
      recipientKey: 'tech_lead',
      message: `${isBackend ? 'Backend' : 'Frontend'} step finished: ${checks.summary}. ${git} Handed off to the Tech Lead.`,
      currentWork: `Waiting for Tech Lead review${isBackend ? ' and frontend integration' : ''}`,
      remainingWork: ['Tech Lead review', ...(isBackend ? ['frontend integration'] : []), 'QA decision', 'release handoff'],
      metadata: { pr_url: url, branch, build_passed: checks.passed, committed, pushed: committed },
    },
    state: { branch, head_sha: sha, pr_url: url, pr_number: pullRequest?.number, files_modified: paths },
    tokens: run.state.answer!.tokens,
    next: 'lead',
  };
}

/** Commits every file of the answer, opens the pull request and hands over to the tech lead. */
export async function handInWork(deps: EngineDeps, traceId: number, turn: Turn, step: Try): Promise<Turn | null> {
  const run = await loadTurn(deps, traceId, turn);
  if (run) {
    const noAnswer = whyNoAnswer(run);
    const work = noAnswer ?? (await save(deps, run, step));
    const outcome = typeof work === 'string' ? blocked(run, work, noAnswer ? undefined : 'Failed to save the code') : saved(run, work);
    await finishTurn(deps, run, run.state.developer!, async (tx) => {
      // The ticket shows the pull request as soon as there is one.
      if (outcome.state?.pr_url) await tx.task.update({ where: { id: run.taskId }, data: { prUrl: outcome.state.pr_url } });
      return outcome;
    });
  }
  return presentTurn(deps, traceId);
}

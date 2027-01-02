import type { EngineDeps } from '../deps.js';
import { reasonFor } from '../github/errors.js';
import { branchHead } from '../github/read.js';
import { openProjectRepository } from '../github/repository.js';
import { chainStep } from '../chain/chain-step.js';
import { confirmationCard, requestRelease } from '../release/request.js';
import type { GraphRun, Turn } from './graph-state.js';
import { announce, finishTurn, heading, loadTurn, presentTurn, type Outcome } from './turns.js';

const DEVOPS = 'devops';

/** The repository when the tested commit can be released, or the reason why not. */
async function findRelease(deps: EngineDeps, run: GraphRun, isLastTry: boolean): Promise<{ repo: string } | string> {
  const { branch, head_sha: tested, pr_url: prUrl } = run.state;
  if (!prUrl) return `there is no pull request for the branch '${branch}'.`;
  try {
    const repository = await openProjectRepository(deps, run.task.projectId);
    const now = await branchHead(repository, branch!);
    if (now === tested) return { repo: repository.fullName };
    const found = now ? `found ${now.slice(0, 7)}` : 'the branch is gone';
    return `the branch '${branch}' moved after QA tested it (expected ${tested!.slice(0, 7)}, ${found}). Run the agents again.`;
  } catch (error) {
    return reasonFor(error, isLastTry);
  }
}

function notPrepared({ state }: GraphRun, reason: string): Outcome {
  const message = `The release could not be prepared: ${reason}`;
  const content = heading(DEVOPS) + message;
  const to = { name: 'CEO', role: 'ceo' };
  return {
    step:
      state.mode === 'chain'
        ? chainStep({ step: 5, from: DEVOPS, to, action: 'Release Preparation Failed', content })
        : { action: 'release_gate_failed', message },
    comment: content,
    event: { type: 'blocked', message, currentWork: 'Release blocked', remainingWork: ['resolve release blocker'] },
    next: { status: 'completed' },
  };
}

/** Every release needs a person: the run ends here, with a question about exactly the tested commit. */
export async function askForRelease(deps: EngineDeps, traceId: number, turn: Turn, isLastTry: boolean): Promise<Turn | null> {
  const run = await loadTurn(deps, traceId, turn);
  if (run) {
    const { mode } = run.state;
    if (mode === 'graph') {
      await announce(deps, run, DEVOPS, {
        type: 'progress',
        message: 'I received the release handoff and am evaluating the release gate.',
        currentWork: 'Evaluating release gate',
        remainingWork: ['release verification'],
      });
    }
    const release = await findRelease(deps, run, isLastTry);
    await finishTurn(deps, run, DEVOPS, async (tx) => {
      if (typeof release === 'string') return notPrepared(run, release);
      const { taskId, organizationId, id, state } = run;
      const [branch, headSha] = [state.branch!, state.head_sha!];
      const approval = await requestRelease(tx, {
        organizationId, taskId, traceId: id, branch, headSha, repo: release.repo, prUrl: state.pr_url!, engine: mode,
      });
      const sha = headSha.slice(0, 7);
      const content =
        `${heading(DEVOPS)}QA passed. The release is waiting for approval by a workspace owner or admin: ` +
        `merge \`${branch}\` at \`${sha}\` into \`main\`, then request a staging deployment.`;
      const more = { approval_id: approval.id };
      const to = { name: 'Workspace Admin', role: 'admin' };
      return {
        step:
          mode === 'chain'
            ? chainStep({ step: 5, from: DEVOPS, to, action: 'DevOps Release Gate', content, more })
            : { action: 'release_gate', message: `QA passed. The release is waiting for approval for ${branch} at ${sha}.`, ...more },
        comment: content,
        activities: [['release_gate_awaiting_approval', { branch, sha: headSha, approval_id: approval.id }]],
        event: {
          type: 'blocked',
          message: 'The release is waiting for approval by a workspace owner or admin.',
          currentWork: 'Waiting for release approval',
          remainingWork: ['human approval', 'release to main', 'staging deployment'],
          metadata: confirmationCard(approval),
        },
        state: { approval_id: approval.id },
        next: { status: 'awaiting_approval' },
      };
    });
  }
  return presentTurn(deps, traceId);
}

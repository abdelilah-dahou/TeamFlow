import { runDeployment } from '../../deployments/run-deployment.js';
import { DeploymentNotConfiguredError } from '../../deployments/provider.js';
import { Prisma } from '../../generated/prisma/client.js';
import { recordInTransaction, recordTicketDoneInTransaction } from '../contributions/record.js';
import type { EngineDeps } from '../deps.js';
import { recordAgentEvent } from '../events/agent-events.js';
import { GitHubError, reasonFor } from '../github/errors.js';
import { findMerge, mergePullRequest, type MergeResult } from '../github/pull-requests.js';
import { parsePullRequestUrl } from '../github/repository-name.js';
import { openProjectRepository } from '../github/repository.js';
import { agentUser } from '../registry/agent-users.js';
import { NOT_BEGUN } from './ask-again.js';
import { sessionOf } from './request.js';
import { finalResult, releaseComment, UNCONFIRMED, type DeploymentPart, type ReleaseProgress } from './result.js';
import { personWhoMayDecide } from './right-to-decide.js';

/** The provider answers within 15 seconds, or has failed. */
const PROVIDER_ANSWERS_MS = 60 * 1000;
const ENVIRONMENT = 'staging';

const FIELDS = { task: { include: { project: true } } } satisfies Prisma.ApprovalRequestInclude;

/** The approval while its release is at work, or null when nothing is left to do. */
async function load(deps: EngineDeps, id: number) {
  const row = await deps.db.approvalRequest.findUnique({ where: { id }, include: FIELDS });
  return row?.status === 'approved' ? { ...row, progress: row.result as unknown as ReleaseProgress | null } : null;
}
type Release = NonNullable<Awaited<ReturnType<typeof load>>>;

/** Goes from one phase to the next, once: a step that runs twice changes nothing the second time. */
async function advance(db: Pick<EngineDeps['db'], 'approvalRequest'>, release: Release, patch: ReleaseProgress): Promise<boolean> {
  const { count } = await db.approvalRequest.updateMany({
    where: { id: release.id, status: 'approved', result: { path: ['phase'], equals: release.progress!.phase } },
    data: { result: { ...release.progress, ...patch } as unknown as Prisma.InputJsonObject },
  });
  return count > 0;
}

/** Takes the approval. From here on it can no longer be put back to waiting. */
export async function beginRelease(deps: EngineDeps, id: number): Promise<boolean> {
  await deps.db.approvalRequest.updateMany({ where: { id, ...NOT_BEGUN }, data: { result: { phase: 'begun' } } });
  return Boolean(await load(deps, id));
}

type Merge = MergeResult & { base: string };
const notMerged = (reason: string): Merge => ({ merged: false, sha: '', reason, base: '' });

async function merge(deps: EngineDeps, release: Release, isLastTry: boolean): Promise<Merge> {
  const parsed = parsePullRequestUrl(release.prUrl);
  if (!parsed) return notMerged('This release has no pull request; nothing was merged.');
  const [pullRepository, number] = parsed;
  try {
    const repository = await openProjectRepository(deps, release.task.projectId);
    // A pull request's number means something only in its own repository.
    if ([pullRepository, release.repo].some((name) => name.toLowerCase() !== repository.fullName.toLowerCase())) {
      return notMerged(`Refusing to merge: pull request #${number} belongs to ${pullRepository}, but this project's repository is ${repository.fullName}.`);
    }
    const approved = { number, sha: release.headSha };
    const person = release.decidedById && (await personWhoMayDecide(deps.db, release.decidedById, release.organizationId));
    // Even then: an earlier try may have merged it before its answer was lost.
    const merged = person ? await mergePullRequest(repository, approved) : await findMerge(repository, approved);
    if (!merged) return notMerged('The person who approved this release may no longer decide releases; nothing was merged.');
    return { ...merged, base: repository.defaultBranch };
  } catch (error) {
    const reason = reasonFor(error, isLastTry);
    const mayBeMerged = error instanceof GitHubError && error.retryAt;
    return notMerged(mayBeMerged ? `${reason} Check the pull request: it may be merged.` : reason);
  }
}

async function closeTicket(deps: EngineDeps, { taskId, task, organizationId }: Release, actorId: number) {
  const { db: tx } = deps;
  const { status } = await tx.task.findUniqueOrThrow({ where: { id: taskId } });
  if (status === 'done') return;
  await tx.task.update({ where: { id: taskId }, data: { status: 'done' } });
  await tx.taskActivity.create({
    data: { taskId, actorId, action: 'status_changed', details: { from: status, to: 'done' }, createdAt: deps.now() },
  });
  await recordTicketDoneInTransaction(deps, { ...task, organizationId });
}

/** The clocks of GitHub and of this computer are never quite the same. */
const CLOCKS_DIFFER_MS = 60 * 1000;

/** A pull request that a person had merged on GitHub before the approval is not the agent's work. */
async function recordMerge(deps: EngineDeps, release: Release, agentId: number, mergedAt: Date | undefined) {
  const { id, decidedAt, organizationId, task, prUrl } = release;
  if (mergedAt && decidedAt && mergedAt.getTime() < decidedAt.getTime() - CLOCKS_DIFFER_MS) return;
  await recordInTransaction(deps, {
    agentId, organizationId, projectId: task.projectId, taskId: task.id,
    kind: 'pull_request',
    sourceKey: `merge:${id}`,
    title: `Merged pull request #${parsePullRequestUrl(prUrl)![1]}: ${task.title}`,
    url: prUrl,
  });
}

/** Merges the approved commit, or says why not. The ticket is done in the same moment as that is saved. */
export async function mergeRelease(deps: EngineDeps, id: number, isLastTry: boolean): Promise<boolean> {
  const release = await load(deps, id);
  if (!release) return false;
  if (release.progress!.phase !== 'begun') return Boolean(release.progress!.merged);
  const { merged, sha, reason, base, mergedAt } = await merge(deps, release, isLastTry);
  const place = sha ? `into ${base} at ${sha.slice(0, 7)} through GitHub.` : `into ${base} through GitHub; it did not report the merge commit.`;
  const agent = await agentUser(deps, 'devops', release.organizationId);
  await deps.db.$transaction(async (tx) => {
    const isMine = await advance(tx, release, {
      phase: 'decided',
      merged,
      merge_mode: merged ? 'github_api' : 'none',
      merged_sha: sha,
      base,
      detail: merged ? `Merged PR #${parsePullRequestUrl(release.prUrl)![1]} ${place}` : reason,
      ticket_moved_to_done: merged,
    });
    if (!isMine || !merged) return;
    const inside = { ...deps, db: tx as EngineDeps['db'] };
    await recordMerge(inside, release, agent.id, mergedAt);
    await closeTicket(inside, release, agent.id);
  });
  // What was saved counts: another copy of this step may have been first.
  return Boolean((await load(deps, id))?.progress?.merged);
}

function deploymentPart(id: number, status: string, accepted: boolean): DeploymentPart {
  return {
    deployment: { ok: accepted, configured: true, deployment_id: id, status },
    deployment_status: accepted ? 'in_progress' : 'failed',
    deployment_detail: accepted
      ? `Deployment #${id} was accepted by the provider; it reports the final outcome.`
      : `No deployment is running: the provider did not accept deployment #${id}.`,
  };
}

async function askProvider(deps: EngineDeps, release: Release): Promise<DeploymentPart> {
  const { task, organizationId, progress } = release;
  const actor = await agentUser(deps, 'devops', organizationId);
  try {
    const { deployment, accepted } = await runDeployment(deps, {
      project: task.project, environment: ENVIRONMENT, branch: progress!.base!, commitSha: progress!.merged_sha!, actor, organizationId,
    });
    return deploymentPart(deployment.id, deployment.status, accepted);
  } catch (error) {
    if (!(error instanceof DeploymentNotConfiguredError)) throw error;
    const deployment_detail = 'No deployment provider is configured, so no deployment was started.';
    return { deployment: { ok: false, configured: false }, deployment_status: 'not_configured', deployment_detail };
  }
}

/** What came of an earlier try that was cut off. The provider is never asked twice. */
async function lookForDeployment(deps: EngineDeps, { task, progress }: Release): Promise<DeploymentPart> {
  const commitSha = progress!.merged_sha!;
  if (!commitSha) return UNCONFIRMED;
  const where = { projectId: task.projectId, environment: ENVIRONMENT, commitSha };
  const found = await deps.db.deployment.findFirst({ where, orderBy: { id: 'desc' } });
  // "queued": the provider's answer never reached us.
  if (!found || found.status === 'queued') return UNCONFIRMED;
  return deploymentPart(found.id, found.status, found.status !== 'failed');
}

/** Asks for a deployment of the merge, at most once. Returns how long to wait before looking again, or 0. */
export async function deployRelease(deps: EngineDeps, id: number): Promise<number> {
  const release = await load(deps, id);
  if (!release?.progress?.merged || release.progress.phase === 'deployed') return 0;
  const asking: ReleaseProgress = { phase: 'deploying', asked_at: deps.now().toISOString() };
  let part: DeploymentPart;
  if (release.progress.phase === 'decided') {
    if (!(await advance(deps.db, release, asking))) return PROVIDER_ANSWERS_MS;
    release.progress = { ...release.progress, ...asking };
    part = await askProvider(deps, release);
  } else {
    const waited = deps.now().getTime() - Date.parse(release.progress.asked_at!);
    if (waited < PROVIDER_ANSWERS_MS) return PROVIDER_ANSWERS_MS - waited;
    part = await lookForDeployment(deps, release);
  }
  await advance(deps.db, release, { phase: 'deployed', ...part });
  return 0;
}

/** Closes the approval with its report. Also after an error: then it says what is known. */
export async function finishRelease(deps: EngineDeps, id: number): Promise<void> {
  const release = await load(deps, id);
  if (!release) return;
  const { taskId, traceId, organizationId, prUrl, progress } = release;
  const agent = await agentUser(deps, 'devops', organizationId);
  const sessionId = await sessionOf(deps.db, release);
  const result = finalResult(progress, prUrl);
  const { merged, detail, deployment_detail } = result;
  const saved = result as unknown as Prisma.InputJsonObject;
  await deps.db.$transaction(async (tx) => {
    const { count } = await tx.approvalRequest.updateMany({
      where: { id, status: 'approved' },
      data: { status: merged ? 'executed' : 'failed', result: saved },
    });
    if (!count) return;
    const stepKey = `approval:${id}:released`;
    await tx.comment.create({ data: { taskId, authorId: agent.id, body: releaseComment(result), stepKey } });
    await recordAgentEvent({ ...deps, db: tx as EngineDeps['db'] }, {
      taskId, sessionId, traceId: traceId ?? undefined, senderKey: 'devops', stepKey,
      type: merged ? 'completed' : 'blocked',
      message: `${merged ? 'Release completed.' : 'Release not merged.'} ${detail} ${deployment_detail}`,
      currentWork: merged ? 'Release completed' : 'Release blocked',
      remainingWork: merged ? [] : ['investigate release failure'],
      metadata: { release: saved },
    });
    const run = traceId && (await tx.agentExecutionTrace.findUnique({ where: { id: traceId } }));
    if (!run) return;
    const graphState = { ...(run.graphState as Prisma.JsonObject), release_result: saved, phase: merged ? 'completed' : 'release_failed' };
    await tx.agentExecutionTrace.update({ where: { id: run.id }, data: { status: 'completed', finishedAt: deps.now(), graphState } });
  });
}

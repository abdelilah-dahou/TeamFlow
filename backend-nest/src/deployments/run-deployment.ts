import type { Deployment, Prisma, Project } from '../generated/prisma/client.js';
import { recordInTransaction } from '../engine/contributions/record.js';
import type { EngineDeps } from '../engine/deps.js';
import { callbackUrlFor, callHook, hookUrlFor, type HookAnswer } from './provider.js';
import { applyReport, isFinished, logLine, type DeploymentChange } from './report.js';

export interface DeploymentRequest {
  project: Pick<Project, 'id' | 'name' | 'githubRepo'>;
  environment: string;
  branch: string;
  commitSha: string;
  actor: { id: number; name?: string | null; email?: string | null };
  organizationId: number | null;
  action?: 'deploy' | 'rollback';
}

/** A deployment that an agent asked for has worked. One that a person asked for is not an agent's. */
async function recordDeployment(deps: EngineDeps, { id, triggeredById, organizationId, projectId, environment, branch, finishedAt }: Deployment) {
  if (!triggeredById || !organizationId) return;
  await recordInTransaction(deps, async () => {
    const agent = await deps.db.user.findFirst({ where: { id: triggeredById, agentKey: { not: '' }, organizationId }, select: { id: true } });
    return agent && {
      agentId: agent.id, organizationId, projectId,
      kind: 'deployment',
      sourceKey: `deploy:${id}`,
      title: `Deployed ${branch} to ${environment}`,
      at: finishedAt ?? undefined,
    };
  });
}

/**
 * Reads the row, decides and writes while nobody else can: a report can arrive twice at the
 * same moment, or before the hook has finished answering us. Null when there is no such row.
 */
async function changeDeployment(
  deps: EngineDeps,
  id: number,
  decide: (before: Deployment) => DeploymentChange | null,
): Promise<Deployment | null> {
  return deps.db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM deployments_deployment WHERE id = ${id} FOR UPDATE`;
    const before = await tx.deployment.findUnique({ where: { id } });
    const data = before && decide(before);
    if (!data) return before;
    const after = await tx.deployment.update({ where: { id }, data });
    if (data.status === 'success') await recordDeployment({ ...deps, db: tx as EngineDeps['db'] }, after);
    return after;
  });
}

function afterHook(before: Deployment, answer: HookAnswer, now: Date): DeploymentChange | null {
  // A fast provider has reported the end already.
  if (isFinished(before.status)) return null;
  if (answer.accepted) {
    const line = `Deployment provider accepted the request (HTTP ${answer.status}). Waiting for the provider to report the outcome.`;
    return { status: 'in_progress', logs: before.logs + logLine(now, line) };
  }
  const reason = answer.status ? `HTTP ${answer.status}` : 'no response';
  const logs = before.logs + logLine(now, `Deployment provider rejected the request (${reason}). ${answer.detail}`.trim());
  // It answered us badly or too late, but its own signed report says it is working.
  return before.status === 'queued' ? { status: 'failed', finishedAt: now, logs } : { logs };
}

/**
 * Records a deployment and hands it to the provider. Throws DeploymentNotConfiguredError before
 * anything is written. `accepted` is false when the provider did not take it. Plain function, so
 * agent runs can use it too.
 */
export async function runDeployment(
  deps: EngineDeps,
  request: DeploymentRequest,
): Promise<{ deployment: Deployment; accepted: boolean }> {
  const { project, environment, commitSha, actor, organizationId, action = 'deploy' } = request;
  const url = hookUrlFor(deps.env, environment, organizationId);
  const branch = request.branch || 'main';
  const what = `${action === 'deploy' ? 'Deploy' : 'Rollback'} of ${branch}${commitSha && ` @ ${commitSha}`}`;
  const now = deps.now();
  const data: Prisma.DeploymentUncheckedCreateInput = {
    projectId: project.id,
    environment,
    branch,
    commitSha,
    triggeredById: actor.id,
    organizationId,
    status: 'queued',
    startedAt: now,
    logs: logLine(now, `${what} to ${environment} requested by ${actor.name || actor.email || 'TeamFlow'}.`),
  };
  const created = await deps.db.deployment.create({ data });

  const answer = await callHook(deps, url, {
    action,
    deployment_id: created.id,
    organization_id: organizationId as number,
    project_id: project.id,
    project: project.name,
    github_repo: project.githubRepo,
    environment,
    branch,
    commit_sha: commitSha,
    callback_url: callbackUrlFor(deps.env, created.id),
  });
  const deployment = await changeDeployment(deps, created.id, (before) => afterHook(before, answer, deps.now()));
  // Null: its project was deleted meanwhile.
  return { deployment: deployment ?? created, accepted: answer.accepted || deployment?.status !== 'failed' };
}

/** Applies a report whose signature is right. Null when there is no such deployment. */
export function recordReport(deps: EngineDeps, id: number, report: Record<string, unknown>): Promise<Deployment | null> {
  return changeDeployment(deps, id, (before) => applyReport(before, report, deps.now()));
}

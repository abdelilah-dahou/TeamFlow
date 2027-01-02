import { mayDeploy } from '../../deployments/rights.js';
import { DeploymentNotConfiguredError } from '../../deployments/provider.js';
import { runDeployment } from '../../deployments/run-deployment.js';
import type { EngineDeps } from '../deps.js';
import { mentionsDeployment, ordersStagingDeployment } from './orders.js';
import type { PromptRun } from './run-state.js';

const HOW = 'No deployment was started. To start one, write only: deploy to staging.';

/** The person who asked, with the role they hold in the ticket's workspace now. Never an agent. */
async function asker(deps: EngineDeps, { state, organizationId }: PromptRun) {
  const user = await deps.db.user.findFirst({
    where: { id: state.askedBy, isActive: true, agentKey: '' },
    include: { memberships: { where: { organizationId, status: 'active' }, select: { role: true } } },
  });
  if (!user) return null;
  const role = user.memberships[0]?.role;
  return role || user.isStaff || user.isSuperuser ? { ...user, organizationId, role: role ?? '' } : null;
}

/** True for one caller only. */
async function claim(deps: EngineDeps, run: PromptRun): Promise<boolean> {
  const { count } = await deps.db.agentExecutionTrace.updateMany({
    where: { id: run.id, status: 'running', graphState: { path: ['deployment'], equals: 'none' } },
    data: { graphState: { ...run.state, deployment: 'requested' } },
  });
  run.state.deployment = 'requested';
  return count === 1;
}

/**
 * Starts a staging deployment of the main branch when a person clearly ordered one. `asked` is
 * whether it was handed to the provider or tried; `says` goes under the agent's answer.
 */
export async function deployOnOrder(deps: EngineDeps, run: PromptRun): Promise<{ asked: boolean; says: string | null }> {
  const { prompt } = run.state;
  if (!ordersStagingDeployment(prompt)) return { asked: false, says: mentionsDeployment(prompt) ? HOW : null };
  const person = await asker(deps, run);
  if (!person || !mayDeploy(person)) {
    return { asked: false, says: 'No deployment was started: only a CEO, admin, Tech Lead or DevOps Engineer can start one.' };
  }
  if (!(await claim(deps, run))) {
    return { asked: true, says: 'A staging deployment was requested. Its outcome is on the Deployments page.' };
  }
  const { projectId, project } = run.task;
  try {
    const { accepted } = await runDeployment(deps, {
      project: { id: projectId, name: project.name, githubRepo: project.githubRepo },
      environment: 'staging', branch: 'main', commitSha: '', actor: person, organizationId: run.organizationId,
    });
    return {
      asked: true,
      says: accepted ? 'Deployment requested and accepted.' : 'The deployment provider rejected the request. The reason is on the Deployments page.',
    };
  } catch (error) {
    if (!(error instanceof DeploymentNotConfiguredError)) throw error;
    return { asked: true, says: 'No deployment provider is configured, so no deployment was started.' };
  }
}

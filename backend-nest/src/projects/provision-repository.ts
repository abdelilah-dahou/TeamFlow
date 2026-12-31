import type { EngineDeps } from '../engine/deps.js';
import { recordAgentEvent } from '../engine/events/agent-events.js';
import { commitFiles } from '../engine/github/commit-files.js';
import { GitHubError } from '../engine/github/errors.js';
import { branchHead, readFile, readTree } from '../engine/github/read.js';
import { createRepository, githubAccount, type Repository } from '../engine/github/repository.js';
import { githubSettings } from '../engine/github/settings.js';
import { agentUser } from '../engine/registry/agent-users.js';
import { logError } from '../engine/safety/log-error.js';
import { VERIFICATION_WORKFLOW } from '../engine/verification/workflow-file.js';
import { scaffold } from './scaffold.js';

/** What the workflow is given. Vercel stores it, so it holds no text people wrote about the project. */
export type RepositoryRequest = {
  projectId: number;
  userId: number;
  /** "" for a name made from the project's. */
  name: string;
  /** "" for the account in the workspace's settings. */
  org: string;
  isPrivate: boolean;
};

interface Step {
  /** The same for every try of the step. */
  stepId: string;
  isLastTry: boolean;
}

const PROJECT_FIELDS = {
  organization: { include: { githubIntegration: true } },
  tasks: { select: { id: true }, orderBy: [{ order: 'asc' as const }, { createdAt: 'desc' as const }], take: 1 },
};
const loadProject = (deps: EngineDeps, id: number) => deps.db.project.findUnique({ where: { id }, include: PROJECT_FIELDS });
type Project = NonNullable<Awaited<ReturnType<typeof loadProject>>>;

export function repositoryNameFor(wanted: string, projectName: string): string {
  if (wanted.trim()) return wanted.trim().replace(/[^\w.-]+/g, '-').slice(0, 100);
  return projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'app';
}

/** The first files that are missing. GitHub's own README of a new repository counts as missing. */
async function missingFiles(repository: Repository, project: Project) {
  const head = await branchHead(repository, repository.defaultBranch);
  if (!head) throw new GitHubError('refused', `${repository.fullName} has no commit yet. Add a first file, for example a README, and try again.`);
  const tree = await readTree(repository, head);
  const isGitHubsOwn = async () => {
    const [title, ...rest] = ((await readFile(repository, tree, 'README.md')) ?? '').trim().split('\n');
    return tree.files.size === 1 && title === `# ${repository.at.repo}` && rest.length <= 1;
  };
  const replaceReadme = tree.files.has('README.md') && (await isGitHubsOwn());
  return scaffold(project).filter(({ path }) => !tree.files.has(path) || (path === 'README.md' && replaceReadme));
}

/** Creates the repository, or takes the one with this name, and commits the first files to its main branch. */
async function createWithFiles(deps: EngineDeps, project: Project, request: RepositoryRequest, stepId: string) {
  const account = githubAccount(project.organization?.githubIntegration, deps);
  const name = repositoryNameFor(request.name, project.name);
  const { repository, exists } = await createRepository(deps, account.token, {
    name,
    org: request.org || account.org,
    description: project.description,
    isPrivate: request.isPrivate,
  });
  const { authorName, authorEmail } = githubSettings(deps.env);
  const devops = await agentUser(deps, 'devops', project.organizationId!);
  await commitFiles(repository, {
    branch: repository.defaultBranch,
    files: await missingFiles(repository, project),
    message: `chore(ci): bootstrap ${project.name} codebase with CI/CD by DevOps Agent`,
    author: authorName && authorEmail ? {} : devops,
    stepId,
    verificationWorkflow: VERIFICATION_WORKFLOW,
  });
  const { fullName, webUrl } = repository;
  return { repo_name: name, full_name: fullName, html_url: webUrl, clone_url: `${webUrl}.git`, exists };
}

type Outcome = { created: Awaited<ReturnType<typeof createWithFiles>> } | { error: string };

/** What people read about it: on the project's first ticket, and as a notification. */
function report(project: Project, outcome: Outcome) {
  if ('error' in outcome) {
    const { error } = outcome;
    return {
      type: 'failed' as const,
      event: `DevOps agent failed to provision GitHub repository: ${error}`,
      metadata: { error },
      action: 'repo_provision_failed',
      details: { ok: false, error },
      title: 'GitHub repository provisioning failed',
      message: `Failed to provision repository for ${project.name}: ${error}`,
    };
  }
  const { created } = outcome;
  const { full_name, html_url, clone_url } = created;
  return {
    type: 'completed' as const,
    event: `DevOps agent: created and initialized GitHub repository ${full_name} (${html_url}) with a CI pipeline.`,
    metadata: { full_name, html_url, clone_url },
    action: 'repo_provisioned',
    details: { ok: true, ...created, pushed: true, message: `Repository ${full_name} is linked and the initial scaffold was pushed.` },
    title: 'GitHub repository provisioned',
    message: `Repository ${full_name} was provisioned and linked to ${project.name}.`,
  };
}

/** Links the repository and tells people, all at once: whoever sees the event finds the link. */
async function record(deps: EngineDeps, project: Project, request: RepositoryRequest, outcome: Outcome, stepId: string) {
  const organizationId = project.organizationId!;
  const { type, event, metadata, action, details, title, message } = report(project, outcome);
  const devops = await agentUser(deps, 'devops', organizationId);
  const recipient = await deps.db.user.findFirst({ where: { id: request.userId }, select: { id: true } });
  const recipientId = recipient?.id ?? project.ownerId;
  const [ticket] = project.tasks;
  await deps.db.$transaction(async (tx) => {
    if ('created' in outcome) {
      await tx.project.update({ where: { id: project.id }, data: { githubRepo: outcome.created.full_name } });
    }
    if (recipientId) {
      const link = `/projects/${project.id}`;
      await tx.notification.create({ data: { recipientId, actorId: devops.id, title, message, link, organizationId } });
    }
    if (!ticket) return;
    await tx.taskActivity.create({ data: { taskId: ticket.id, actorId: devops.id, action, details } });
    await recordAgentEvent({ ...deps, db: tx as EngineDeps['db'] }, {
      taskId: ticket.id, sessionId: `devops-repo-${project.id}`, senderKey: 'devops', type, message: event, metadata, stepKey: `repository:${stepId}`,
    });
  });
}

/**
 * Creates and links the GitHub repository of a project. A passing problem is thrown so that the
 * step runs again, except on the last try. Every other one is reported to people.
 */
export async function provisionRepository(deps: EngineDeps, request: RepositoryRequest, { stepId, isLastTry }: Step): Promise<void> {
  const project = await loadProject(deps, request.projectId);
  if (!project?.organizationId) return;
  let outcome: Outcome;
  try {
    outcome = { created: await createWithFiles(deps, project, request, stepId) };
  } catch (error) {
    const known = error instanceof GitHubError;
    if (!isLastTry && (!known || error.retryAt)) throw error;
    if (!known) logError(`Project ${project.id}: its repository could not be created.`, error, deps.env);
    outcome = { error: known ? error.message : 'An internal error stopped it. Try again later.' };
  }
  // It ran before, and only its answer was lost.
  const done = await deps.db.agentEvent.findUnique({ where: { stepKey: `repository:${stepId}` } });
  if (!done) await record(deps, project, request, outcome, stepId);
}

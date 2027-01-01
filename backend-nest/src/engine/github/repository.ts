import type { Octokit } from '@octokit/rest';
import { decryptIntegrationSecret } from '../crypto/integration-secrets.js';
import type { EngineDeps } from '../deps.js';
import { NO_REPOSITORY } from '../repository-rule.js';
import { githubClient, type GitHubDeps } from './client.js';
import { GitHubError } from './errors.js';
import { isProtectedRepository, repositoryName } from './repository-name.js';
import { githubSettings } from './settings.js';

/** A repository agents may work in, with the account to do it. Made only by the functions below. */
export interface Repository {
  client: Octokit;
  /** For calls: { owner, repo }. */
  at: { owner: string; repo: string };
  fullName: string;
  /** Its page, for people. */
  webUrl: string;
  defaultBranch: string;
  deps: GitHubDeps;
  /** Only to keep it out of texts. */
  token: string;
}

interface SavedIntegration {
  organizationId: number;
  isEnabled: boolean;
  githubToken: string;
  githubOrg: string;
}

const NOT_CONNECTED = 'GitHub is not connected. Connect GitHub in the integration settings.';

function savedToken(integration: SavedIntegration | null | undefined, deps: GitHubDeps): string {
  if (!integration?.isEnabled) return '';
  try {
    const { githubToken, organizationId } = integration;
    return decryptIntegrationSecret(githubToken, deps.env, { organizationId, field: 'github_token' }).trim();
  } catch {
    // Not the operator's token instead: the workspace chose its own account.
    throw new GitHubError('token_refused', 'The saved GitHub token can no longer be read. Connect GitHub again.');
  }
}

/** The workspace's own account, or else the operator's where that is allowed. */
export function githubAccount(integration: SavedIntegration | null | undefined, deps: GitHubDeps) {
  const { platformToken, platformOrg } = githubSettings(deps.env);
  const token = savedToken(integration, deps) || platformToken;
  if (!token) throw new GitHubError('no_token', NOT_CONNECTED, { status: 503 });
  return { token, org: (integration?.isEnabled && integration.githubOrg.trim()) || platformOrg };
}

const refuseProtected = (name: string, deps: GitHubDeps) => {
  if (isProtectedRepository(name, deps.env)) {
    throw new GitHubError('protected', `${name} is a protected repository; agents may not work in it.`);
  }
};

async function connect(name: string, token: string, deps: GitHubDeps): Promise<Repository> {
  refuseProtected(name, deps);
  const client = githubClient(deps, token);
  const [owner, repo] = name.split('/');
  const { data } = await client.repos.get({ owner, repo });
  // GitHub forwards the old name of a renamed repository, so the new one is checked as well.
  refuseProtected(data.full_name, deps);
  const at = { owner: data.owner.login, repo: data.name };
  return { client, at, fullName: data.full_name, webUrl: data.html_url, defaultBranch: data.default_branch, deps, token };
}

/** The repository linked to a project. No name is ever guessed. */
export async function openProjectRepository(deps: EngineDeps, projectId: number): Promise<Repository> {
  const project = await deps.db.project.findUnique({
    where: { id: projectId },
    select: { githubRepo: true, organization: { select: { githubIntegration: true } } },
  });
  if (!project?.githubRepo.trim()) throw new GitHubError('no_repository', NO_REPOSITORY);
  const name = repositoryName(project.githubRepo, deps.env);
  if (!name) throw new GitHubError('no_repository', "This project's GitHub repository is not written as owner/name.");
  const { token } = githubAccount(project.organization?.githubIntegration, deps);
  return connect(name, token, deps);
}

export interface NewRepository {
  name: string;
  org?: string;
  description?: string;
  isPrivate?: boolean;
}

/** One line of at most 350 characters: GitHub refuses anything else. */
const shortDescription = (text = '') =>
  Array.from(text.replace(/[\p{Cc}\s]+/gu, ' ').trim()).slice(0, 350).join('') ||
  'Autonomous repository managed by TeamFlow AI Specialists';

/**
 * Creates a repository with a first commit, without which GitHub refuses files. One that exists
 * already under this name is used as it is, so the step may run twice.
 */
export async function createRepository(
  deps: GitHubDeps,
  token: string,
  wanted: NewRepository,
): Promise<{ repository: Repository; exists: boolean }> {
  if (!token) throw new GitHubError('no_token', NOT_CONNECTED, { status: 503 });
  const client = githubClient(deps, token);
  const { login } = (await client.users.getAuthenticated()).data;
  const org = wanted.org?.trim() || login;
  refuseProtected(`${org}/${wanted.name}`, deps);
  const settings = {
    name: wanted.name,
    description: shortDescription(wanted.description),
    private: wanted.isPrivate ?? false,
    auto_init: true,
  };
  const forUser = () => {
    refuseProtected(`${login}/${wanted.name}`, deps);
    return client.repos.createForAuthenticatedUser(settings);
  };
  let owner = org;
  const create = async () => {
    if (org.toLowerCase() === login.toLowerCase()) return forUser();
    try {
      return await client.repos.createInOrg({ org, ...settings });
    } catch (error) {
      if (!(error instanceof GitHubError) || error.problem !== 'not_found') throw error;
      // The organization in the settings is often a person's account name.
      owner = login;
      return forUser();
    }
  };
  try {
    const { data } = await create();
    return { repository: await connect(data.full_name, token, deps), exists: false };
  } catch (error) {
    if (!(error instanceof GitHubError) || error.status !== 422) throw error;
    const existing = await connect(`${owner}/${wanted.name}`, token, deps).catch((problem: GitHubError) => {
      throw problem.problem === 'not_found' ? error : problem;
    });
    return { repository: existing, exists: true };
  }
}

import type { EngineDeps } from '../deps.js';
import type { CommitResult } from '../github/commit-files.js';
import type { PullRequest } from '../github/pull-requests.js';
import type { Repository } from '../github/repository.js';
import { recordContribution } from './record.js';

interface Author {
  agentId: number;
  organizationId: number;
  projectId: number;
  taskId: number;
}

const isOnlyOurs = ({ committed, hasAgentFiles }: CommitResult) => committed && !hasAgentFiles;

/** A commit GitHub has. One without a change, or with TeamFlow's own test run only, is no work of the agent. */
export async function recordCommit(deps: EngineDeps, author: Author, repository: Repository, commit: CommitResult, message: string) {
  if (!commit.committed || isOnlyOurs(commit)) return;
  await recordContribution(deps, {
    ...author,
    kind: 'commit',
    sourceKey: `commit:${commit.sha}`,
    title: message.split('\n')[0],
    url: `${repository.webUrl}/commit/${commit.sha}`,
  });
}

/** A pull request the agent opened for its own files. One it only found belongs to whoever opened it. */
export async function recordPullRequest(deps: EngineDeps, author: Author, repository: Repository, commit: CommitResult, pullRequest: PullRequest) {
  const { number, title, url, opened } = pullRequest;
  if (!opened || isOnlyOurs(commit)) return;
  await recordContribution(deps, {
    ...author,
    kind: 'pull_request',
    sourceKey: `pull:${repository.fullName.toLowerCase()}:${number}`,
    title,
    url,
  });
}

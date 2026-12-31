import { getStepMetadata, RetryableError } from 'workflow';
import { provisionRepository, type RepositoryRequest } from '../../projects/provision-repository.js';
import { engineDeps } from '../deps.js';
import { GitHubError } from '../github/errors.js';

async function provision(request: RepositoryRequest) {
  'use step';
  const { stepId, attempt, maxAttempts } = getStepMetadata();
  try {
    await provisionRepository(engineDeps(), request, { stepId, isLastTry: attempt >= maxAttempts });
  } catch (error) {
    if (error instanceof GitHubError && error.retryAt) throw new RetryableError(error.message, { retryAfter: error.retryAt });
    throw error;
  }
}

/** Creates a project's GitHub repository in the background. */
export async function repositoryWorkflow(request: RepositoryRequest) {
  'use workflow';
  await provision(request);
}

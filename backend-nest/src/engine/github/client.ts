import { Octokit } from '@octokit/rest';
import { toGitHubError } from './errors.js';
import { githubSettings, type Env } from './settings.js';

export interface GitHubDeps {
  fetch: typeof fetch;
  env: Env;
  now(): Date;
}

const TIMEOUT_MS = 30_000;
const silent = () => {};

/**
 * GitHub's REST API for one token. Every failure is a GitHubError. Nothing is tried again here:
 * the workflow step does that, at the time the error gives.
 */
export function githubClient(deps: GitHubDeps, token: string): Octokit {
  const client = new Octokit({
    auth: token,
    baseUrl: githubSettings(deps.env).apiUrl,
    userAgent: 'TeamFlow',
    request: { fetch: deps.fetch },
    // Octokit would write whole requests to the log.
    log: { debug: silent, info: silent, warn: silent, error: silent },
  });
  client.hook.wrap('request', async (request, options) => {
    try {
      return await request({ ...options, request: { ...options.request, signal: AbortSignal.timeout(TIMEOUT_MS) } });
    } catch (error) {
      throw toGitHubError(error, token, deps);
    }
  });
  return client;
}

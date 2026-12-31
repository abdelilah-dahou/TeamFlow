import { sanitizeSensitiveData } from '../safety/secret-scan.js';
import { neutralizeUntrustedMarkdown } from '../safety/text-safety.js';
import type { Env } from './settings.js';

export type GitHubProblem =
  | 'no_repository'
  | 'protected'
  | 'no_token'
  | 'token_refused'
  | 'not_allowed'
  | 'not_found'
  | 'rate_limited'
  | 'unavailable'
  | 'branch_moved'
  | 'refused';

/** Everything that goes wrong with GitHub. The message is for people and never contains a token. */
export class GitHubError extends Error {
  readonly status: number;
  /** Set when the same step may work later, unchanged. */
  readonly retryAt?: Date;

  constructor(
    readonly problem: GitHubProblem,
    message: string,
    { status = 0, retryAt }: { status?: number; retryAt?: Date } = {},
  ) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
    this.retryAt = retryAt;
  }
}

const HIDDEN = '***TOKEN***';
const DEFAULT_WAIT_MS = 60_000;
const SHORT_WAIT_MS = 5_000;

/** Tokens GitHub did not make in a known form are hidden too, as written and as Git sends them. */
export function hideToken(text: string, token: string, env: Env): string {
  const known = token ? [Buffer.from(`x-access-token:${token}`).toString('base64'), encodeURIComponent(token), token] : [];
  return sanitizeSensitiveData(known.reduce((clean, value) => clean.replaceAll(value, HIDDEN), text), env);
}

type Headers = Record<string, string | number | undefined>;

function retryAt(headers: Headers, now: Date): Date {
  const seconds = Number(headers['retry-after']);
  if (seconds > 0) return new Date(now.getTime() + seconds * 1000);
  const reset = Number(headers['x-ratelimit-reset']) * 1000;
  return new Date(reset > now.getTime() ? reset : now.getTime() + DEFAULT_WAIT_MS);
}

function isRateLimit(status: number, headers: Headers, message: string): boolean {
  if (status === 429) return true;
  return status === 403 && (headers['x-ratelimit-remaining'] === '0' || 'retry-after' in headers || /rate limit/i.test(message));
}

/** GitHub's sentence, and what was wrong with which field. */
function reasonIn(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const { message = '', errors } = data as { message?: string; errors?: unknown };
  const details = (Array.isArray(errors) ? errors : []).map((item) =>
    typeof item === 'string' ? item : (item?.message ?? [item?.field, item?.code].filter(Boolean).join(' ')),
  );
  return [message, ...details].filter(Boolean).join(' ').slice(0, 500);
}

const BY_STATUS: Record<number, [GitHubProblem, string]> = {
  401: ['token_refused', 'GitHub refused the saved token. Connect GitHub again.'],
  403: ['not_allowed', 'The GitHub token may not do this'],
  404: ['not_found', 'GitHub did not find this, or the token may not see it'],
};

/** What a failed call means. The original error holds the request, so it is not kept. */
export function toGitHubError(error: unknown, token: string, deps: { env: Env; now(): Date }): GitHubError {
  if (error instanceof GitHubError) return error;
  const { status = 0, response, message } = error as {
    status?: number;
    response?: { headers: Headers; data: unknown };
    message: string;
  };
  const hide = (text: string) => hideToken(text, token, deps.env);
  if (!response) {
    const soon = new Date(deps.now().getTime() + SHORT_WAIT_MS);
    return new GitHubError('unavailable', `GitHub could not be reached: ${hide(message)}`, { retryAt: soon });
  }
  const reason = hide(reasonIn(response.data));
  if (isRateLimit(status, response.headers, reason)) {
    const until = retryAt(response.headers, deps.now());
    return new GitHubError('rate_limited', `GitHub's limit is reached until ${until.toISOString()}.`, { status, retryAt: until });
  }
  if (status >= 500) {
    const soon = new Date(deps.now().getTime() + SHORT_WAIT_MS);
    return new GitHubError('unavailable', `GitHub returned HTTP ${status}`, { status, retryAt: soon });
  }
  if (status === 401) return new GitHubError(...BY_STATUS[401], { status });
  const [problem, text] = BY_STATUS[status] ?? ['refused', `GitHub returned HTTP ${status}`];
  return new GitHubError(problem, reason ? `${text}: ${reason}` : text, { status });
}

/** The reason in words for a ticket, for problems that trying again will not solve. Everything else is thrown. */
export function reasonFor(error: unknown, isLastTry: boolean): string {
  if (error instanceof GitHubError && (isLastTry || !error.retryAt)) return neutralizeUntrustedMarkdown(error.message);
  throw error;
}

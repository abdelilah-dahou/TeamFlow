import type { EngineDeps } from '../engine/deps.js';

type Deps = Pick<EngineDeps, 'fetch' | 'env'>;

export interface GitHubAccount {
  login: string;
  name: string;
  avatarUrl: string;
  type: string;
  publicRepos: number;
  htmlUrl: string;
}

const site = (address: string | undefined, standard: string) => (address || standard).replace(/\/+$/, '');

/**
 * Whose token this is. On failure only the status, or null when GitHub did not answer:
 * error texts of the network layer can hold the request, and so the token.
 */
export async function gitHubAccount(
  { fetch, env }: Deps,
  token: string,
): Promise<{ account: GitHubAccount } | { account: null; status: number | null }> {
  try {
    const response = await fetch(`${site(env.GITHUB_API_URL, 'https://api.github.com')}/user`, {
      headers: { Authorization: `token ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'TeamFlow' },
      signal: AbortSignal.timeout(8000),
    });
    if (response.status !== 200) return { account: null, status: response.status };
    const user = (await response.json()) as Record<string, unknown>;
    const text = (name: string, max: number) => (typeof user[name] === 'string' ? user[name].slice(0, max) : '');
    const login = text('login', 100);
    return {
      account: {
        login,
        name: text('name', 150) || login,
        avatarUrl: text('avatar_url', 500),
        type: text('type', 50) || 'User',
        publicRepos: Number(user.public_repos) || 0,
        htmlUrl: text('html_url', 500) || `${site(env.GITHUB_WEB_URL, 'https://github.com')}/${login}`,
      },
    };
  } catch {
    return { account: null, status: null };
  }
}

/** The operator's own token and organization, only for installations that share them with every workspace. */
export function platformGitHub(env: EngineDeps['env']): { token: string; org: string } {
  if (!/^(true|1|yes|on)$/i.test(env.AGENT_ALLOW_PLATFORM_GITHUB_TOKEN ?? '')) return { token: '', org: '' };
  return { token: (env.GITHUB_TOKEN || env.GH_TOKEN || '').trim(), org: (env.GITHUB_ORG || '').trim() };
}

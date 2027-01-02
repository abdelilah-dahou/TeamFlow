import { githubSettings, type Env } from './settings.js';

const LOGIN = String.raw`(?:[^@/\s]+@)?`;

/**
 * "owner/name" from any way people write it, or null. Calls, and the check for protected
 * repositories, both use this answer, so no spelling can pass the check and still reach one.
 */
export function repositoryName(text: string | null | undefined, env: Env = {}): string | null {
  const hosts = ['github.com', 'www.github.com', new URL(githubSettings(env).webUrl).host].map((host) => host.replaceAll('.', '\\.'));
  const address = new RegExp(`^(?:(?:https?|ssh|git)://${LOGIN}(?:${hosts.join('|')})/|git@(?:${hosts.join('|')}):)`, 'i');
  const name = (text ?? '').trim().replace(address, '').replace(/^\/+|\/+$/g, '').replace(/\.git$/i, '');
  return /^[\w-]+\/(?!\.{1,2}$)[\w.-]+$/.test(name) ? name : null;
}

/** The form in which two names of one repository are equal; "" when it is no repository. */
export const comparableName = (text: string | null | undefined, env?: Env) => repositoryName(text, env)?.toLowerCase() ?? '';

/** Repositories agents never read or change, such as TeamFlow's own. */
export function isProtectedRepository(repository: string | null | undefined, env: Env): boolean {
  const names = githubSettings(env).protectedRepositories.map((entry) => {
    const name = comparableName(entry, env);
    // A typing mistake must not leave a repository without protection.
    if (!name) throw new Error(`AGENT_PROTECTED_REPOS: "${entry}" is not written as owner/name.`);
    return name;
  });
  return names.includes(comparableName(repository, env));
}

/** The repository and number in the address of a pull request, or null. */
export function parsePullRequestUrl(url: string | null | undefined): [repository: string, number: number] | null {
  const match = /^https:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/pull\/(\d+)/.exec((url ?? '').trim());
  return match && [match[1], Number(match[2])];
}

export type Env = Record<string, string | undefined>;

const TRUE = /^(?:true|on|ok|y|yes|1)$/i;

/** Read at each call: an empty line in an .env file means "use the default". */
export function githubSettings(env: Env) {
  const read = (name: string) => (env[name] ?? '').trim();
  const url = (name: string, fallback: string) => (read(name) || fallback).replace(/\/+$/, '');
  // The operator's own account. Workspaces use it only where the operator says so.
  const shared = TRUE.test(read('AGENT_ALLOW_PLATFORM_GITHUB_TOKEN'));
  return {
    apiUrl: url('GITHUB_API_URL', 'https://api.github.com'),
    webUrl: url('GITHUB_WEB_URL', 'https://github.com'),
    platformToken: shared ? read('GITHUB_TOKEN') || read('GH_TOKEN') : '',
    platformOrg: shared ? read('GITHUB_ORG') : '',
    protectedRepositories: read('AGENT_PROTECTED_REPOS').split(',').map((name) => name.trim()).filter(Boolean),
    authorName: read('GIT_AUTHOR_NAME'),
    authorEmail: read('GIT_AUTHOR_EMAIL'),
  };
}

export interface CommitAuthor {
  name: string;
  email: string;
}

/** Who signs a commit: the agent, or for what it lacks the account the operator chose. Never nobody. */
export function commitAuthor(env: Env, agent: Partial<CommitAuthor> = {}): CommitAuthor {
  const { authorName, authorEmail } = githubSettings(env);
  const name = agent.name?.trim() || authorName;
  const email = agent.email?.trim() || authorEmail;
  if (!name || !email) {
    throw new Error('GIT_AUTHOR_NAME and GIT_AUTHOR_EMAIL must be configured for agent Git operations.');
  }
  return { name, email };
}

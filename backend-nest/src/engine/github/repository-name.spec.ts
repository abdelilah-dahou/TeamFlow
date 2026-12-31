import { checkFunctionData } from '../../../test/function-data.js';
import { comparableName, isProtectedRepository, parsePullRequestUrl, repositoryName } from './repository-name.js';
import { commitAuthor, githubSettings } from './settings.js';

describe('names of repositories', () => {
  checkFunctionData('code', { normalize_repo: (text) => comparableName(text), parse_pr_url: parsePullRequestUrl });

  const env = { AGENT_PROTECTED_REPOS: ' Example-Org/Platform , https://github.com/example-org/second.git' };

  it.each([
    'example-org/platform', 'https://github.com/example-org/platform.git', 'https://github.com/Example-Org/Platform.git/',
    'https://x-access-token:abc@github.com/example-org/platform', 'git@github.com:example-org/platform.git',
    'ssh://git@github.com/example-org/platform', 'HTTPS://WWW.GitHub.com/example-org/platform/', '/example-org/second/',
  ])('protects %s', (name) => expect(isProtectedRepository(name, env)).toBe(true));

  it('protects nothing else', () => {
    expect(isProtectedRepository('example-org/platform-2', env)).toBe(false);
    expect(isProtectedRepository('example-org/platform', {})).toBe(false);
  });

  it('stops when the list has a mistake in it', () => {
    expect(() => isProtectedRepository('a/b', { AGENT_PROTECTED_REPOS: 'platform' })).toThrow('owner/name');
  });

  it.each([
    'shop', 'o/r/pulls', 'o/..', '../o', 'o/r?x=1', 'o/r#x', 'o r/x', 'https://evil.test/o/r', 'https://github.com.evil.test/o/r', '',
  ])('does not take %j for a repository', (name) => expect(repositoryName(name)).toBeNull());

  it('knows the address of the configured GitHub', () => {
    expect(repositoryName('https://git.example.test/o/r.git', { GITHUB_WEB_URL: 'https://git.example.test/' })).toBe('o/r');
  });
});

describe('GitHub settings', () => {
  it('shares the operator account only where that is allowed', () => {
    const env = { GITHUB_TOKEN: 'operator', GITHUB_ORG: 'org' };
    expect(githubSettings(env)).toMatchObject({ platformToken: '', platformOrg: '' });
    expect(githubSettings({ ...env, AGENT_ALLOW_PLATFORM_GITHUB_TOKEN: 'true' })).toMatchObject({
      platformToken: 'operator', platformOrg: 'org',
    });
  });

  it('signs commits with the agent, completed by the configured account, and never without a name', () => {
    const env = { GIT_AUTHOR_NAME: 'Release Bot', GIT_AUTHOR_EMAIL: 'bot@example.invalid' };
    expect(commitAuthor(env)).toEqual({ name: 'Release Bot', email: 'bot@example.invalid' });
    expect(commitAuthor(env, { name: 'Alan', email: '' })).toEqual({ name: 'Alan', email: 'bot@example.invalid' });
    expect(() => commitAuthor({}, { name: 'Alan' })).toThrow('must be configured');
  });
});

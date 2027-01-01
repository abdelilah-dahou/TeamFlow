import { type Before, depsFor, failure, github, newRepository, NOW, TOKEN } from '../../../test/fake-github.js';
import { GitHubError, toGitHubError } from './errors.js';
import { branchHead } from './read.js';
import { createRepository, githubAccount, openProjectRepository } from './repository.js';

describe('the repository of a project', () => {
  it('uses the account of the workspace', async () => {
    const { repository } = await newRepository();
    expect(repository).toMatchObject({ defaultBranch: 'main', at: { owner: 'parity-owner' } });
  });

  it.each([
    ['no project', null, 'no_repository', 'Connect or create a GitHub repository for this project first.'],
    ['no repository', ' ', 'no_repository', 'Connect or create a GitHub repository for this project first.'],
    ['a name that is not one', 'shop', 'no_repository', 'owner/name'],
    ['a protected repository', 'https://github.com/Example-Org/Platform.git/', 'protected', 'protected repository'],
    ['a repository that does not exist', 'parity-owner/none', 'not_found', 'did not find'],
  ])('refuses %s', async (name, repo, problem, message) => {
    const error = await failure(openProjectRepository(depsFor(repo), 1));
    expect(error).toMatchObject({ problem, message: expect.stringContaining(message) });
    if (name !== 'a repository that does not exist') expect(github.calls).toEqual([]);
  });

  it('refuses the old name of a protected repository, which GitHub forwards', async () => {
    github.before = () => ({ status: 200, body: { full_name: 'Example-Org/platform', name: 'platform', owner: { login: 'Example-Org' } } });
    expect(await failure(openProjectRepository(depsFor('someone/old-name'), 1))).toMatchObject({ problem: 'protected' });
  });

  it('uses the operator account only when allowed, and never instead of an unreadable one', () => {
    const operator = { GITHUB_TOKEN: 'operator', AGENT_ALLOW_PLATFORM_GITHUB_TOKEN: 'true' };
    expect(() => githubAccount(null, depsFor(''))).toThrow('GitHub is not connected');
    expect(() => githubAccount(null, depsFor('', TOKEN, { GITHUB_TOKEN: 'operator' }))).toThrow('GitHub is not connected');
    expect(githubAccount(null, depsFor('', TOKEN, operator)).token).toBe('operator');
    const saved = { organizationId: 1, isEnabled: true, githubOrg: ' own ', githubToken: 'own-token' };
    expect(githubAccount(saved, depsFor('', TOKEN, operator))).toEqual({ token: 'own-token', org: 'own' });
    expect(githubAccount({ ...saved, isEnabled: false }, depsFor('', TOKEN, operator)).token).toBe('operator');
    const unreadable = { ...saved, githubToken: 'enc:v1:a.b.c' };
    expect(() => githubAccount(unreadable, depsFor('', TOKEN, operator))).toThrow('can no longer be read');
  });

  it('refuses a token that was saved for another workspace', async () => {
    const error = await failure(openProjectRepository(depsFor('parity-owner/shop', TOKEN, {}, { organizationId: 2 }), 1));
    expect(error).toMatchObject({ problem: 'token_refused', message: expect.stringContaining('can no longer be read') });
    expect(github.calls).toEqual([]);  });
});

describe('failures of GitHub', () => {
  const SECRET = 'odd-token/with+signs';
  const open = () => failure(openProjectRepository(depsFor('o/r', SECRET), 1));

  it('says that the token was refused', async () => {
    const error = await failure(openProjectRepository(depsFor('parity-owner/shop', 'wrong'), 1));
    expect(error).toMatchObject({ problem: 'token_refused', status: 401, message: 'GitHub refused the saved token. Connect GitHub again.' });
    expect(error.retryAt).toBeUndefined();
  });

  it.each([
    ['the limit of the hour', 403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': `${NOW.getTime() / 1000 + 900}` }, 900],
    ['a limit with a waiting time', 429, { 'retry-after': '30' }, 30],
    ['the second limit', 403, { 'retry-after': '120' }, 120],
    ['a limit without a time', 429, {}, 60],
  ])('says when to try again: %s', async (_name, status, headers: any, seconds) => {
    github.before = () => ({ status, headers });
    expect(await open()).toMatchObject({ problem: 'rate_limited', status, retryAt: new Date(NOW.getTime() + seconds * 1000) });
  });

  it('knows a missing permission from a limit', async () => {
    github.before = () => ({ status: 403, headers: { 'x-ratelimit-remaining': '4000' }, body: { message: 'Resource not accessible' } });
    const error = await open();
    expect(error).toMatchObject({ problem: 'not_allowed', message: 'The GitHub token may not do this: Resource not accessible' });
    expect(error.retryAt).toBeUndefined();
  });

  it.each([
    ['an answer', () => ({ status: 422, body: { message: `Bad ${SECRET}`, errors: [{ message: `x-access-token:${SECRET}@` }] } })],
    ['a server error', () => ({ status: 502, body: { message: SECRET } })],
    ['a broken connection', () => { throw new TypeError('fetch failed', { cause: new Error(`https://${SECRET}@github.com refused`) }); }],
    ['a refused header', () => { throw new TypeError(`Headers.append: "token ${SECRET}" is an invalid header value`); }],
    ['an encoded token', () => { throw new Error(`/x?token=${encodeURIComponent(SECRET)} ${Buffer.from(`x-access-token:${SECRET}`).toString('base64')}`); }],
  ])('never shows the token: %s', async (_name, answer) => {
    github.before = answer as Before;
    const error = await open();
    expect(error).toBeInstanceOf(GitHubError);
    const { inspect } = await import('node:util');
    const everything = inspect(error, { depth: 9, showHidden: true }) + JSON.stringify(error) + String(error.stack);
    for (const form of [SECRET, encodeURIComponent(SECRET), Buffer.from(`x-access-token:${SECRET}`).toString('base64')]) {
      expect(everything).not.toContain(form);
    }
    expect(error.cause).toBeUndefined();
  });

  it('hides tokens of other accounts by their form', () => {
    const other = `ghp_${'A1'.repeat(15)}`;
    expect(toGitHubError(new Error(`with ${other}`), '', { env: {}, now: () => NOW }).message).not.toContain(other);
  });

  it('may be tried again when GitHub does not answer', async () => {
    github.before = () => { throw new TypeError('fetch failed'); };
    expect(await open()).toMatchObject({ problem: 'unavailable', retryAt: expect.any(Date) });
  });
});

let count = 0;

describe('a new repository', () => {
  const create = (wanted: object, token = TOKEN) =>
    createRepository(depsFor(''), token, { name: `new-${++count}`, ...wanted } as any);

  it('has a first commit, and is used again when it exists', async () => {
    const name = `payments-${++count}`;
    const { repository, exists } = await create({ name, org: 'missing-org', description: 'Two\nlines' });
    expect(exists).toBe(false);
    expect(repository.fullName).toBe(`parity-owner/${name}`);
    expect(github.fakes.store.get(repository.fullName).description).toBe('Two lines');
    expect(await branchHead(repository, 'main')).not.toBeNull();
    expect((await create({ name, org: 'missing-org' })).exists).toBe(true);
    expect((await create({ name, org: 'team', isPrivate: true })).repository.fullName).toBe(`team/${name}`);
  });

  it('is not made without a token or under a protected name', async () => {
    expect(await failure(create({}, ''))).toMatchObject({ problem: 'no_token', status: 503 });
    expect(await failure(create({ org: 'Example-Org', name: 'platform' }))).toMatchObject({ problem: 'protected' });
    expect(github.calls.some((call) => call.startsWith('POST'))).toBe(false);
  });

  it('is not made under a protected name in the own account either', async () => {
    const env = { AGENT_PROTECTED_REPOS: 'parity-owner/core' };
    const error = await failure(createRepository(depsFor('', TOKEN, env), TOKEN, { name: 'core', org: 'missing-org' }));
    expect(error).toMatchObject({ problem: 'protected' });
    expect(github.calls.filter((call) => call.startsWith('POST'))).toEqual([expect.stringContaining('missing-org')]);
  });

  it("gives GitHub's reason when the name is refused", async () => {
    github.before = (call) => (call.startsWith('POST') ? { status: 422, body: { message: 'Repository creation failed.', errors: [{ message: 'name is invalid' }] } } : undefined);
    expect((await failure(create({}))).message).toBe('GitHub returned HTTP 422: Repository creation failed. name is invalid');
  });
});

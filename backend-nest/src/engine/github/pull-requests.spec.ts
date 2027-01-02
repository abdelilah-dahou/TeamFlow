import { BRANCH, change, failure, github, newRepository, TOKEN } from '../../../test/fake-github.js';
import { commitFiles } from './commit-files.js';
import { commentOnPullRequest, mergePullRequest, openPullRequest } from './pull-requests.js';
import { branchHead } from './read.js';
import type { Repository } from './repository.js';

describe('a pull request', () => {
  const wanted = { title: 'feat: totals', body: 'Text', branch: BRANCH };

  async function withBranch() {
    const made = await newRepository();
    const { sha } = await commitFiles(made.repository, change());
    return { ...made, sha };
  }
  const merge = (repository: Repository, sha: string, number = 1) => mergePullRequest(repository, { number, sha });

  it('is opened once, also by two copies of the step', async () => {
    const { repository, raw } = await withBranch();
    const opened = await Promise.all([openPullRequest(repository, wanted), openPullRequest(repository, wanted)]);
    opened.push(await openPullRequest(repository, wanted));
    expect(opened.map(({ number }) => number)).toEqual([1, 1, 1]);
    expect(raw.pulls).toHaveLength(1);
  });

  it('is opened and merged once when GitHub\'s answers are lost', async () => {
    const { repository, raw, sha, log } = await withBranch();
    github.loseAnswerOf = 'POST /pulls';
    expect(await failure(openPullRequest(repository, wanted))).toMatchObject({ problem: 'unavailable' });
    expect(await openPullRequest(repository, wanted)).toMatchObject({ number: 1 });
    expect(raw.pulls).toHaveLength(1);
    // By this step, as the text shows; somebody else's text would not be the same.
    expect((await openPullRequest(repository, wanted)).opened).toBe(true);
    expect((await openPullRequest(repository, { ...wanted, body: 'Other' })).opened).toBe(false);
    github.loseAnswerOf = 'PUT /pulls/1/merge';
    expect(await failure(merge(repository, sha))).toMatchObject({ problem: 'unavailable' });
    expect(await merge(repository, sha)).toEqual({ merged: true, sha: await branchHead(repository, 'main'), reason: '' });
    expect(log('main')).toHaveLength(3);
  });

  it('is not opened again after it was merged, unless there is a new commit', async () => {
    const { repository, raw, sha, push } = await withBranch();
    await openPullRequest(repository, wanted);
    await merge(repository, sha);
    expect(await openPullRequest(repository, wanted)).toMatchObject({ number: 1 });
    push(BRANCH, [{ path: 'c.py', content: '1' }]);
    expect(await openPullRequest(repository, wanted)).toMatchObject({ number: 2 });
    expect(raw.pulls).toHaveLength(2);
  });

  it('has a title GitHub accepts, and no tokens', async () => {
    const { repository, raw } = await withBranch();
    await openPullRequest(repository, { ...wanted, title: 'é'.repeat(300), body: `see ${TOKEN}` });
    expect(Array.from(raw.pulls[0].title)).toHaveLength(256);
    expect(raw.pulls[0].body).toBe('see ***TOKEN***');
  });

  it('is not opened without its branch', async () => {
    const { repository } = await newRepository();
    expect(await failure(openPullRequest(repository, wanted))).toMatchObject({ status: 422 });
  });

  it('gets each report once', async () => {
    const { repository, raw } = await withBranch();
    await openPullRequest(repository, wanted);
    await commentOnPullRequest(repository, 1, 'Passed', 'step-5');
    await commentOnPullRequest(repository, 1, 'Passed', 'step-5');
    await commentOnPullRequest(repository, 1, 'Passed', 'step-6');
    expect(raw.pulls[0].comments).toEqual(['Passed\n\n<!-- teamflow-step: step-5 -->', 'Passed\n\n<!-- teamflow-step: step-6 -->']);
  });

  it('is merged at the approved commit, once', async () => {
    const { repository, sha, log } = await withBranch();
    await openPullRequest(repository, wanted);
    const first = await merge(repository, sha);
    expect(first).toEqual({ merged: true, sha: await branchHead(repository, 'main'), reason: '' });
    expect(first.sha).not.toBe(sha);
    expect(await merge(repository, sha)).toEqual(first);
    expect(log('main')).toHaveLength(3);
  });

  it('is not merged when the branch moved since the approval, before or during the merge', async () => {
    const { repository, sha, push, log } = await withBranch();
    await openPullRequest(repository, wanted);
    github.before = (call) => { if (call.startsWith('PUT')) push(BRANCH, [{ path: 'c.py', content: '1' }]); };
    expect(await merge(repository, sha)).toMatchObject({ merged: false, reason: expect.stringContaining('GitHub refused to merge PR #1') });
    expect(await merge(repository, sha)).toMatchObject({ merged: false, reason: expect.stringContaining('moved since it was approved') });
    expect(await merge(repository, '')).toMatchObject({ merged: false });
    expect(log('main')).toHaveLength(1);
  });

  it('is not merged when it is closed or goes elsewhere', async () => {
    const { repository, raw, sha } = await withBranch();
    await openPullRequest(repository, wanted);
    raw.pulls[0].state = 'closed';
    expect(await merge(repository, sha)).toMatchObject({ merged: false, reason: 'Pull request #1 is closed; nothing was merged.' });
    raw.pulls[0].base = 'release';
    expect(await merge(repository, sha)).toMatchObject({ merged: false, reason: expect.stringContaining('goes into release, not main') });
  });
});

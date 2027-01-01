import { BRANCH, change, depsFor, failure, github, newRepository, TOKEN } from '../../../test/fake-github.js';
import { VERIFICATION_WORKFLOW_PATH } from '../code/safe-path.js';
import { commitFiles } from './commit-files.js';
import { branchHead, readFile, readTree } from './read.js';
import { openProjectRepository } from './repository.js';

describe('a commit', () => {
  it('writes the files on a new branch, signed by the agent', async () => {
    const { repository, log, file } = await newRepository();
    const files = [{ path: 'app/totals.py', content: 'new' }, { path: 'déjà/部署.py', content: "print('🚀')\n" }];
    const result = await commitFiles(repository, change({ files }));
    expect(result).toEqual({
      branch: BRANCH, sha: await branchHead(repository, BRANCH), committed: true, hasAgentFiles: true, refused: [], written: ['app/totals.py', 'déjà/部署.py'],
    });
    expect(log()![0]).toBe('Marcus <marcus@example.test>\tfeat(backend): totals [ticket #7]');
    expect(log()).toHaveLength(2);
    expect(log('main')).toHaveLength(1);
    const tree = await readTree(repository, result.sha);
    expect(await readFile(repository, tree, 'déjà/部署.py')).toBe("print('🚀')\n");
    expect(await readFile(repository, tree, 'none')).toBeNull();
    expect(file('README.md')).toBe('# Shop');
  });

  it('is made once when the same step runs again, also after its answer was lost', async () => {
    const { repository, log, file, push } = await newRepository();
    const wanted = change({ files: [{ path: 'app/totals.py', content: 'new' }, { path: '.env', content: 'A=1' }] });
    github.loseAnswerOf = 'POST /git/refs';
    expect(await failure(commitFiles(repository, wanted))).toMatchObject({ problem: 'unavailable', retryAt: expect.any(Date) });
    const again = await commitFiles(repository, wanted);
    expect(again).toMatchObject({ committed: true, sha: await branchHead(repository, BRANCH), written: ['app/totals.py'], refused: [{ path: '.env' }] });
    expect(log()).toHaveLength(2);
    push(BRANCH, [{ path: 'later.txt', content: 'x' }]);
    push(BRANCH, [{ path: 'app/totals.py', content: 'by a person' }]);
    expect(await commitFiles(repository, wanted)).toEqual(again);
    expect(log()).toHaveLength(4);
    expect(file('app/totals.py')).toBe('by a person');
  });

  it('is made once when two copies of the step run at the same moment', async () => {
    const { repository, log } = await newRepository();
    const results = await Promise.all([1, 2, 3].map(() => commitFiles(repository, change())));
    expect(new Set(results.map(({ sha }) => sha)).size).toBe(1);
    expect(log()).toHaveLength(2);
  });

  it('does not come back after its branch was merged and deleted', async () => {
    const { repository, raw, log } = await newRepository();
    const first = await commitFiles(repository, change());
    github.fakes.store.git(raw.dir, ['update-ref', 'refs/heads/main', first.sha]);
    github.fakes.store.git(raw.dir, ['update-ref', '-d', `refs/heads/${BRANCH}`]);
    expect(await commitFiles(repository, change())).toEqual(first);
    expect(log()).toBeUndefined();
  });

  it('is a second one for another step, and none when nothing changes', async () => {
    const { repository, log } = await newRepository();
    const first = await commitFiles(repository, change());
    const same = await commitFiles(repository, change({ stepId: 'step-2' }));
    expect(same).toMatchObject({ committed: false, sha: first.sha });
    await commitFiles(repository, change({ stepId: 'step-3', files: [{ path: 'b.py', content: '1' }] }));
    expect(log()).toHaveLength(3);
  });

  it('starts again from the new commit when the branch moved', async () => {
    const { repository, push, log, file } = await newRepository();
    await commitFiles(repository, change());
    let moves = 0;
    github.before = (call, body) => {
      if (!call.startsWith('PATCH')) return;
      expect(body.force).toBe(false);
      if (moves < 3) push(BRANCH, [{ path: `by-a-person-${++moves}.txt`, content: 'x' }]);
    };
    const result = await commitFiles(repository, change({ stepId: 'step-2', files: [{ path: 'b.py', content: '1' }] }));
    expect(result.committed).toBe(true);
    expect(log()).toHaveLength(6);
    expect([file('b.py'), file('by-a-person-3.txt'), file('app/totals.py')]).toEqual(['1', 'x', 'new']);
  });

  it('gives up after three new starts', async () => {
    const { repository, push, log } = await newRepository();
    await commitFiles(repository, change());
    let moves = 0;
    github.before = (call) => {
      if (call.startsWith('PATCH')) push(BRANCH, [{ path: `by-a-person-${++moves}.txt`, content: 'x' }]);
    };
    const error = await failure(commitFiles(repository, change({ stepId: 'step-2', files: [{ path: 'b.py', content: '1' }] })));
    expect(error).toMatchObject({ problem: 'branch_moved' });
    expect(moves).toBe(4);
    expect(log()).toHaveLength(6);
  });

  it('does not overwrite a file someone changed meanwhile', async () => {
    const { repository, push, file } = await newRepository();
    await commitFiles(repository, change());
    github.before = (call) => {
      if (call.startsWith('PATCH')) push(BRANCH, [{ path: 'app/totals.py', content: 'by a person' }]);
    };
    const wanted = change({ stepId: 'step-2', files: [{ path: 'app/totals.py', content: 'newer' }] });
    expect(await failure(commitFiles(repository, wanted))).toMatchObject({
      problem: 'branch_moved', message: `Someone changed app/totals.py on ${BRANCH} during the run; nothing was committed.`,
    });
    expect(file('app/totals.py')).toBe('by a person');
  });

  it('notices changes since the agent read the project', async () => {
    const { repository, push } = await newRepository();
    const readAt = (await branchHead(repository, 'main'))!;
    push('main', [{ path: 'other.txt', content: 'x' }]);
    await commitFiles(repository, change({ readAt }));
    push(BRANCH, [{ path: 'app/totals.py', content: 'by a person' }]);
    expect(await failure(commitFiles(repository, change({ readAt, stepId: 'step-2' })))).toMatchObject({ problem: 'branch_moved' });
  });

  it('does not take a refusal of the repository for a moved branch', async () => {
    const { repository } = await newRepository();
    await commitFiles(repository, change());
    github.before = (call) => (call.startsWith('PATCH') ? { status: 422, body: { message: 'Repository rule violations found' } } : undefined);
    const error = await failure(commitFiles(repository, change({ stepId: 'step-2', files: [{ path: 'b.py', content: '1' }] })));
    expect(error).toMatchObject({ problem: 'refused', message: 'GitHub returned HTTP 422: Repository rule violations found' });
    expect(github.calls.filter((call) => call.startsWith('PATCH'))).toHaveLength(1);
  });

  it('refuses files outside the project, in the way of others, secret or ignored', async () => {
    const { repository, raw, push, file } = await newRepository({
      'README.md': 'x', '.gitignore': 'dist/\n*.log\n!keep.log\n', 'web/.gitignore': 'local.txt\n', 'kept.log': 'old',
    });
    const link = github.fakes.store.writeBlob(raw, '/etc');
    push('main', [{ path: 'link', sha: link, mode: '120000' }, { path: 'run.sh', content: 'old', mode: '100755' }]);
    const bad = [
      '../outside.py', '/etc/passwd', '.git/hooks/post-commit', 'a/.GIT/config', 'link', 'link/passwd', 'README.md/x', 'web',
      '.github/workflows/deploy.yml', VERIFICATION_WORKFLOW_PATH, '.env', 'dist/a.js', 'a.log', 'web/local.txt', 'new', 'new/file.txt', './b.py',
    ];
    const good = ['keep.log', 'kept.log', 'local.txt', 'run.sh'];
    const result = await commitFiles(repository, change({ files: [...bad, ...good].map((path) => ({ path, content: 'x' })) }));
    expect(result.refused.map(({ path }) => path)).toEqual(bad);
    expect(result.written).toEqual(good);
    expect(result.refused.find(({ path }) => path === 'link/passwd')!.reason).toBe('link is a symbolic link or another repository');
    const { files } = await readTree(repository, result.sha);
    expect(files.get('run.sh')!.mode).toBe('100755');
    expect(file('link')).toBe('/etc');
  });

  it('commits nothing when every file is refused', async () => {
    const { repository, log } = await newRepository();
    const result = await commitFiles(repository, change({ files: [{ path: '../a', content: 'x' }] }));
    expect(result).toMatchObject({ committed: false, written: [] });
    expect(log()).toBeUndefined();
  });

  it("adds TeamFlow's own test run once, and keeps one that people changed", async () => {
    const { repository, push, file } = await newRepository();
    const files = [{ path: VERIFICATION_WORKFLOW_PATH, content: 'by the agent' }];
    const first = await commitFiles(repository, change({ files, verificationWorkflow: 'by TeamFlow' }));
    expect(first).toMatchObject({ written: [VERIFICATION_WORKFLOW_PATH], refused: [{ path: VERIFICATION_WORKFLOW_PATH }] });
    expect(file(VERIFICATION_WORKFLOW_PATH)).toBe('by TeamFlow');
    push(BRANCH, [{ path: VERIFICATION_WORKFLOW_PATH, content: 'by a person' }]);
    await commitFiles(repository, change({ stepId: 'step-2', verificationWorkflow: 'by TeamFlow' }));
    expect(file(VERIFICATION_WORKFLOW_PATH)).toBe('by a person');
  });

  it('writes a large set of files with few calls', async () => {
    const { repository, log } = await newRepository();
    const files = Array.from({ length: 120 }, (_, i) => ({ path: `src/part-${i % 7}/file-${i}.ts`, content: `export const n = ${i};\n` }));
    files.push({ path: 'big.txt', content: 'é'.repeat(1_500_000) }, { path: 'big-2.txt', content: 'x'.repeat(1_500_000) }, { path: 'empty.txt', content: '' });
    const result = await commitFiles(repository, change({ files }));
    expect(result.written).toHaveLength(123);
    const tree = await readTree(repository, result.sha);
    expect(tree.files.size).toBe(125);
    expect(await readFile(repository, tree, 'src/part-0/file-119.ts')).toBe('export const n = 119;\n');
    expect(await readFile(repository, tree, 'empty.txt')).toBe('');
    expect((await readFile(repository, tree, 'big.txt'))!.length).toBe(1_500_000);
    expect(github.calls.filter((call) => call === 'POST /git/trees')).toHaveLength(3);
    expect(github.calls.length).toBeLessThan(25);
    expect(log()).toHaveLength(2);
  });

  it('does not work with half a list of files', async () => {
    const { repository } = await newRepository();
    github.before = (call) => (call.startsWith('GET /git/trees') ? { status: 200, body: { tree: [], truncated: true } } : undefined);
    expect(await failure(commitFiles(repository, change()))).toMatchObject({ problem: 'refused' });
  });

  it('asks for a first file in an empty repository', async () => {
    const raw = github.fakes.store.create(`parity-owner/empty-1`, { empty: true });
    const repository = await openProjectRepository(depsFor(raw.name), 1);
    expect((await failure(commitFiles(repository, change()))).message).toContain('has no commit on main yet');
  });

  it('keeps tokens out of the message', async () => {
    const { repository, raw } = await newRepository();
    const { sha } = await commitFiles(repository, change({ message: `use ${TOKEN}` }));
    expect(github.fakes.store.git(raw.dir, ['show', '-s', '--format=%B', sha])).toBe('use ***TOKEN***\n\nTeamFlow-Step: step-1');
  });
});

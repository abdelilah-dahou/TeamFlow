import { agentRunWorld, NOW, outcome, SECRET } from '../../../test/agent-run-world.js';
import { Crash } from '../../../test/fake-database.js';
import { GitHubError } from '../github/errors.js';
import { chainWorkflow } from '../workflows/chain.js';

const mocks = vi.hoisted(() => ({ deps: undefined as any, sleep: vi.fn(), github: undefined as any, tries: { attempt: 4, maxAttempts: 4 } }));
vi.mock('workflow', () => ({
  sleep: mocks.sleep,
  RetryableError: class extends Error {},
  // Vercel gives a step the same id each time it runs it.
  getStepMetadata: () => ({ stepId: `turn-${mocks.deps.turn()}`, ...mocks.tries }),
}));
vi.mock('workflow/api', () => ({ start: vi.fn() }));
vi.mock('../deps.js', () => ({ engineDeps: () => mocks.deps }));
vi.mock('../github/repository.js', () => ({ openProjectRepository: async () => ({ fullName: 'o/shop', webUrl: 'https://github.com/o/shop' }) }));
vi.mock('../github/read.js', async (original) => ({ ...(await original<object>()), branchHead: () => mocks.github.head() }));
vi.mock('../github/commit-files.js', () => ({ commitFiles: (_repository: unknown, change: any) => mocks.github.commit(change) }));
vi.mock('../github/pull-requests.js', () => ({ openPullRequest: (_repository: unknown, wanted: any) => mocks.github.open(wanted) }));
vi.mock('../verification/verify-commit.js', () => ({
  startVerification: (_deps: unknown, { projectId, sha, filesWritten }: any) =>
    filesWritten ? mocks.github.test(projectId, sha) : { ...outcome('failed'), reason: 'nothing was produced to verify' },
  checkVerification: (_deps: unknown, { projectId, sha }: any) => mocks.github.result(projectId, sha),
}));

const file = (path: string, code: string) => `FILE: ${path}\nCODE:\n${code}\n---\n`;
const API = file('app/totals.py', 'good = 1');
const PAGE = file('src/app/page.tsx', 'export default 1;');
const BAD_PAGE = file('src/app/page.tsx', 'bad');

/** A chain whose developers give these two answers. */
function setup(backend: string | null = API, frontend: string | null = PAGE, ticket: object = {}) {
  const world = agentRunWorld(mocks, 'chain', ({ graphState }) => (graphState.developer === 'backend' ? backend : frontend), { validationContract: [], ...ticket });
  world.trace().graphState.instruction = 'Keep it small';
  return world;
}
type World = ReturnType<typeof setup>;
const clauses = (run: World) => Object.fromEntries(run.ticket().validationContract.map((clause: any) => [clause.id, clause]));
const approvals = (run: World) => run.db.rows('approvalRequest');
const agents = (run: World) => run.trace().steps.map((step: any) => step.agent.key);

beforeEach(() => {
  mocks.sleep.mockReset();
  mocks.tries = { attempt: 4, maxAttempts: 4 };
});

it('goes once through every agent, on one branch, and ends with a question to a person', async () => {
  const run = setup();
  await chainWorkflow(1);
  expect(agents(run)).toEqual(['tech_lead', 'backend', 'frontend', 'qa', 'devops']);
  expect(run.commits.map(({ branch }) => branch)).toEqual(Array(2).fill('feat/ticket-7-totals-api'));
  expect(run.commits.map(({ message }) => message)).toEqual(['backend', 'frontend'].map((role) => `feat(${role}): Totals API [ticket #7]`));
  expect(run.trace()).toMatchObject({
    status: 'awaiting_approval', tokensUsed: 6, finishedAt: NOW,
    graphState: { mode: 'chain', phase: 'awaiting_approval', approval_id: 1, instruction: 'Keep it small', files_modified: ['app/totals.py', 'src/app/page.tsx'] },
  });
  // The last commit holds the work of both, and it is the one that was tested.
  expect(approvals(run)).toMatchObject([{ status: 'pending', engine: 'chain', headSha: run.commits[1].sha, traceId: 1, prUrl: run.pulls[0].url }]);
  expect(run.ticket()).toMatchObject({ status: 'qa', prUrl: run.pulls[0].url, contractComplianceScore: 100, qaRejected: false });
  expect(run.db.rows('agentEvent').at(-1)).toMatchObject({ eventType: 'blocked', metadata: { requires_confirmation: true, approval_id: 1 } });
  expect(run.trace().steps.map((step: any) => step.comment_id)).toEqual([1, 2, 3, 4, 5]);
});

it('gives the instruction to the backend developer', async () => {
  const run = setup();
  await chainWorkflow(1);
  expect(run.asked.map((messages) => /Instruction: \n(REQUEST-\w+)\nKeep it small\n\1\n/.test(messages[1].content))).toEqual([true, false]);
});

it('tells both developers why QA sent the ticket back before', async () => {
  const run = setup(API, PAGE, { qaRejected: true, qaRejectionReason: 'The total is wrong' });
  await chainWorkflow(1);
  for (const [system, user] of run.asked) {
    expect(user.content).toMatch(/^(TICKET-\w+)\n[\s\S]*Why earlier work was sent back:\nThe total is wrong\n\1\n/);
    expect(system.content).not.toContain('The total is wrong');
  }
});

it('ends after one rejection, with the ticket back in progress and no release', async () => {
  const run = setup(API, BAD_PAGE);
  await chainWorkflow(1);
  expect(run.trace().status).toBe('completed');
  expect(run.ticket()).toMatchObject({ status: 'in_progress', qaRejected: true, qaRejectionReason: 'tests failed' });
  expect(run.bodies().at(-1)).toContain('- **Validation Gate:** FAILED');
  expect(run.asked).toHaveLength(2);
  expect(approvals(run)).toEqual([]);
});

it('leaves the ticket to a person in QA when nothing can be tested', async () => {
  const run = setup();
  mocks.github.test = () => outcome('unverified');
  await chainWorkflow(1);
  expect([run.trace().status, run.ticket().status, run.ticket().qaRejected, approvals(run)]).toEqual(['completed', 'qa', false, []]);
  expect(run.bodies().at(-1)).toContain('waiting for a human reviewer');
});

it('calls a clause fulfilled only when a program can see it', async () => {
  const run = setup();
  await chainWorkflow(1);
  for (const id of ['VC-1', 'VC-2', 'VC-3', 'VC-5']) expect(clauses(run)[id]).toMatchObject({ status: 'MANUAL_REVIEW', evidence: expect.stringContaining('needs a human') });
  expect(clauses(run)['VC-4']).toMatchObject({ status: 'PASSED', evidence: expect.stringContaining('2222222') });

  const moved = setup();
  mocks.github.head = async () => 'f'.repeat(40);
  await chainWorkflow(1);
  expect(clauses(moved)['VC-4']).toMatchObject({ status: 'FAILED', evidence: expect.stringContaining('fffffff') });
  expect(moved.ticket().contractComplianceScore).toBe(0);
  expect(moved.bodies().at(-1)).toContain('moved after QA tested it');
  expect([moved.trace().status, approvals(moved)]).toEqual(['completed', []]);
});

it.each([
  ['the model gives no answer', null, 'The language model gave no answer', 'No code was generated.'],
  ['no file may be written', file('../x.py', 'x') + file('.env', 'x'), 'None of the files may be written', 'No code was saved.'],
])('ends as failed, with the reason, when %s', async (_name, answer, reason, event) => {
  const run = setup(answer);
  await chainWorkflow(1);
  expect(run.trace()).toMatchObject({ status: 'failed', graphState: { phase: 'failed', instruction: 'Keep it small', error: expect.stringContaining(reason) } });
  expect(run.bodies().at(-1)).toContain(reason);
  expect(run.db.rows('agentEvent').slice(-2).map(({ message }) => message)).toEqual([event, expect.stringContaining('The agent run stopped because:')]);
  expect([run.commits, approvals(run)]).toEqual([[], []]);
});

it('says so when GitHub saves nothing, and never claims that it did', async () => {
  const run = setup();
  mocks.github.commit = async () => { throw new GitHubError('not_allowed', 'The token may not do this.'); };
  await chainWorkflow(1);
  expect(run.trace()).toMatchObject({ status: 'failed', graphState: { error: 'Nothing was saved: The token may not do this.' } });
  expect(run.asked).toHaveLength(1);
});

it('goes on with the files of one developer, and rejects a ticket without any', async () => {
  const one = setup(API, 'No page is needed.');
  await chainWorkflow(1);
  expect(one.bodies()[2]).toContain('has no files in the asked form');
  expect(approvals(one)).toMatchObject([{ headSha: one.commits[0].sha }]);
  const none = setup('Use a list.', 'No page is needed.');
  await chainWorkflow(1);
  expect(none.ticket()).toMatchObject({ status: 'in_progress', qaRejectionReason: 'nothing was produced to verify' });
  expect(clauses(none)['VC-4'].status).toBe('FAILED');
});

it('counts a commit for each developer, and their shared pull request for the one who opened it', async () => {
  const run = setup();
  await chainWorkflow(1);
  const [api, page] = run.commits.map(({ sha }) => sha);
  expect(run.contributions()).toEqual([`backend_core commit:${api}`, 'backend_core pull:o/shop:4', `frontend_app commit:${page}`, `qa review:5:${page}`]);
});

it('tries a passing problem of GitHub again before it gives up', async () => {
  const run = setup();
  mocks.tries = { attempt: 1, maxAttempts: 4 };
  mocks.github.commit = async () => { throw new GitHubError('unavailable', 'GitHub returned HTTP 502', { retryAt: NOW }); };
  const { handInChainWork } = await import('./developer.js');
  run.trace().graphState = { mode: 'chain', developer: 'backend', turn: { number: 2, node: 'developer' }, answer: { text: API, attempts: 1, error: null, tokens: 1 } };
  const again = (isLastTry: boolean) => handInChainWork(mocks.deps, 1, { number: 2, node: 'developer' }, { stepId: 's', isLastTry });
  await expect(again(false)).rejects.toThrow('HTTP 502');
  expect([run.trace().status, run.bodies()]).toEqual(['running', []]);
  expect(await again(true)).toBeNull();
  expect(run.trace().status).toBe('failed');
});

it('does not reopen a ticket that a person closed meanwhile', async () => {
  const run = setup(API, BAD_PAGE);
  mocks.sleep.mockImplementation(async () => { run.ticket().status = 'done'; });
  await chainWorkflow(1);
  expect(run.ticket().status).toBe('done');
});

it('ends by itself after 20 minutes, and does nothing for a run that is over', async () => {
  const run = setup();
  mocks.sleep.mockImplementation(async () => { run.clock.now = new Date(NOW.getTime() + 20 * 60_000); });
  await chainWorkflow(1);
  expect(run.trace()).toMatchObject({ status: 'failed', graphState: { error: 'it took longer than 20 minutes' } });
  const before = run.left();
  await chainWorkflow(1);
  expect(run.left()).toEqual(before);
});

it('keeps an unexpected error out of the ticket', async () => {
  const run = setup();
  mocks.github.commit = async () => { throw new Error(SECRET); };
  await expect(chainWorkflow(1)).rejects.toThrow(SECRET);
  expect(run.trace()).toMatchObject({ status: 'failed', graphState: { error: 'an internal error in TeamFlow' } });
  expect(JSON.stringify(run.db.rows('agentEvent'))).not.toContain(SECRET);
});

it('gives the workflow ids and names only: Vercel stores what steps pass on', async () => {
  const run = setup();
  const { beginRun } = await import('../graph/turns.js');
  const { lookAtTests, startTests } = await import('../graph/qa.js');
  const { planChain } = await import('./plan.js');
  const { askChainDeveloper, handInChainWork } = await import('./developer.js');
  const { reportChainTests } = await import('./qa.js');
  const passed: unknown[] = [];
  const keep = <T>(value: T) => (passed.push(value), value);
  let turn = keep((await beginRun(mocks.deps, 1))!);
  turn = keep((await planChain(mocks.deps, 1, turn))!);
  for (const stepId of ['a', 'b']) {
    keep(await askChainDeveloper(mocks.deps, 1, turn, null));
    turn = keep((await handInChainWork(mocks.deps, 1, turn, { stepId, isLastTry: true }))!);
  }
  const pending: any = keep(await startTests(mocks.deps, 1, turn));
  keep(await lookAtTests(mocks.deps, 1, turn, pending));
  expect(run.trace().graphState.verification.steps[0].outputTail).toContain(SECRET);
  keep(await reportChainTests(mocks.deps, 1, turn, true));
  expect(passed).toEqual([
    { number: 1, node: 'lead' }, { number: 2, node: 'developer' }, null, { number: 3, node: 'developer' }, null, { number: 4, node: 'qa' },
    { status: 'waiting', projectId: 5, sha: '2'.repeat(40), startedAt: 0, filesAccepted: true, waitMs: 5 }, { status: 'decided' }, { number: 5, node: 'release' },
  ]);
});

describe('when the process stops', () => {
  beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());

  it.each([
    ['before', PAGE], ['after', PAGE], ['before', BAD_PAGE], ['after', BAD_PAGE],
  ] as const)('at any contact with the outside, %s it worked, the result is the same', async (crash, page) => {
    const usual = setup(API, page);
    await chainWorkflow(1);
    const wanted = usual.left();
    const { contacts } = usual.db;
    expect(contacts).toBeGreaterThan(30);
    for (let at = 1; at <= contacts; at += 1) {
      const run = setup(API, page);
      Object.assign(run.db, { crashAt: at, crash });
      await chainWorkflow(1).catch((error) => { if (!(error instanceof Crash)) throw error; });
      run.db.restart();
      await chainWorkflow(1);
      // The answer of the model is lost when the process stops before saving it: then it is asked again.
      expect(run.asked.length - usual.asked.length, `contact ${at}`).toBeLessThanOrEqual(1);
      expect(run.left(), `contact ${at}`).toEqual(wanted);
    }
  });

  it('two copies of the same workflow write everything once', async () => {
    const usual = setup();
    await chainWorkflow(1);
    const twice = setup();
    await Promise.all([chainWorkflow(1), chainWorkflow(1)]);
    expect(twice.left()).toEqual(usual.left());
  });
});

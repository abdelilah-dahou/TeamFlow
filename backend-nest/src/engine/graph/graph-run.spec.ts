import { Crash, FakeDatabase } from '../../../test/fake-database.js';
import { filesToWrite } from '../code/read-answer.js';
import { GitHubError } from '../github/errors.js';
import type { VerificationResult } from '../verification/result.js';
import { graphWorkflow } from '../workflows/graph.js';

const mocks = vi.hoisted(() => ({ deps: undefined as any, sleep: vi.fn(), github: undefined as any, said: [] as unknown[] }));
vi.mock('workflow', () => ({
  sleep: mocks.sleep,
  RetryableError: Error,
  // Vercel gives a step the same id each time it runs it.
  getStepMetadata: () => ({ stepId: `turn-${mocks.deps.turn()}`, attempt: 4, maxAttempts: 4 }),
}));
vi.mock('workflow/api', () => ({ start: vi.fn() }));
vi.mock('../deps.js', () => ({ engineDeps: () => mocks.deps }));
vi.mock('../github/repository.js', () => ({ openProjectRepository: async () => ({ fullName: 'o/shop' }) }));
vi.mock('../github/read.js', async (original) => ({ ...(await original<object>()), branchHead: () => mocks.github.head() }));
vi.mock('../github/commit-files.js', () => ({ commitFiles: (_repository: unknown, change: any) => mocks.github.commit(change) }));
vi.mock('../github/pull-requests.js', () => ({
  openPullRequest: (_repository: unknown, wanted: any) => mocks.github.open(wanted),
  commentOnPullRequest: (_repository: unknown, _number: number, body: string, stepId: string) => mocks.github.say(body, stepId),
}));
vi.mock('../verification/verify-commit.js', () => ({
  startVerification: (_deps: unknown, { projectId, sha }: any) => mocks.github.test(projectId, sha),
  checkVerification: (_deps: unknown, { projectId, sha }: any) => mocks.github.result(projectId, sha),
}));

const NOW = new Date('2026-01-01T12:00:00Z');
const SECRET = 'PRIVATE-TEXT';
const block = (path: string, code: string) => `FILE: ${path}\nCODE:\n${code}\n---\n`;
const GOOD = `${block('app/totals.py', 'good = 1')}${block('tests/test_totals.py', 'ok = 1')}`;
const BAD = block('app/totals.py', 'bad = 1');

const outcome = (status: VerificationResult['status']): VerificationResult => ({
  status, executor: 'github_actions', reason: status === 'passed' ? '' : `tests ${status}`, durationSeconds: 5, detailsUrl: 'https://github.com/o/shop/actions/runs/1',
  steps: [{ name: 'Build and test', conclusion: status === 'passed' ? 'success' : 'failure', durationSeconds: 5, outputTail: `${SECRET} log` }],
});

/** A run, a model that gives the next answer after each rejection, and a GitHub whose tests fail for "bad" code. */
function setup(answers: (string | null)[], ticket: object = {}) {
  const db = new FakeDatabase(
    {
      project: [{ id: 5, name: 'Shop', githubRepo: 'o/shop', organizationId: 3 }],
      task: [{ id: 7, title: 'Totals API', description: SECRET, status: 'todo', prUrl: '', qaRejected: false, qaRejectionReason: '', projectId: 5, organizationId: 3, assigneeId: null, ...ticket }],
      agentExecutionTrace: [{ id: 1, taskId: 7, kind: 'graph', sessionId: 'graph-task-7-ab', status: 'running', graphState: { mode: 'graph', phase: 'queued' }, steps: [], tokensUsed: 0, createdAt: NOW }],
      user: ['tech_lead', 'backend_core', 'frontend_app', 'qa', 'devops', 'seo'].map((agentKey, index) => ({ id: index + 10, agentKey, organizationId: 3, email: `${agentKey}@example.test`, name: agentKey })),
    },
    () => clock.now,
  );
  const clock = { now: NOW };
  const commits: { sha: string; stepId: string; files: any[]; branch: string; message: string }[] = [];
  const pulls: { number: number; url: string; title: string; body: string }[] = [];
  const said = new Map<string, string>();
  const asked: any[] = [];
  mocks.github = {
    commit: (change: any) => db.contact(() => {
      const { files, branch, message, stepId } = change;
      const written = files.map(({ path }: any) => path);
      const done = commits.find((one) => one.stepId === stepId);
      const last = commits.at(-1);
      const isSame = JSON.stringify(last?.files) === JSON.stringify(files);
      if (!done && !isSame) commits.push({ sha: `${commits.length + 1}`.repeat(40), stepId, files, branch, message });
      return { branch, sha: (done ?? commits.at(-1))!.sha, committed: Boolean(done) || !isSame, written, refused: [] };
    }),
    open: (wanted: any) => db.contact(() => {
      if (!pulls.length) pulls.push({ number: 4, url: 'https://github.com/o/shop/pull/4', ...wanted });
      return pulls[0];
    }),
    say: (body: string, stepId: string) => db.contact(() => void said.set(stepId, body)),
    head: () => db.contact(() => commits.at(-1)?.sha ?? null),
    test: (projectId: number, sha: string) => db.contact(() => ({ status: 'waiting', projectId, sha, startedAt: 0, filesAccepted: true, waitMs: 5 })),
    result: (_projectId: number, sha: string) => db.contact(() =>
      outcome(commits.find((one) => one.sha === sha)!.files.some(({ content }) => content.includes('bad')) ? 'failed' : 'passed')),
  };
  const fetch = (_url: string, init: any) => db.contact(() => {
    asked.push(JSON.parse(init.body).messages);
    const answer = answers[Math.min(trace().graphState.rejections ?? 0, answers.length - 1)];
    if (answer === null) return Response.json({ error: { message: 'no' } }, { status: 400 });
    return Response.json({ id: 'x', object: 'chat.completion', created: 1, model: 'm', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: answer } }], usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 } });
  });
  const trace = () => db.rows('agentExecutionTrace')[0];
  mocks.deps = { db: db.client, fetch, env: { OPENAI_API_KEY: 'invented' }, now: () => clock.now, turn: () => trace().graphState.turn?.number };
  const bodies = () => db.rows('comment').map(({ body }) => body as string);
  const nodes = () => trace().steps.map(({ node }: any) => node);
  /** What people can see afterwards. */
  const left = () => ({
    ticket: db.rows('task')[0], comments: bodies(), run: { ...trace(), tokensUsed: 0 }, approvals: db.rows('approvalRequest'),
    events: db.rows('agentEvent').map(({ stepKey, message }) => [stepKey, message]),
    history: db.rows('taskActivity').map(({ action, details }) => [action, details]),
    commits, pulls, said: [...said],
  });
  return { db, clock, commits, pulls, said, asked, trace, bodies, nodes, left, ticket: () => db.rows('task')[0] };
}

beforeEach(() => {
  mocks.sleep.mockReset();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

it('goes from the plan to a question about the release, with every file in one commit', async () => {
  const run = setup([GOOD]);
  await graphWorkflow(1);
  expect(run.nodes()).toEqual(['tech_lead', 'backend', 'tech_lead', 'qa', 'devops']);
  expect(run.commits).toHaveLength(1);
  expect(run.commits[0].files.map(({ path }) => path)).toEqual(['app/totals.py', 'tests/test_totals.py']);
  expect(run.commits[0].message).toBe('feat(backend): implement Totals API [ticket #7]');
  expect(run.trace()).toMatchObject({ status: 'awaiting_approval', tokensUsed: 3, finishedAt: NOW, graphState: { phase: 'awaiting_approval', approval_id: 1, pr_url: run.pulls[0].url, qa_result: 'passed' } });
  expect(run.trace().graphState).not.toHaveProperty('answer');
  expect(run.ticket()).toMatchObject({ status: 'qa', prUrl: run.pulls[0].url });
  expect(run.db.rows('approvalRequest')).toMatchObject([{ status: 'pending', headSha: run.commits[0].sha, repo: 'o/shop', traceId: 1, engine: 'graph' }]);
  expect(run.db.rows('agentEvent').at(-1)).toMatchObject({ eventType: 'blocked', senderKey: 'devops', metadata: { requires_confirmation: true, approval_id: 1 } });
  expect(run.db.rows('taskActivity').map(({ action, details }) => details.to ?? action)).toEqual(['opened_pr', 'reviewed_pr', 'in_progress', 'in_review', 'qa', 'qa_validated', 'release_gate_awaiting_approval']);
});

it('sends rejected work back to the developer who wrote it, and to review again', async () => {
  const run = setup([BAD, GOOD], { title: 'A modal', description: '' });
  await graphWorkflow(1);
  expect(run.nodes()).toEqual(['tech_lead', 'frontend', 'tech_lead', 'qa', 'frontend', 'tech_lead', 'qa', 'devops']);
  expect(run.bodies()[3]).toContain('rejection for @frontend_app');
  expect(new Set(run.commits.map(({ branch }) => branch))).toEqual(new Set(['feat/ticket-7-frontend-a-modal']));
  // Only the tested commit may be released.
  expect(run.db.rows('approvalRequest')).toMatchObject([{ headSha: run.commits[1].sha }]);
  expect(run.ticket()).toMatchObject({ status: 'qa', qaRejected: false, qaRejectionReason: '' });
});

it.each([['a usual ticket', 'Totals API', 0], ['a ticket about search engines', 'SEO of the home page', 1]])('stops after three rejections: %s', async (_name, title, extra) => {
  const run = setup([BAD], { title, description: '' });
  await graphWorkflow(1);
  expect(run.nodes().filter((node: string) => node === 'qa')).toHaveLength(3);
  expect(run.nodes().filter((node: string) => node === 'seo')).toHaveLength(extra);
  expect(run.bodies().at(-1)).toContain('QA has rejected this ticket 3 times. The swarm has stopped; a human needs to look at it.');
  expect(run.ticket()).toMatchObject({ status: 'in_progress', qaRejected: true, qaRejectionReason: 'tests failed' });
  expect(run.trace().status).toBe('completed');
  expect(run.db.rows('approvalRequest')).toEqual([]);
});

it.each([
  ['the model gives no answer', null, 'The language model gave no answer'],
  ['the answer has no files', 'Just use a list.', 'has no files in the asked form'],
  ['no file may be written', block('../x.py', 'x') + block('.env', 'x'), 'None of the files may be written'],
])('ends as failed, with the reason and an unchanged ticket, when %s', async (_name, answer, reason) => {
  const run = setup([answer]);
  await graphWorkflow(1);
  expect(run.trace()).toMatchObject({ status: 'failed', graphState: { phase: 'failed', error: expect.stringContaining(reason) } });
  expect(run.bodies().at(-1)).toContain(reason);
  expect(run.db.rows('agentEvent').slice(-2).map(({ eventType }) => eventType)).toEqual(['blocked', 'failed']);
  expect(run.ticket().status).toBe('todo');
  expect(run.commits).toEqual([]);
});

it('names the files it refused and saves the others', async () => {
  const run = setup([GOOD + block('.env', 'TOKEN=1')]);
  await graphWorkflow(1);
  expect(run.bodies()[1]).toContain('- **Not written:** `.env` (');
  expect(filesToWrite([['.env', 'x']]).refused).toHaveLength(1);
});

it('leaves the ticket to a person when nothing can be tested', async () => {
  const run = setup([GOOD]);
  mocks.github.test = () => outcome('unverified');
  await graphWorkflow(1);
  expect(run.trace().status).toBe('completed');
  expect(run.ticket()).toMatchObject({ status: 'qa', qaRejected: false });
  expect(run.bodies().at(-1)).toContain('UNVERIFIED');
});

it('asks for no release when the branch moved after the tests, or without a pull request', async () => {
  const moved = setup([GOOD]);
  mocks.github.head = async () => 'f'.repeat(40);
  await graphWorkflow(1);
  expect(moved.bodies().at(-1)).toContain('moved after QA tested it (expected 1111111, found fffffff)');
  const without = setup([GOOD]);
  mocks.github.open = async () => { throw new GitHubError('refused', 'No.'); };
  await graphWorkflow(1);
  expect(without.bodies()[1]).toContain('No pull request was opened. No.');
  expect(without.bodies().at(-1)).toContain('there is no pull request');
  for (const run of [moved, without]) expect([run.trace().status, run.db.rows('approvalRequest')]).toEqual(['completed', []]);
});

it('does not reopen a ticket that a person closed meanwhile', async () => {
  const run = setup([BAD]);
  mocks.sleep.mockImplementation(async () => { run.ticket().status = 'done'; });
  await graphWorkflow(1);
  expect(run.ticket().status).toBe('done');
});

it('ends by itself after 20 minutes, and does nothing for a run that is over', async () => {
  const run = setup([GOOD]);
  mocks.sleep.mockImplementation(async () => { run.clock.now = new Date(NOW.getTime() + 20 * 60_000); });
  await graphWorkflow(1);
  expect(run.trace()).toMatchObject({ status: 'failed', graphState: { error: 'it took longer than 20 minutes' } });
  expect(run.db.rows('agentEvent').at(-1)).toMatchObject({ eventType: 'failed', message: 'The orchestration run stopped because: it took longer than 20 minutes' });
  const before = run.left();
  await graphWorkflow(1);
  expect(run.left()).toEqual(before);
});

it('keeps an unexpected error out of the ticket', async () => {
  const run = setup([GOOD]);
  mocks.github.commit = async () => { throw new Error(SECRET); };
  await expect(graphWorkflow(1)).rejects.toThrow(SECRET);
  expect(run.trace()).toMatchObject({ status: 'failed', graphState: { error: 'an internal error in TeamFlow' } });
  expect(JSON.stringify(run.db.rows('agentEvent'))).not.toContain(SECRET);
});

it('gives the workflow ids and names only: Vercel stores what steps pass on', async () => {
  const run = setup([BAD, GOOD]);
  const seen: string[] = [];
  for (const name of ['test', 'result'] as const) {
    const real = mocks.github[name];
    mocks.github[name] = async (...args: unknown[]) => { const answer = await real(...args); if (answer.status === 'waiting') seen.push(JSON.stringify(answer)); return answer; };
  }
  const { startTests, lookAtTests } = await import('./qa.js');
  const { askDeveloper } = await import('./developer.js');
  const { beginRun } = await import('./turns.js');
  const { takeLeadTurn } = await import('./lead.js');
  const passed: unknown[] = [];
  let turn = (await beginRun(mocks.deps, 1))!;
  passed.push(turn, (turn = (await takeLeadTurn(mocks.deps, 1, turn))!));
  passed.push(await askDeveloper(mocks.deps, 1, turn, null));
  expect(run.trace().graphState.answer.text).toContain('bad');
  const { handInWork } = await import('./developer.js');
  passed.push((turn = (await handInWork(mocks.deps, 1, turn, { stepId: 's', isLastTry: true }))!));
  passed.push((turn = (await takeLeadTurn(mocks.deps, 1, turn))!));
  const pending: any = await startTests(mocks.deps, 1, turn);
  passed.push(pending, await lookAtTests(mocks.deps, 1, turn, pending));
  expect(run.trace().graphState.verification.steps[0].outputTail).toContain(SECRET);
  expect(passed).toEqual([
    { number: 1, node: 'lead' }, { number: 2, node: 'developer' }, null, { number: 3, node: 'lead' }, { number: 4, node: 'qa' },
    { status: 'waiting', projectId: 5, sha: '1'.repeat(40), startedAt: 0, filesAccepted: true, waitMs: 5 }, { status: 'decided' },
  ]);
  expect(seen).toHaveLength(1);
});

describe('when the process stops', () => {
  /** Runs until the crash, starts again, and gives what is left. */
  async function withCrash(answers: string[], crashAt: number, crash: 'before' | 'after') {
    const run = setup(answers);
    Object.assign(run.db, { crashAt, crash });
    await graphWorkflow(1).catch((error) => { if (!(error instanceof Crash)) throw error; });
    run.db.restart();
    await graphWorkflow(1);
    return run;
  }

  it.each(['before', 'after'] as const)('at any contact with the outside, %s it worked, the result is the same', async (crash) => {
    const answers = [BAD, GOOD];
    const usual = setup(answers);
    await graphWorkflow(1);
    const wanted = usual.left();
    const contacts = usual.db.contacts;
    expect(contacts).toBeGreaterThan(50);
    for (let at = 1; at <= contacts; at += 1) {
      const run = await withCrash(answers, at, crash);
      // The answer of the model is lost when the process stops before saving it: then it is asked again.
      expect(run.asked.length - usual.asked.length, `contact ${at}`).toBeLessThanOrEqual(1);
      expect(run.left(), `contact ${at}`).toEqual(wanted);
    }
  });

  it('two copies of the same workflow write everything once', async () => {
    const usual = setup([GOOD]);
    await graphWorkflow(1);
    const twice = setup([GOOD]);
    await Promise.all([graphWorkflow(1), graphWorkflow(1)]);
    expect(twice.left()).toEqual(usual.left());
  });
});

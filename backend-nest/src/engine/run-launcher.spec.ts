import { HookConflictError } from 'workflow/errors';
import { failStaleRuns, launchRun, startOnce } from './run-launcher.js';
import { limitKey } from '../rate-limit/rate-limits.js';
import { RUN_WORKFLOWS } from './workflows/index.js';

const { start } = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('workflow/api', () => ({ start }));

const NOW = new Date('2026-01-01T12:00:00Z');
const linked = { id: 11, organizationId: 3, project: { githubRepo: 'acme/shop' }, assignee: null };

function setup(ticket: unknown = linked) {
  const agentExecutionTrace = {
    create: vi.fn(async ({ data }: any) => ({ id: 20, ...data })),
    update: vi.fn(async ({ data }: any) => ({ id: 20, ...data })),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    findMany: vi.fn().mockResolvedValue([]),
    findFirst: vi.fn().mockResolvedValue(null),
    count: vi.fn().mockResolvedValue(0),
  };
  const db: any = { task: { findUnique: vi.fn().mockResolvedValue(ticket) }, agentExecutionTrace, $executeRaw: vi.fn() };
  const day = { hits: 1, plans: [] as { key: string }[] };
  db.$queryRaw = vi.fn(async () => [{ hits: day.hits, wait: 7201 }]);
  db.rateLimitBucket = { findMany: vi.fn(async () => day.plans) };
  db.$transaction = (work: any) => work(db);
  return { day, runs: agentExecutionTrace, deps: { db, env: { AI_ACCESS_MODE: 'all' }, fetch, now: () => NOW } as any };
}

const realGraph = RUN_WORKFLOWS.graph;
const graph = vi.fn();
RUN_WORKFLOWS.prompt = graph;
beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'launcher-test-'.repeat(3));
  RUN_WORKFLOWS.graph = graph;
  start.mockReset().mockResolvedValue({ runId: 'wrun_1' });
});
afterEach(() => {
  vi.unstubAllEnvs();
  RUN_WORKFLOWS.graph = realGraph;
});

it('records the run, then starts its workflow with the row id only', async () => {
  const { deps, runs } = setup();
  const { trace, alreadyRunning } = await launchRun(deps, { taskId: 11, kind: 'graph' });
  expect(runs.create.mock.calls[0][0].data).toMatchObject({ taskId: 11, kind: 'graph' });
  expect(start).toHaveBeenCalledWith(graph, [20], { hook: { token: 'run:20' } });
  expect(trace.workflowRunId).toBe('wrun_1');
  expect(alreadyRunning).toBe(false);
});

it.each(['seen before', 'refused by the database'])('returns the running run of the ticket: %s', async (how) => {
  const { deps, runs } = setup();
  const running = { id: 19, status: 'running' };
  if (how === 'seen before') runs.findFirst.mockResolvedValue(running);
  else {
    runs.create.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));
    runs.findFirst.mockResolvedValueOnce(null).mockResolvedValue(running);
  }
  // Also when all places are taken: this one has its place already.
  runs.count.mockResolvedValue(how === 'seen before' ? 99 : 0);
  expect(await launchRun(deps, { taskId: 11, kind: 'graph' })).toEqual({ trace: running, alreadyRunning: true });
  expect(start).not.toHaveBeenCalled();
});

describe('the limits', () => {
  const launch = (counts: { workspace: number; platform: number }, env = {}, kind: 'graph' | 'prompt' | 'custom' = 'graph') => {
    const { deps, runs } = setup();
    Object.assign(deps.env, env);
    runs.count.mockImplementation(async ({ where }: any) => (where.task ? counts.workspace : counts.platform));
    return { runs, deps, run: launchRun(deps, { taskId: 11, kind }) };
  };

  it.each([
    ['a third run in a workspace', { workspace: 2, platform: 19 }, {}],
    ['more, when the settings say so', { workspace: 7, platform: 30 }, { AGENT_MAX_RUNS_PER_WORKSPACE: '8', AGENT_MAX_RUNS: '31' }],
  ])('allow %s', async (_name, counts, env) => {
    expect((await launch(counts, env).run).alreadyRunning).toBe(false);
  });

  it.each([
    ['a fourth run in a workspace', { workspace: 3, platform: 3 }, {}, 'This workspace already has 3'],
    ['a run beyond the limit of the platform', { workspace: 0, platform: 20 }, {}, 'All places for agent runs are taken'],
    ['a second one when one is allowed', { workspace: 1, platform: 1 }, { AGENT_MAX_RUNS_PER_WORKSPACE: '1' }, 'already has 1'],
    ['a fourth one when the setting is no number', { workspace: 3, platform: 3 }, { AGENT_MAX_RUNS_PER_WORKSPACE: 'many' }, 'already has 3'],
  ])('refuse %s, and record nothing', async (_name, counts, env, text) => {
    for (const kind of ['graph', 'prompt', 'custom'] as const) {
      const { run, runs } = launch(counts, env, kind);
      await expect(run).rejects.toMatchObject({ reason: 'too_many_runs', message: expect.stringContaining(text) });
      expect(runs.create).not.toHaveBeenCalled();
    }
    expect(start).not.toHaveBeenCalled();
  });

  it.each([
    [50, {}, false], [51, {}, true], [5, { AGENT_MAX_RUNS_PER_DAY: '4' }, true], [51, { AGENT_MAX_RUNS_PER_DAY: 'none' }, true], [90, { AGENT_MAX_RUNS_PER_DAY: '90' }, false],
  ])('start number %i of a day with %j: refused is %s', async (hits, env, refused) => {
    const { deps, runs, day } = setup();
    Object.assign(deps.env, env);
    day.hits = hits;
    const run = launchRun(deps, { taskId: 11, kind: 'custom' });
    if (refused) await expect(run).rejects.toMatchObject({ reason: 'too_many_runs', message: expect.stringMatching(/within a day.*in 3 hours/) });
    else await run;
    expect(runs.create).toHaveBeenCalledTimes(refused ? 0 : 1);
  });

  it('do not count a start that another limit refused', async () => {
    const { run, deps } = launch({ workspace: 3, platform: 3 });
    await expect(run).rejects.toThrow('already has 3');
    expect(deps.db.$queryRaw).not.toHaveBeenCalled();
  });

  it('give a plan at work in the workspace one of its places', async () => {
    const { deps, runs, day } = setup();
    deps.env.AGENT_MAX_RUNS_PER_WORKSPACE = '1';
    day.plans = [{ key: limitKey({ name: 'agent-plan' }, '4') }];
    await launchRun(deps, { taskId: 11, kind: 'graph' });
    day.plans = [{ key: limitKey({ name: 'agent-plan' }, '3') }];
    await expect(launchRun(deps, { taskId: 11, kind: 'graph' })).rejects.toThrow('already has 1');
    expect(runs.create).toHaveBeenCalledTimes(1);
  });

  it('count only one start at a time, after giving up on dead runs of every ticket', async () => {
    const { run, deps, runs } = launch({ workspace: 0, platform: 0 });
    await run;
    expect(runs.findMany.mock.calls[0][0].where).toEqual({ status: 'running', createdAt: { lt: new Date('2026-01-01T11:40:00Z') } });
    const order = [runs.findMany, deps.db.$executeRaw, runs.count, runs.create].map((call) => call.mock.invocationCallOrder[0]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});

it('starts no answer to a comment next to anything that runs on the ticket, and asks inside the lock', async () => {
  const { deps, runs } = setup();
  const answer = { id: 19, kind: 'prompt', status: 'running' };
  runs.findFirst.mockImplementation(async ({ where }: any) => (where.kind ? null : answer));
  expect(await launchRun(deps, { taskId: 11, kind: 'prompt' })).toEqual({ trace: answer, alreadyRunning: true });
  expect(deps.db.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(runs.findFirst.mock.invocationCallOrder[0]);
  expect(runs.create).not.toHaveBeenCalled();
  // A run does start next to an answer, as before.
  expect((await launchRun(deps, { taskId: 11, kind: 'graph' })).alreadyRunning).toBe(false);
});

it('asks whether the workspace may use the AI keys, before anything is recorded', async () => {
  const { deps, runs } = setup();
  deps.env.AI_ACCESS_MODE = 'approved';
  const findUnique = vi.fn(async (): Promise<object | null> => ({ aiAllowed: false }));
  deps.db.organization = { findUnique };
  for (const kind of ['graph', 'chain', 'custom', 'prompt'] as const) {
    await expect(launchRun(deps, { taskId: 11, kind })).rejects.toMatchObject({ reason: 'no_ai_access', message: expect.stringContaining('not switched on for this workspace') });
  }
  expect(findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 3 } }));
  findUnique.mockResolvedValue(null);
  await expect(launchRun(deps, { taskId: 11, kind: 'graph' })).rejects.toMatchObject({ reason: 'no_ai_access' });
  expect(runs.create).not.toHaveBeenCalled();
  findUnique.mockResolvedValue({ aiAllowed: true });
  expect((await launchRun(deps, { taskId: 11, kind: 'graph' })).alreadyRunning).toBe(false);
});

it('records nothing for a kind that is not available, switched off, or lacks a repository', async () => {
  const { deps, runs } = setup({ ...linked, project: { githubRepo: '' } });
  await expect(launchRun(deps, { taskId: 11, kind: 'release' })).rejects.toMatchObject({ reason: 'not_available' });
  await expect(launchRun(deps, { taskId: 11, kind: 'graph' })).rejects.toMatchObject({ reason: 'no_repository' });
  deps.env.AGENT_RUNS_ENABLED = 'false';
  await expect(launchRun(deps, { taskId: 11, kind: 'graph' })).rejects.toMatchObject({ reason: 'not_available' });
  expect(runs.create).not.toHaveBeenCalled();
});

it('marks the run as failed when its workflow cannot start', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const { deps, runs } = setup();
  const key = `ghp_${'a1'.repeat(18)}`;
  runs.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 20, graphState: { mode: 'graph' } }]);
  const request = { headers: { authorization: 'invented-credential' }, body: 'PRIVATE-TEXT' };
  start.mockRejectedValue(Object.assign(new Error(`offline, token ${key}`), { request }));
  await expect(launchRun(deps, { taskId: 11, kind: 'graph' })).rejects.toMatchObject({ reason: 'start_failed' });
  expect(runs.updateMany).toHaveBeenCalledWith({
    where: { id: 20, status: 'running' },
    data: { status: 'failed', finishedAt: NOW, graphState: { mode: 'graph', phase: 'start_failed' } },
  });
  // One text. The error itself holds the request that failed.
  expect(log.mock.calls).toEqual([[expect.stringMatching(/^Run 20 could not be started\. Error: offline, token \*{3}TOKEN\*{3}\n +at /)]]);
  expect(log.mock.calls[0][0]).not.toMatch(/invented-credential|PRIVATE-TEXT/);
  log.mockRestore();
});

it('gives the running workflow when the same key is started twice', async () => {
  start.mockRejectedValue(new HookConflictError('key', 'wrun_first'));
  expect(await startOnce(graph, [], 'key')).toBe('wrun_first');
  start.mockRejectedValue(new Error('offline'));
  await expect(startOnce(graph, [], 'key')).rejects.toThrow('offline');
});

it('only gives up on runs older than 20 minutes', async () => {
  const { deps, runs } = setup();
  await failStaleRuns(deps);
  expect(runs.findMany).toHaveBeenCalledWith({
    where: { createdAt: { lt: new Date('2026-01-01T11:40:00Z') }, status: 'running' },
  });
});

import { RUN_WORKFLOWS } from '../engine/workflows/index.js';
import { fakeLimits } from '../../test/fake-limits.js';
import { runAgain } from './run-again.js';

const { start } = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('workflow/api', () => ({ start }));

const NOW = new Date('2026-01-01T12:00:00Z');

/** One failed run on ticket 11, its row in the list, and nothing else running. */
function setup(run: object | null, failure: object = {}) {
  const row = { id: 5, traceId: 20, taskName: 'graph', status: 'pending', retryCount: 0, exceptionMessage: 'broken', ...failure };
  const failed = run && { id: 20, taskId: 11, kind: 'graph', graphState: {}, steps: [], ...run };
  const runs = {
    findUnique: vi.fn(async () => failed),
    findFirst: vi.fn(async (): Promise<object | null> => null),
    findMany: vi.fn(async () => []),
    create: vi.fn(async ({ data }: any) => ({ id: 21, ...data })),
    update: vi.fn(async ({ data }: any) => ({ id: 21, ...data })),
    updateMany: vi.fn(async () => ({ count: 1 })),
    count: vi.fn(async () => 0),
  };
  const list = {
    updateMany: vi.fn(async ({ where, data }: any) => {
      if (row.status !== where.status) return { count: 0 };
      Object.assign(row, data);
      return { count: 1 };
    }),
    update: vi.fn(async ({ data: { retryCount, ...data } }: any) => Object.assign(row, data, retryCount && { retryCount: row.retryCount + 1 })),
  };
  const ticket = { id: 11, organizationId: 3, project: { githubRepo: 'acme/shop', organizationId: 3 }, assignee: null };
  const db: any = { agentExecutionTrace: runs, deadLetter: list, task: { findUnique: async () => ticket }, $executeRaw: async () => 1 };
  const limits = fakeLimits();
  Object.assign(db, { $queryRaw: limits.countHit, rateLimitBucket: limits.rateLimitBucket });
  db.$transaction = (work: any) => work(db);
  const deps = { db, env: { AI_ACCESS_MODE: 'all' }, fetch, now: () => NOW } as any;
  return { row, runs, again: () => runAgain(deps, row as any), created: () => runs.create.mock.calls[0]?.[0].data };
}

const workflow = vi.fn();
const before = { ...RUN_WORKFLOWS };
beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'limits-test-'.repeat(4));
  Object.assign(RUN_WORKFLOWS, { graph: workflow, chain: workflow, custom: workflow, prompt: workflow });
  start.mockReset().mockResolvedValue({ runId: 'wrun_2' });
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const kind of Object.keys(RUN_WORKFLOWS)) delete RUN_WORKFLOWS[kind as keyof typeof RUN_WORKFLOWS];
  Object.assign(RUN_WORKFLOWS, before);
});

it('starts the same kind of run on the same ticket and settles the failure', async () => {
  const { again, created, row } = setup({ kind: 'custom', graphState: { custom_agent_id: 4, agents: ['custom-carl'], error: 'x', phase: 'failed' } });
  expect(await again()).toBe('wrun_2');
  expect(created()).toMatchObject({ taskId: 11, kind: 'custom' });
  expect(created().graphState).toEqual({ custom_agent_id: 4, agents: ['custom-carl'], mode: 'custom', phase: 'queued' });
  expect(row).toMatchObject({ status: 'replayed', retryCount: 1, lastReplayedAt: NOW });
});

it('starts a chain again with its instruction, and without the results of the old one', async () => {
  const graphState = { mode: 'chain', phase: 'failed', instruction: 'Keep it small', branch: 'feat/x', head_sha: 'a', approval_id: 3, error: 'x' };
  const { again, created } = setup({ kind: 'chain', graphState });
  await again();
  expect(created().graphState).toEqual({ instruction: 'Keep it small', mode: 'chain', phase: 'queued' });
});

it('asks only the agents that had not answered, and never deploys again for the comment', async () => {
  const graphState = { prompt: '@pm @qa deploy to staging', agents: ['pm', 'qa'], responses: 1, askedBy: 9 };
  const { again, created } = setup({ kind: 'prompt', graphState, steps: [{ node: 'pm' }] });
  await again();
  expect(created().graphState).toMatchObject({ prompt: graphState.prompt, agents: ['qa'], askedBy: 0, answered: 0 });
});

it('asks every agent again when none had an answer', async () => {
  const { again, created } = setup({ kind: 'prompt', graphState: { prompt: '@pm', agents: ['pm'], responses: 0 }, steps: [{ node: 'pm' }] });
  await again();
  expect(created().graphState.agents).toEqual(['pm']);
});

it('starts one run for two clicks', async () => {
  const { again, runs } = setup({});
  const results = await Promise.allSettled([again(), again()]);
  expect(results.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
  expect(runs.create).toHaveBeenCalledOnce();
});

it.each([
  ['the ticket is gone', null, 'deleted'],
  ['it was a release', { kind: 'release' }, 'approval'],
  ['this kind cannot run now', { kind: 'chain' }, 'not available'],
])('keeps the failure pending when %s', async (_, run, message) => {
  delete RUN_WORKFLOWS.chain;
  const { again, row, runs } = setup(run);
  await expect(again()).rejects.toThrow(message);
  expect(row).toMatchObject({ status: 'pending', retryCount: 0 });
  expect(runs.create).not.toHaveBeenCalled();
});

it('leaves a ticket alone that agents are working on', async () => {
  const { again, row, runs } = setup({});
  runs.findFirst.mockResolvedValue({ id: 30 });
  await expect(again()).rejects.toThrow('working on this ticket');
  expect(row.status).toBe('pending');
});

it('repeats a test failure without a ticket', async () => {
  const { again, runs } = setup(null, { taskName: 'test-failure', traceId: null });
  expect(await again()).toBe('wrun_2');
  expect(start.mock.calls[0][1]).toEqual(['broken']);
  expect(runs.create).not.toHaveBeenCalled();
});

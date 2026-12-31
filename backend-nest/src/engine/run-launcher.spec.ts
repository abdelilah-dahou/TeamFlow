import { HookConflictError } from 'workflow/errors';
import { failStaleRuns, launchRun, startOnce } from './run-launcher.js';
import { RUN_WORKFLOWS } from './workflows/index.js';

const { start } = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('workflow/api', () => ({ start }));

const NOW = new Date('2026-01-01T12:00:00Z');
const linked = { id: 11, project: { githubRepo: 'acme/shop' }, assignee: null };

function setup(ticket: unknown = linked) {
  const agentExecutionTrace = {
    create: vi.fn(async ({ data }: any) => ({ id: 20, ...data })),
    update: vi.fn(async ({ data }: any) => ({ id: 20, ...data })),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    findMany: vi.fn().mockResolvedValue([]),
    findFirst: vi.fn().mockResolvedValue({ id: 19, status: 'running' }),
  };
  const db = { task: { findUnique: vi.fn().mockResolvedValue(ticket) }, agentExecutionTrace };
  return { runs: agentExecutionTrace, deps: { db, env: {}, fetch, now: () => NOW } as any };
}

const graph = vi.fn();
beforeEach(() => {
  RUN_WORKFLOWS.graph = graph;
  start.mockReset().mockResolvedValue({ runId: 'wrun_1' });
});
afterEach(() => delete RUN_WORKFLOWS.graph);

it('records the run, then starts its workflow with the row id only', async () => {
  const { deps, runs } = setup();
  const { trace, alreadyRunning } = await launchRun(deps, { taskId: 11, kind: 'graph' });
  expect(runs.create.mock.calls[0][0].data).toMatchObject({ taskId: 11, kind: 'graph' });
  expect(start).toHaveBeenCalledWith(graph, [20], { hook: { token: 'run:20' } });
  expect(trace.workflowRunId).toBe('wrun_1');
  expect(alreadyRunning).toBe(false);
});

it('returns the running run when the database refuses a second one', async () => {
  const { deps, runs } = setup();
  runs.create.mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));
  expect(await launchRun(deps, { taskId: 11, kind: 'graph' })).toEqual({
    trace: { id: 19, status: 'running' },
    alreadyRunning: true,
  });
  expect(start).not.toHaveBeenCalled();
});

it('records nothing for a kind that is not available, switched off, or lacks a repository', async () => {
  const { deps, runs } = setup({ ...linked, project: { githubRepo: '' } });
  await expect(launchRun(deps, { taskId: 11, kind: 'chain' })).rejects.toMatchObject({ reason: 'not_available' });
  await expect(launchRun(deps, { taskId: 11, kind: 'graph' })).rejects.toMatchObject({ reason: 'no_repository' });
  deps.env.AGENT_RUNS_ENABLED = 'false';
  await expect(launchRun(deps, { taskId: 11, kind: 'graph' })).rejects.toMatchObject({ reason: 'not_available' });
  expect(runs.create).not.toHaveBeenCalled();
});

it('marks the run as failed when its workflow cannot start', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { deps, runs } = setup();
  runs.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 20, graphState: { mode: 'graph' } }]);
  start.mockRejectedValue(new Error('offline'));
  await expect(launchRun(deps, { taskId: 11, kind: 'graph' })).rejects.toMatchObject({ reason: 'start_failed' });
  expect(runs.updateMany).toHaveBeenCalledWith({
    where: { id: 20, status: 'running' },
    data: { status: 'failed', finishedAt: NOW, graphState: { mode: 'graph', phase: 'start_failed' } },
  });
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

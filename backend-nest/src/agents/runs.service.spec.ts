import { launchRun, RunRefusedError } from '../engine/run-launcher.js';
import { AgentRunsService } from './runs.service.js';

const { start } = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('workflow/api', () => ({ start }));
// The real launcher, unless a test puts an answer in its place.
vi.mock('../engine/run-launcher.js', async (original) => {
  const real = await original<typeof import('../engine/run-launcher.js')>();
  return { ...real, launchRun: vi.fn(real.launchRun) };
});

const user = { id: 7, organizationId: 3, role: 'tech_lead' };
function setup() {
  const prisma = {
    task: {
      findFirst: vi.fn().mockResolvedValue({
        id: 11,
        organizationId: 3,
        project: { githubRepo: 'acme/shop' },
        assignee: null,
      }),
    },
    agentEvent: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn() },
    agentExecutionTrace: {
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn(),
    },
  };
  const http = { axiosRef: { post: vi.fn(), get: vi.fn() } };
  return {
    prisma,
    http,
    service: new AgentRunsService(prisma as any, http as any),
  };
}
const NO_MODEL = { detail: expect.stringContaining('No language model is configured') };
const agentSeat = (agent = {}, seat = {}) => ({
  agentKey: 'custom-nora', name: 'Nora', isActive: true, organizationId: 3, customAgent: { id: 4, canWriteCode: false, ...agent }, ...seat,
});
beforeEach(() => {
  for (const name of ['GEMINI_API_KEY', 'OPENAI_API_KEY', 'OLLAMA_BASE_URL', 'LLM_FIXTURE_DIR']) vi.stubEnv(name, '');
  vi.stubEnv('PYTHON_AI_JWT_SECRET', 'c'.repeat(48));
  vi.stubEnv('PYTHON_AI_SERVICE_URL', 'https://ai.example');
});
afterEach(() => vi.unstubAllEnvs());

it('rejects users without a tenant before querying traces', async () => {
  const { service, prisma } = setup();
  await expect(service.getTraces({ id: 7 })).rejects.toThrow('organization');
  expect(prisma.agentExecutionTrace.findMany).not.toHaveBeenCalled();
});
it('rejects nonprivileged dispatches', async () => {
  const { service, http } = setup();
  await expect(
    service.dispatch(11, { ...user, role: 'member' }),
  ).rejects.toThrow('Only Tech Lead');
  expect(http.axiosRef.post).not.toHaveBeenCalled();
});

it('requires a task in the caller organization', async () => {
  const { service, prisma, http } = setup();
  prisma.task.findFirst.mockResolvedValue(null as any);
  await expect(service.dispatch(11, user)).rejects.toThrow('not found');
  expect(prisma.task.findFirst).toHaveBeenCalledWith(
    expect.objectContaining({ where: { id: 11, organizationId: 3 } }),
  );
  expect(http.axiosRef.post).not.toHaveBeenCalled();
});

it('fetches task traces scoped to organization or 404s', async () => {
  const { service, prisma } = setup();
  await expect(service.getTracesForTask(999, { id: 7 })).rejects.toThrow('organization');

  prisma.task.findFirst.mockResolvedValue(null as any);
  await expect(service.getTracesForTask(999, user)).rejects.toThrow('not found');

  prisma.task.findFirst.mockResolvedValue({ id: 11, organizationId: 3 } as any);
  prisma.agentExecutionTrace.findMany.mockResolvedValue([
    {
      id: 42,
      taskId: 11,
      sessionId: 'sess-1',
      status: 'completed',
      graphState: {},
      steps: [],
      tokensUsed: 100,
      costUsd: { toNumber: () => 0.05 },
      durationSeconds: 12.5,
      createdAt: new Date('2026-09-06T12:00:00Z'),
      finishedAt: new Date('2026-09-06T12:01:00Z'),
      task: { title: 'Ticket 11', projectId: 5, project: { name: 'Demo Proj' } },
    },
  ] as any);

  const traces = await service.getTracesForTask(11, user);
  expect(traces).toHaveLength(1);
  expect(traces[0]).toMatchObject({
    id: 42,
    task: 11,
    task_title: 'Ticket 11',
    project_id: 5,
    project_name: 'Demo Proj',
    status: 'completed',
  });
});

it('executes swarm chain with privileged user and forwarded instruction', async () => {
  const { service, http } = setup();
  await expect(
    service.executeSwarmChain(11, 'Build feature', { ...user, role: 'member' }),
  ).rejects.toThrow('Only Tech Lead');

  const data = { message: 'Swarm chain queued', task_id: 11, task_status: 'in_progress', trace: { id: 30 } };
  http.axiosRef.post.mockResolvedValue({ status: 202, data });

  const res = await service.executeSwarmChain(11, 'Build feature', user);
  expect(res).toEqual(data);
  expect(http.axiosRef.post).toHaveBeenCalledWith(
    expect.stringContaining('/api/agents/swarm-chain/11/'),
    { instruction: 'Build feature' },
    expect.anything(),
  );
});

describe('a ticket for the graph', () => {
  const graphSetup = () => {
    const made = setup();
    made.prisma.task.findFirst.mockResolvedValue({ id: 11, status: 'todo', project: { githubRepo: 'acme/shop' }, assignee: null } as any);
    Object.assign(made.prisma.agentExecutionTrace, {
      findUniqueOrThrow: async () => ({
        id: 20, taskId: 11, sessionId: 'graph-task-11-ab', status: 'running', graphState: {}, steps: [], tokensUsed: 0,
        costUsd: { toNumber: () => 0 }, durationSeconds: 0, createdAt: new Date(), finishedAt: null,
        task: { title: 'Totals', projectId: 5, project: { name: 'Shop' }, status: 'todo' },
      }),
    });
    return made;
  };

  it('starts here, never in the Python service', async () => {
    const { service, http } = graphSetup();
    vi.mocked(launchRun).mockResolvedValueOnce({ trace: { id: 20 }, alreadyRunning: false } as any);
    expect(await service.dispatch(11, user)).toMatchObject({
      message: 'Multi-agent swarm queued.', task_status: 'todo', trace: { id: 20, task: 11, status: 'running', project_name: 'Shop' },
    });
    expect(launchRun).toHaveBeenCalledWith(expect.anything(), { taskId: 11, kind: 'graph' });
    expect(http.axiosRef.post).not.toHaveBeenCalled();
  });

  it.each([
    ['no_ticket', 404], ['no_repository', 400], ['too_many_runs', 429], ['not_available', 503], ['start_failed', 503],
  ] as const)('says why it does not start: %s', async (reason, status) => {
    vi.mocked(launchRun).mockRejectedValueOnce(new RunRefusedError(reason, 'Because.'));
    await expect(graphSetup().service.dispatch(11, user)).rejects.toMatchObject({ status, response: { detail: 'Because.' } });
  });
});

it('refuses code-writing agents in a project without a GitHub repository', async () => {
  const { service, prisma, http } = setup();
  const ticket = (canWriteCode?: boolean) =>
    prisma.task.findFirst.mockResolvedValue({
      id: 11,
      organizationId: 3,
      project: { githubRepo: '' },
      assignee: canWriteCode === undefined ? null : agentSeat({ canWriteCode }),
    } as any);
  const refusal = { status: 400, response: { detail: expect.stringContaining('GitHub repository') } };

  ticket();
  await expect(service.dispatch(11, user)).rejects.toMatchObject(refusal);
  await expect(service.executeSwarmChain(11, '', user)).rejects.toMatchObject(refusal);
  ticket(true);
  await expect(service.dispatch(11, user)).rejects.toMatchObject(refusal);
  ticket(false);
  await expect(service.dispatch(11, user)).rejects.toMatchObject({ status: 503, response: NO_MODEL });
  expect(http.axiosRef.post).not.toHaveBeenCalled();
});

describe('a ticket of a custom agent', () => {
  const run = {
    id: 20, taskId: 11, sessionId: 'custom-task-11-ab', status: 'running', graphState: {}, steps: [], tokensUsed: 0,
    costUsd: { toNumber: () => 0 }, durationSeconds: 0, createdAt: new Date(), finishedAt: null,
  };
  function customTicket(assignee: unknown = agentSeat()) {
    const { service, prisma, http } = setup();
    const ticket = { id: 11, projectId: 5, organizationId: 3, project: { githubRepo: '', organizationId: 3 }, assignee };
    prisma.task.findFirst.mockResolvedValue(ticket as any);
    const createMany = vi.fn();
    const create = vi.fn().mockResolvedValue(run);
    Object.assign(prisma.task, { findUnique: async () => ticket, findUniqueOrThrow: async () => ticket });
    Object.assign(prisma.agentEvent, { createMany, findUniqueOrThrow: async () => ({ id: 1 }) });
    const count = vi.fn().mockResolvedValue(0);
    Object.assign(prisma, { $transaction: (work: any) => work(prisma), $executeRaw: async () => 1 });
    Object.assign(prisma.agentExecutionTrace, {
      create, count, findFirst: async () => null, update: async () => run, updateMany: async () => ({ count: 1 }),
      findUniqueOrThrow: async () => ({ ...run, task: { title: 'Notes', projectId: 5, project: { name: 'Shop' }, status: 'todo' } }),
    });
    return { service, http, create, createMany, count };
  }
  beforeEach(() => {
    vi.stubEnv('OPENAI_API_KEY', 'invented');
    start.mockReset().mockResolvedValue({ runId: 'wrun_1' });
  });

  it('is announced and started here, never by the Python service', async () => {
    const { service, http, create, createMany } = customTicket();
    expect(await service.dispatch(11, user)).toMatchObject({
      message: 'Nora queued.', task_status: 'todo', trace: { id: 20, task: 11, task_title: 'Notes', project_name: 'Shop' },
    });
    expect(create.mock.calls[0][0].data).toMatchObject({
      kind: 'custom', graphState: { custom_agent_id: 4, agents: ['custom-nora'], mode: 'custom', phase: 'queued' },
    });
    expect(createMany.mock.calls[0][0].data).toMatchObject({
      eventType: 'queued', message: 'The ticket is queued for Nora.', currentWork: 'Waiting for worker capacity',
    });
    expect(createMany.mock.invocationCallOrder[0]).toBeLessThan(start.mock.invocationCallOrder[0]);
    expect(start.mock.calls[0][1]).toEqual([20]);
    expect(http.axiosRef.post).not.toHaveBeenCalled();
  });

  it('is refused with a reason when it cannot start', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const refused = async (assignee: unknown, status: number, detail: string) => {
      const { service, create } = customTicket(assignee);
      await expect(service.dispatch(11, user)).rejects.toMatchObject({ status, response: { detail } });
      expect(create).not.toHaveBeenCalled();
    };
    await refused(agentSeat({}, { isActive: false }), 400, 'Nora is turned off.');
    await refused(agentSeat({}, { organizationId: 9 }), 400, "This ticket's agent is not set up in this workspace.");
    vi.stubEnv('AGENT_RUNS_ENABLED', 'false');
    await refused(agentSeat(), 503, 'Agent runs are not available right now.');
    vi.stubEnv('AGENT_RUNS_ENABLED', '');
    const full = customTicket();
    full.count.mockResolvedValue(3);
    await expect(full.service.dispatch(11, user)).rejects.toMatchObject({
      status: 429, response: { detail: expect.stringContaining('already has 3 agent run(s) at work') },
    });
    expect(full.create).not.toHaveBeenCalled();
    start.mockRejectedValue(new Error('offline'));
    await expect(customTicket().service.dispatch(11, user)).rejects.toMatchObject({ status: 503 });
  });
});

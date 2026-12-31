import { JwtService } from '@nestjs/jwt';
import { AgentRunsService } from './runs.service.js';

const { launchRun } = vi.hoisted(() => ({ launchRun: vi.fn() }));
vi.mock('../engine/run-launcher.js', async (original) => ({ ...(await original<object>()), launchRun }));

const user = { id: 7, organizationId: 3, role: 'tech_lead' };
function setup() {
  const prisma = {
    task: {
      findFirst: vi.fn().mockResolvedValue({
        id: 11,
        organizationId: 3,
        project: { githubRepo: 'acme/shop' },
        // The one kind of ticket that still goes to Python.
        assignee: { customAgent: { canWriteCode: true } },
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
beforeEach(() => {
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

it('authenticates as the caller and returns the real queued response', async () => {
  const { service, http } = setup();
  const data = { trace: { id: 20, status: 'queued' }, task_status: 'todo' };
  http.axiosRef.post.mockResolvedValue({ status: 202, data });
  expect(await service.dispatch(11, user)).toEqual(data);
  const options = http.axiosRef.post.mock.calls[0][2];
  const token = new JwtService().verify(
    options.headers.Authorization.slice(7),
    { secret: process.env.PYTHON_AI_JWT_SECRET },
  );
  expect(token).toMatchObject({ user_id: 7, token_type: 'access' });
  expect(token.jti).toBeTruthy();
  expect(token.exp - token.iat).toBe(60);
});

it.each([401, 403, 404, 500, 503, undefined])(
  'does not create fictional work after upstream failure %s',
  async (status) => {
    const { service, http, prisma } = setup();
    http.axiosRef.post.mockRejectedValue({ response: { status } });
    await expect(service.dispatch(11, user)).rejects.toThrow();
    expect(http.axiosRef.post).toHaveBeenCalledOnce();
    expect(prisma.agentEvent.create).not.toHaveBeenCalled();
    expect(prisma.agentExecutionTrace.create).not.toHaveBeenCalled();
  },
);

it.each([
  [503, 'No language model is configured.'],
  [400, ['Notes is turned off.']],
])('explains why Django refused the dispatch (%s)', async (status, detail) => {
  const { service, http } = setup();
  http.axiosRef.post.mockRejectedValue({ response: { status, data: { detail } } });
  await expect(service.dispatch(11, user)).rejects.toMatchObject({
    status,
    response: { detail: [detail].flat()[0] },
  });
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
        task: { title: 'Totals', projectId: 5, project: { name: 'Shop' } },
      }),
    });
    return made;
  };

  it('starts here, never in the Python service', async () => {
    const { service, http } = graphSetup();
    launchRun.mockResolvedValue({ trace: { id: 20 }, alreadyRunning: false });
    expect(await service.dispatch(11, user)).toMatchObject({
      message: 'Multi-agent swarm queued.', task_status: 'todo', trace: { id: 20, task: 11, status: 'running', project_name: 'Shop' },
    });
    expect(launchRun).toHaveBeenCalledWith(expect.anything(), { taskId: 11, kind: 'graph' });
    expect(http.axiosRef.post).not.toHaveBeenCalled();
  });

  it.each([
    ['no_ticket', 404], ['no_repository', 400], ['too_many_runs', 429], ['not_available', 503], ['start_failed', 503],
  ] as const)('says why it does not start: %s', async (reason, status) => {
    const { RunRefusedError } = await import('../engine/run-launcher.js');
    launchRun.mockRejectedValue(new RunRefusedError(reason, 'Because.'));
    await expect(graphSetup().service.dispatch(11, user)).rejects.toMatchObject({ status, response: { detail: 'Because.' } });
  });
});

it('refuses code-writing agents in a project without a GitHub repository', async () => {
  const { service, prisma, http } = setup();
  const ticket = (canWriteCode?: boolean) =>
    prisma.task.findFirst.mockResolvedValue({
      id: 11,
      project: { githubRepo: '' },
      assignee: canWriteCode === undefined ? null : { customAgent: { canWriteCode } },
    } as any);
  const refusal = { status: 400, response: { detail: expect.stringContaining('GitHub repository') } };

  ticket();
  await expect(service.dispatch(11, user)).rejects.toMatchObject(refusal);
  await expect(service.executeSwarmChain(11, '', user)).rejects.toMatchObject(refusal);
  ticket(true);
  await expect(service.dispatch(11, user)).rejects.toMatchObject(refusal);
  expect(http.axiosRef.post).not.toHaveBeenCalled();

  ticket(false);
  http.axiosRef.post.mockResolvedValue({ status: 202, data: { ok: true } });
  expect(await service.dispatch(11, user)).toEqual({ ok: true });
});

it('says plainly that runs are not available when no engine is connected', async () => {
  vi.stubEnv('PYTHON_AI_SERVICE_URL', '');
  const { service, http } = setup();
  await expect(service.dispatch(11, user)).rejects.toMatchObject({
    status: 503,
    message: expect.stringContaining('not available in this version'),
  });
  expect(http.axiosRef.post).not.toHaveBeenCalled();
});

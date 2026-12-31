import { recordAgentEvent } from './agent-events.js';

function setup(task: unknown = { projectId: 5, organizationId: 3, project: { organizationId: 3 } }) {
  const agentEvent = {
    create: vi.fn(async ({ data }: any) => ({ id: 1, ...data })),
    createMany: vi.fn(),
    findUniqueOrThrow: vi.fn().mockResolvedValue({ id: 1 }),
  };
  const user = { findFirst: vi.fn().mockResolvedValue({ id: 9, agentKey: 'backend_core' }) };
  const db = { agentEvent, user, task: { findUniqueOrThrow: vi.fn().mockResolvedValue(task) } };
  return { agentEvent, user, deps: { db, env: {} } as any };
}
const event = { taskId: 11, sessionId: 'graph-task-11', type: 'started', message: 'Working' } as const;

it('records an event in the workspace and project of its ticket, with the real sender', async () => {
  const { deps, agentEvent, user } = setup();
  await recordAgentEvent(deps, { ...event, traceId: 20, senderKey: 'backend', remainingWork: ['tests'] });
  expect(user.findFirst).toHaveBeenCalledWith({ where: { agentKey: 'backend_core', organizationId: 3 } });
  expect(agentEvent.create.mock.calls[0][0].data).toMatchObject({
    taskId: 11,
    projectId: 5,
    organizationId: 3,
    traceId: 20,
    eventType: 'started',
    senderId: 9,
    senderKey: 'backend_core',
    remainingWork: ['tests'],
  });
});

it('writes one event when a background step runs twice', async () => {
  const { deps, agentEvent } = setup();
  expect(await recordAgentEvent(deps, { ...event, stepKey: 'run:20:started' })).toEqual({ id: 1 });
  expect(agentEvent.createMany.mock.calls[0][0]).toMatchObject({
    data: { stepKey: 'run:20:started' },
    skipDuplicates: true,
  });
  expect(agentEvent.create).not.toHaveBeenCalled();
});

it("uses the project's workspace for an old ticket without one, and refuses a ticket without any", async () => {
  const old = setup({ projectId: 5, organizationId: null, project: { organizationId: 4 } });
  expect((await recordAgentEvent(old.deps, event)).organizationId).toBe(4);
  const lost = setup({ projectId: 5, organizationId: null, project: { organizationId: null } });
  await expect(recordAgentEvent(lost.deps, event)).rejects.toThrow('belongs to a workspace');
});

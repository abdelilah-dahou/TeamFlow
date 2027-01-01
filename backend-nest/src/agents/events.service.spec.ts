import { AgentEventsService } from './events.service.js';

const user = { id: 7, organizationId: 3, role: 'tech_lead' };
function setup() {
  const prisma = { agentEvent: { findMany: vi.fn().mockResolvedValue([]) } };
  return { prisma, service: new AgentEventsService(prisma as any) };
}

it('rejects users without a tenant before querying the feed', async () => {
  const { service, prisma } = setup();
  await expect(service.getSwarmFeed({ id: 7 })).rejects.toThrow('organization');
  expect(prisma.agentEvent.findMany).not.toHaveBeenCalled();
});

it('retrieves agent events and provides last_event_id', async () => {
  const { service, prisma } = setup();
  prisma.agentEvent.findMany.mockResolvedValue([
    {
      id: 101,
      sessionId: 's-1',
      eventType: 'step',
      senderKey: 'tech_lead',
      recipientKey: 'backend_core',
      message: 'Plan approved',
      currentWork: 'Writing backend',
      remainingWork: [],
      metadata: {},
      taskId: 11,
      projectId: 5,
      traceId: 42,
      createdAt: new Date('2026-09-06T12:00:00Z'),
      task: { title: 'Ticket 11' },
      project: { name: 'Demo Proj' },
      sender: { name: 'Sarah Jenkins', email: 'lead@teamflow.dev', role: 'tech_lead' },
    },
  ] as any);

  const res = await service.getEvents(user, { projectId: 5 });
  expect(res.events).toHaveLength(1);
  expect(res.last_event_id).toBe(101);
  expect(res.events[0].sender_name).toBe('Sarah Jenkins');
});

it('limits members to the agent events of projects they belong to', async () => {
  const { service, prisma } = setup();
  const member = { id: 8, organizationId: 3, role: 'member' };

  await service.getEvents(member, {});
  await service.getEvents(user, {});

  const [memberQuery, leadQuery] = prisma.agentEvent.findMany.mock.calls.map((call: any[]) => call[0].where);
  expect(memberQuery.project).toEqual({
    organizationId: 3,
    OR: [{ ownerId: 8 }, { members: { some: { userId: 8 } } }],
  });
  expect(leadQuery.project).toBeUndefined();
});

describe('the live stream', () => {
  const event = (id: number) => ({ id, message: `event ${id}`, createdAt: new Date('2026-09-06T12:00:00Z') });

  /** Each look at the database takes the next run state and the next events. */
  function watch(looks: { working: boolean; releasing?: boolean; events?: object[] }[], who: object = user) {
    const sent: string[] = [];
    const listeners: Record<string, () => void> = {};
    const res = {
      writableEnded: false,
      setHeader: vi.fn(),
      write: (text: string) => sent.push(text),
      end: () => { res.writableEnded = true; },
      on: (name: string, listener: () => void) => { listeners[name] = listener; },
    };
    let look = -1;
    const at = () => looks[Math.min(look, looks.length - 1)];
    const prisma = {
      agentExecutionTrace: { findFirst: vi.fn(async (_: any) => { look += 1; return at().working ? { id: 1 } : null; }) },
      approvalRequest: { findFirst: vi.fn(async (_: any) => (at().releasing ? { id: 2 } : null)) },
      agentEvent: { findMany: vi.fn(async (_: any) => at().events ?? []) },
    };
    const done = new AgentEventsService(prisma as any).streamEvents(who, { taskId: 11, after: 5 }, res);
    return { sent, res, prisma, done, leave: () => listeners.close() };
  }

  it('ends at once when no agent works', async () => {
    const { sent, res, done, prisma } = watch([{ working: false }]);
    await done;
    expect(sent).toEqual(['event: idle\ndata: {"last_event_id":5}\n\n']);
    expect(res.writableEnded).toBe(true);
    expect(prisma.agentEvent.findMany).toHaveBeenCalledOnce();
  });

  it('refuses people without a workspace before anything is sent', async () => {
    const { res, done } = watch([{ working: true }], { id: 7 });
    await expect(done).rejects.toThrow('organization');
    expect(res.setHeader).not.toHaveBeenCalled();
  });

  it('looks only at runs and events of projects the person may see', async () => {
    const { done, prisma } = watch([{ working: false }], { id: 8, organizationId: 3, role: 'member' });
    await done;
    const mine = { organizationId: 3, OR: [{ ownerId: 8 }, { members: { some: { userId: 8 } } }] };
    expect(prisma.agentEvent.findMany.mock.calls[0][0].where).toMatchObject({ organizationId: 3, project: mine, taskId: 11 });
    expect(prisma.agentExecutionTrace.findFirst.mock.calls[0][0].where.task.project.AND).toContainEqual(mine);
  });

  it('sends what a run writes, also what it writes last, and then ends', async () => {
    const { sent, done, res } = watch([
      { working: true, events: [event(6)] },
      { working: false },
      { working: false, events: [event(7)] },
      { working: false },
    ]);
    await done;
    expect(sent.map((text) => text.split('\n')[0])).toEqual(['id: 6', ': keep-alive', 'id: 7', 'event: idle']);
    expect(sent.at(-1)).toContain('"last_event_id":7');
    expect(res.writableEnded).toBe(true);
  });

  it('stays open during the release that a person approved', async () => {
    const releasing = { working: false, releasing: true };
    const { sent, done, prisma } = watch([releasing, releasing, { working: false, events: [event(8)] }, { working: false }]);
    await done;
    expect(sent.map((text) => text.split('\n')[0])).toEqual([': keep-alive', ': keep-alive', 'id: 8', ': keep-alive', 'event: idle']);
    expect(prisma.approvalRequest.findFirst.mock.calls[0][0].where).toMatchObject({ status: 'approved', taskId: 11 });
  });

  it('stops asking the database when the page is closed', async () => {
    const { done, leave, prisma } = watch([{ working: true }]);
    setImmediate(leave);
    await done;
    expect(prisma.agentEvent.findMany).toHaveBeenCalledOnce();
  });

  it('ends without "idle" when the database fails, so the page calls again', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { sent, done, res, prisma } = watch([{ working: true }]);
    prisma.agentEvent.findMany.mockRejectedValueOnce(new Error('connection lost'));
    await done;
    expect(sent).toEqual([]);
    expect(res.writableEnded).toBe(true);
    log.mockRestore();
  });
});

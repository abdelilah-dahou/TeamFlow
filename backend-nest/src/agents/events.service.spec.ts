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

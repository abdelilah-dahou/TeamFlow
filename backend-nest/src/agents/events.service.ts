import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { isPrivileged, visibleProjects } from '../common/access.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { agentOrganizationId } from './agent-access.js';

const EVENT_INCLUDE = {
  task: { select: { title: true } },
  project: { select: { name: true } },
  sender: { select: { name: true, email: true, role: true } },
} satisfies Prisma.AgentEventInclude;

type EventRow = Prisma.AgentEventGetPayload<{ include: typeof EVENT_INCLUDE }>;

function toEvent(e: EventRow) {
  return {
    id: e.id,
    session_id: e.sessionId,
    event_type: e.eventType,
    sender_key: e.senderKey,
    sender_name: e.sender?.name || e.sender?.email || '',
    sender_role: e.sender?.role || 'system',
    recipient_key: e.recipientKey,
    message: e.message,
    current_work: e.currentWork,
    remaining_work: e.remainingWork,
    metadata: e.metadata,
    task: e.taskId,
    task_title: e.task?.title,
    project: e.projectId,
    project_name: e.project?.name,
    trace: e.traceId,
    created_at: e.createdAt.toISOString(),
  };
}

@Injectable()
export class AgentEventsService {
  constructor(private prisma: PrismaService) {}

  async getSwarmFeed(user: any) {
    const events = await this.prisma.agentEvent.findMany({
      where: {
        organizationId: agentOrganizationId(user),
        ...(!isPrivileged(user) && { project: visibleProjects(user) }),
      },
      include: {
        task: { select: { title: true, status: true } },
        project: { select: { name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return events.map((e) => ({
      id: e.id,
      session_id: e.sessionId,
      event_type: e.eventType,
      sender_key: e.senderKey,
      recipient_key: e.recipientKey,
      message: e.message,
      current_work: e.currentWork,
      remaining_work: e.remainingWork,
      metadata: e.metadata,
      task_id: e.taskId,
      task_title: e.task?.title,
      project_name: e.project?.name,
      created_at: e.createdAt.toISOString(),
    }));
  }

  async getEvents(
    user: any,
    query: {
      projectId?: number;
      taskId?: number;
      sessionId?: string;
      after?: number;
      limit?: number;
    },
  ) {
    const organizationId = agentOrganizationId(user);
    const afterId = Math.max(0, query.after || 0);
    const limit = Math.min(200, Math.max(1, query.limit || 100));

    const events = await this.prisma.agentEvent.findMany({
      where: {
        organizationId,
        ...(!isPrivileged(user) && { project: visibleProjects(user) }),
        ...(query.projectId ? { projectId: query.projectId } : {}),
        ...(query.taskId ? { taskId: query.taskId } : {}),
        ...(query.sessionId ? { sessionId: query.sessionId } : {}),
        ...(afterId > 0 ? { id: { gt: afterId } } : {}),
      },
      include: EVENT_INCLUDE,
      orderBy: { id: 'asc' },
      take: limit,
    });

    const mapped = events.map(toEvent);

    return {
      events: mapped,
      last_event_id: mapped.length > 0 ? mapped[mapped.length - 1].id : afterId,
    };
  }

  async streamEvents(
    user: any,
    query: {
      projectId?: number;
      taskId?: number;
      sessionId?: string;
      after?: number;
    },
    res: any,
  ) {
    const organizationId = agentOrganizationId(user);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let currentAfter = Math.max(0, query.after || 0);
    const startTime = Date.now();
    const duration = 60000;

    const timer = setInterval(async () => {
      if (res.writableEnded || Date.now() - startTime > duration) {
        clearInterval(timer);
        if (!res.writableEnded) res.end();
        return;
      }
      try {
        const events = await this.prisma.agentEvent.findMany({
          where: {
            organizationId,
            ...(!isPrivileged(user) && { project: visibleProjects(user) }),
            id: { gt: currentAfter },
            ...(query.projectId ? { projectId: query.projectId } : {}),
            ...(query.taskId ? { taskId: query.taskId } : {}),
            ...(query.sessionId ? { sessionId: query.sessionId } : {}),
          },
          include: EVENT_INCLUDE,
          orderBy: { id: 'asc' },
          take: 100,
        });

        if (events.length > 0) {
          for (const event of events) {
            currentAfter = Math.max(currentAfter, event.id);
            res.write(
              `id: ${event.id}\nevent: agent_event\ndata: ${JSON.stringify(toEvent(event))}\n\n`,
            );
          }
        } else {
          res.write(': keep-alive\n\n');
        }
      } catch {
        clearInterval(timer);
        if (!res.writableEnded) res.end();
      }
    }, 300);

    res.on('close', () => {
      clearInterval(timer);
    });
  }
}

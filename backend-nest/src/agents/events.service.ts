import { setTimeout } from 'node:timers/promises';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { isPrivileged, visibleProjects } from '../common/access.js';
import { logFailure } from '../engine/log-failure.js';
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

/** A stream ends after this long, and a new one takes over. */
const STREAM_MS = 60_000;
const EVERY_MS = 1000;
/** A run without an end for this long is dead; it must not keep streams open until it is cleaned up. */
const DEAD_AFTER_MS = 20 * 60 * 1000;

interface StreamQuery {
  projectId?: number;
  taskId?: number;
  sessionId?: string;
  after?: number;
}

interface EventScope {
  organizationId: number;
  project?: Prisma.ProjectWhereInput;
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

  /**
   * Sends new events while agents work. It ends by itself when nothing runs in what is watched
   * (an "idle" event says so), or after a minute; whoever watches then calls again with the last
   * id it got. An open answer keeps a server busy, so nobody waits here for a run to begin.
   */
  async streamEvents(user: any, query: StreamQuery, res: any) {
    const scope = {
      organizationId: agentOrganizationId(user),
      ...(!isPrivileged(user) && { project: visibleProjects(user) }),
    };
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const gone = new AbortController();
    res.on('close', () => gone.abort());
    try {
      await this.sendEvents(scope, query, res, gone.signal);
    } catch (error) {
      // The headers are sent: all that is left is to end, and the watcher calls again.
      if (!gone.signal.aborted) logFailure('The live event stream stopped.', error, process.env);
    }
    if (!res.writableEnded) res.end();
  }

  private async sendEvents(scope: EventScope, query: StreamQuery, res: any, signal: AbortSignal) {
    const until = Date.now() + STREAM_MS;
    let after = Math.max(0, query.after || 0);
    // A run says it has ended just before its last event, so one look more after work was seen.
    let looksLeft = 1;
    while (!signal.aborted && Date.now() < until) {
      // First the runs, then the events: what a run wrote before it ended is never missed.
      const working = await this.isWorking(scope, query);
      const events = await this.eventsAfter(scope, query, after);
      if (signal.aborted) return;
      for (const event of events) {
        after = event.id;
        res.write(`id: ${event.id}\nevent: agent_event\ndata: ${JSON.stringify(toEvent(event))}\n\n`);
      }
      if (working) looksLeft = 2;
      else if (!events.length) looksLeft -= 1;
      if (!looksLeft) {
        res.write(`event: idle\ndata: {"last_event_id":${after}}\n\n`);
        return;
      }
      if (!events.length) res.write(': keep-alive\n\n');
      await setTimeout(EVERY_MS, undefined, { signal }).catch(() => {});
    }
  }

  /** Whether a run, or the release a person approved, is at work in what is watched. */
  private async isWorking({ organizationId, project }: EventScope, { projectId, taskId, sessionId }: StreamQuery) {
    const alive = { gt: new Date(Date.now() - DEAD_AFTER_MS) };
    const ticket = {
      ...(taskId && { taskId }),
      task: {
        project: { AND: [{ organizationId }, project ?? {}, projectId ? { id: projectId } : {}] },
      },
    };
    const run = await this.prisma.agentExecutionTrace.findFirst({
      where: { ...ticket, status: 'running', createdAt: alive, ...(sessionId && { sessionId }) },
      select: { id: true },
    });
    if (run) return true;
    // "approved" until the release has its result.
    const release = await this.prisma.approvalRequest.findFirst({
      where: { ...ticket, status: 'approved', decidedAt: alive, ...(sessionId && { trace: { sessionId } }) },
      select: { id: true },
    });
    return Boolean(release);
  }

  private eventsAfter(scope: EventScope, { projectId, taskId, sessionId }: StreamQuery, after: number) {
    return this.prisma.agentEvent.findMany({
      where: {
        ...scope,
        id: { gt: after },
        ...(projectId && { projectId }),
        ...(taskId && { taskId }),
        ...(sessionId && { sessionId }),
      },
      include: EVENT_INCLUDE,
      orderBy: { id: 'asc' },
      take: 100,
    });
  }
}

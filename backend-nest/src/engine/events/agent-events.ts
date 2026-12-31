import type { AgentEvent, Prisma } from '../../generated/prisma/client.js';
import type { EngineDeps } from '../deps.js';
import { agentUser } from '../registry/agent-users.js';

/** The database allows only these. */
type AgentEventType =
  | 'queued'
  | 'started'
  | 'progress'
  | 'thought'
  | 'handoff'
  | 'blocked'
  | 'completed'
  | 'failed';

export interface NewAgentEvent {
  taskId: number;
  sessionId: string;
  traceId?: number;
  type: AgentEventType;
  message: string;
  /** The agent speaking: a key or another name of it. */
  senderKey?: string;
  recipientKey?: string;
  currentWork?: string;
  remainingWork?: string[];
  metadata?: Prisma.InputJsonObject;
  /**
   * One name per event of a run, such as "run:12:qa:started". A background step can run twice;
   * with this it still writes one event.
   */
  stepKey?: string;
}

/** Records what an agent does on a ticket. The live feed reads these rows. */
export async function recordAgentEvent(deps: EngineDeps, event: NewAgentEvent): Promise<AgentEvent> {
  const { taskId, type, senderKey, stepKey, ...text } = event;
  const task = await deps.db.task.findUniqueOrThrow({
    where: { id: taskId },
    select: { projectId: true, organizationId: true, project: { select: { organizationId: true } } },
  });
  const organizationId = task.organizationId ?? task.project.organizationId;
  if (!organizationId) throw new Error('Agent runs need a ticket that belongs to a workspace.');

  const sender = senderKey ? await agentUser(deps, senderKey, organizationId) : null;
  const data = {
    ...text,
    taskId,
    stepKey,
    eventType: type,
    projectId: task.projectId,
    organizationId,
    senderId: sender?.id,
    senderKey: sender?.agentKey,
  };
  if (!stepKey) return deps.db.agentEvent.create({ data });
  // Not an upsert: two of those at the same moment can both try to insert, and one fails.
  await deps.db.agentEvent.createMany({ data, skipDuplicates: true });
  return deps.db.agentEvent.findUniqueOrThrow({ where: { stepKey } });
}

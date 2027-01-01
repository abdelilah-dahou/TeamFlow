import type { Prisma } from '../../generated/prisma/client.js';
import { cut, withoutNul } from '../safety/text-safety.js';
import { recordContribution } from '../contributions/record.js';
import type { EngineDeps } from '../deps.js';
import { strip } from '../code/python-text.js';
import { ModelResponseInvalidError } from '../model/errors.js';
import { requireText } from '../model/generate-text.js';
import { retrieveContext } from '../rag/knowledge.js';
import { agentUser } from '../registry/agent-users.js';
import { stripCardMarkers } from '../safety/text-safety.js';
import { newMarkers } from '../safety/quote.js';
import { planPrompt } from './plan-prompt.js';

type Entry = Record<string, unknown>;
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
// As long as the web app waited before.
const TIMEOUT_S = 90;
/** More than a sprint holds. Every ticket is a row, a comment and work for agents later. */
const MAX_TICKETS = 30;

export interface PlannedTicket {
  title: string;
  taskType: string;
  priority: string;
  description: string;
  /** What the PM agent says on the ticket, or "". */
  dialogue: string;
}

const isEntry = (value: unknown): value is Entry => value !== null && typeof value === 'object' && !Array.isArray(value);
const textOf = (value: unknown) => (typeof value === 'string' ? withoutNul(value) : '');
const word = (value: unknown) => String(value ?? '').toLowerCase();

/** The tickets in the model's answer, also when it wrote something around the JSON. Throws when there are none. */
export function readPlan(answer: string, defaultTitle: string): { tickets: PlannedTicket[]; summary: string } {
  let plan: unknown;
  try {
    plan = JSON.parse(/\{[\s\S]*\}/.exec(answer)?.[0] ?? 'null');
  } catch {
    throw new ModelResponseInvalidError();
  }
  if (!isEntry(plan) || !Array.isArray(plan.tickets) || !plan.tickets.length || !plan.tickets.every(isEntry)) {
    throw new ModelResponseInvalidError();
  }
  const asked = plan.tickets.length;
  const tickets = plan.tickets.slice(0, MAX_TICKETS).map((ticket: Entry) => ({
    title: cut(textOf(ticket.title).trim() || defaultTitle, 255),
    taskType: ['bug', 'task'].includes(word(ticket.type)) ? word(ticket.type) : 'feature',
    priority: PRIORITIES.includes(word(ticket.priority)) ? word(ticket.priority) : 'medium',
    description: textOf(ticket.description),
    dialogue: stripCardMarkers(textOf(ticket.dialogue)),
  }));
  const summary = textOf(plan.pm_summary) || `Created ${tickets.length} tickets.`;
  const left = asked > MAX_TICKETS ? ` Only the first ${MAX_TICKETS} of ${asked} tickets were created.` : '';
  return { tickets, summary: summary + left };
}

export interface PlanRequest {
  project: { id: number; name: string; description: string; organizationId: number };
  creator: { id: number; name: string };
  plan: string;
}

/** The PM agent turns a plan into tickets: all of them, or none when something fails. Gives their ids. */
export async function decomposePlan(deps: EngineDeps, request: PlanRequest): Promise<{ ticketIds: number[]; summary: string }> {
  const { project, creator } = request;
  const plan = strip(request.plan);
  const { id: projectId, organizationId } = project;
  const context = await retrieveContext(deps, `${project.name} ${plan}`, { organizationId, projectId });
  const prompt = planPrompt({ project, creatorName: creator.name, plan, context }, newMarkers());
  const answer = await requireText(deps, prompt, { timeoutS: TIMEOUT_S });
  const subject = cut(plan.split('\n')[0].replaceAll('#', '').replaceAll('@pm', '').trim(), 80) || project.name;
  const { tickets, summary } = readPlan(answer, `Sprint Item: ${subject}`);

  const pm = await agentUser(deps, 'pm', organizationId);
  const now = deps.now().getTime();
  const rows = tickets.map(({ dialogue, ...ticket }, index): Prisma.TaskUncheckedCreateInput => ({
    ...ticket,
    projectId,
    organizationId,
    createdById: creator.id,
    assigneeId: creator.id,
    status: 'todo',
    // One after another, so that lists show them in the order of the plan.
    createdAt: new Date(now + index),
    activities: {
      create: {
        actorId: pm.id,
        action: 'created_task',
        details: { source: 'athena_ai_pm_plan_decomposition', plan_snippet: cut(plan, 100) },
      },
    },
    comments: dialogue ? { create: { authorId: pm.id, body: dialogue } } : undefined,
  }));
  const created = await deps.db.$transaction([
    ...rows.map((data) => deps.db.task.create({ data, select: { id: true } })),
    deps.db.notification.create({
      data: {
        recipientId: creator.id,
        actorId: pm.id,
        title: `${pm.name} (PM) Decomposed Your Plan`,
        message: `Created ${rows.length} engineering sprint tickets for '${subject}'.`,
        link: `/projects/${projectId}`,
        organizationId,
      },
      select: { id: true },
    }),
  ]);
  const ticketIds = created.slice(0, -1).map(({ id }) => id);
  await recordContribution(deps, {
    agentId: pm.id, organizationId, projectId,
    kind: 'comment',
    // The plan itself is not stored; its first ticket stands for it.
    sourceKey: `plan:${ticketIds[0]}`,
    title: `Planned ${ticketIds.length} ticket${ticketIds.length === 1 ? '' : 's'}: ${subject}`,
  });
  return { ticketIds, summary };
}

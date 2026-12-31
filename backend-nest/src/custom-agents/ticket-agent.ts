import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { CUSTOM_AGENT_PREFIX } from '../engine/registry/registry.js';

/** What `ticketAgent` needs of a ticket; use with Prisma's `include`. */
export const TICKET_AGENT = {
  project: { select: { githubRepo: true } },
  assignee: { include: { customAgent: true } },
} satisfies Prisma.TaskInclude;

type TicketWithAgent = Prisma.TaskGetPayload<{ include: typeof TICKET_AGENT }>;

/** The custom agent a ticket is assigned to, ready to work; null for people and built-in agents. */
export function ticketAgent({ assignee, organizationId }: TicketWithAgent) {
  if (!assignee?.agentKey.startsWith(CUSTOM_AGENT_PREFIX)) return null;
  const { customAgent, ...user } = assignee;
  if (!customAgent || user.organizationId !== organizationId) {
    throw new BadRequestException({ detail: "This ticket's agent is not set up in this workspace." });
  }
  if (!user.isActive) throw new BadRequestException({ detail: `${user.name} is turned off.` });
  return { ...customAgent, user };
}

export type TicketAgent = NonNullable<ReturnType<typeof ticketAgent>>;

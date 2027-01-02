import { randomBytes } from 'node:crypto';
import { agentEmail } from '../engine/registry/agent-users.js';
import { CUSTOM_AGENT_PREFIX } from '../engine/registry/registry.js';
import type { Prisma } from '../generated/prisma/client.js';

export const bioOf = (title: string) => `Custom AI agent: ${title}`;

interface Seat {
  /** The name as it stands in the agent's key: "Release Notes!" is "release-notes". */
  slug: string;
  name: string;
  title: string;
  instructions: string;
  canWriteCode?: boolean;
}

/** A custom agent with its seat in the team, as the settings page and `make-bots` both make it. */
export function newAgent(
  { slug, name, title, instructions, canWriteCode = false }: Seat,
  { organizationId, creatorId, emailDomain }: { organizationId: number; creatorId: number; emailDomain: string | undefined },
): Prisma.CustomAgentCreateInput {
  const agentKey = `${CUSTOM_AGENT_PREFIX}${slug}`;
  return {
    title,
    instructions,
    canWriteCode,
    createdBy: { connect: { id: creatorId } },
    user: {
      create: {
        agentKey,
        name,
        email: agentEmail(agentKey, organizationId, emailDomain),
        organization: { connect: { id: organizationId } },
        role: 'member',
        bio: bioOf(title),
        // Starts with "!", so no password can match it.
        password: `!${randomBytes(20).toString('hex')}`,
      },
    },
  };
}

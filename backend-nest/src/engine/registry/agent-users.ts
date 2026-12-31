import { randomBytes } from 'node:crypto';
import type { User } from '../../generated/prisma/client.js';
import type { EngineDeps } from '../deps.js';
import { agentSpec, CUSTOM_AGENT_PREFIX, resolveAgentKey } from './registry.js';

const DEFAULT_DOMAIN = 'teamflow.dev';

/** The address of an agent's account. Nothing is ever sent to it; it only has to be unique. */
export function agentEmail(emailLocal: string, organizationId: number, domain: string | undefined): string {
  const wanted = domain?.trim() ?? '';
  const host = /^[A-Za-z0-9.-]+$/.test(wanted) ? wanted : DEFAULT_DOMAIN;
  return `${emailLocal}+organization-${organizationId}@${host}`;
}

/** The account of an agent in a workspace. A built-in one is made at first use. */
export async function agentUser(deps: EngineDeps, agentKey: string, organizationId: number): Promise<User> {
  if (agentKey.startsWith(CUSTOM_AGENT_PREFIX)) {
    const custom = await findSeat(deps, agentKey, organizationId);
    // Never fall back to another agent: its name would be on work it did not do.
    if (!custom) throw new Error(`This workspace has no agent "${agentKey}".`);
    return custom;
  }
  const key = resolveAgentKey(agentKey);
  return (await findSeat(deps, key, organizationId)) ?? createSeat(deps, key, organizationId);
}

function findSeat(deps: EngineDeps, agentKey: string, organizationId: number) {
  return deps.db.user.findFirst({ where: { agentKey, organizationId } });
}

async function createSeat(deps: EngineDeps, key: string, organizationId: number): Promise<User> {
  const spec = agentSpec(key);
  const email = agentEmail(spec.emailLocal, organizationId, deps.env.AGENT_EMAIL_DOMAIN);
  try {
    return await deps.db.user.create({
      data: {
        email,
        organizationId,
        agentKey: key,
        name: spec.name,
        role: spec.role,
        bio: `Autonomous AI agent: ${spec.title}`,
        // Starts with "!", so no password can match it.
        password: `!${randomBytes(20).toString('hex')}`,
      },
    });
  } catch (error) {
    if ((error as { code?: string }).code !== 'P2002') throw error;
    // Another run made it a moment ago, or the address is a person's: never take that account over.
    const seat = await findSeat(deps, key, organizationId);
    if (seat) return seat;
    throw new Error(`The agent address ${email} belongs to another account.`, { cause: error });
  }
}

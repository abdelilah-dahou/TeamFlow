import type { EngineDeps } from '../deps.js';

const DECIDING_ROLES = ['ceo', 'admin'];

/**
 * The person, when they may decide about releases of this workspace at this moment; otherwise null.
 * Read from the database each time: a sign-in can be older than a change of role. An agent's account
 * never may, whatever its role, so no agent can approve its own work.
 */
export async function personWhoMayDecide(db: EngineDeps['db'], userId: number, organizationId: number) {
  const person = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, agentKey: true, isActive: true, isStaff: true, isSuperuser: true },
  });
  if (!person?.isActive || person.agentKey) return null;
  if (person.isStaff || person.isSuperuser) return person;
  const seat = await db.membership.findFirst({
    where: { userId, organizationId, status: 'active', role: { in: DECIDING_ROLES } },
  });
  return seat && person;
}

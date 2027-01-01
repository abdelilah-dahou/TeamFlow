import type { Organization, Prisma, User } from '../generated/prisma/client.js';
import { registrationIsOpen } from './modes.js';

/** How many workspaces one person may found, the first one included. Platform staff have no limit. */
export const MAX_FOUNDED_WORKSPACES = 3;

type Founder = { id: number; isStaff?: boolean; isSuperuser?: boolean };
type Refusal = 'by_invitation' | 'too_many';

/** Why this person may not found a workspace now, or null. Locks the person, so two requests cannot both take the last one. */
export async function whyNoWorkspace(tx: Prisma.TransactionClient, founder: Founder): Promise<Refusal | null> {
  if (founder.isStaff || founder.isSuperuser) return null;
  if (!registrationIsOpen(process.env)) return 'by_invitation';
  await tx.$executeRaw`SELECT id FROM accounts_user WHERE id = ${founder.id} FOR UPDATE`;
  const founded = await tx.organization.count({ where: { founderId: founder.id } });
  return founded >= MAX_FOUNDED_WORKSPACES ? 'too_many' : null;
}

/** A new workspace with its founder as CEO. Ask `whyNoWorkspace` first. */
export function foundWorkspace(
  tx: Prisma.TransactionClient,
  founderId: number,
  data: { name: string; subscriptionTier?: string },
): Promise<Organization> {
  return tx.organization.create({ data: { ...data, founderId, memberships: { create: { userId: founderId, role: 'ceo' } } } });
}

/** A new person and their own workspace. Public sign-ups never join an existing one or choose a role. */
export async function foundAccount(
  tx: Prisma.TransactionClient,
  person: Pick<Prisma.UserUncheckedCreateInput, 'email' | 'password' | 'name' | 'clerkId' | 'avatarUrl'>,
  workspace: string,
): Promise<User> {
  const { id } = await tx.user.create({ data: { ...person, role: 'ceo', userStatus: 'active' } });
  const { id: organizationId } = await foundWorkspace(tx, id, { name: workspace });
  return tx.user.update({ where: { id }, data: { organizationId } });
}

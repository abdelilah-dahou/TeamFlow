import { createHash, randomBytes } from 'node:crypto';
import { ForbiddenException } from '@nestjs/common';
import { INVITED_PASSWORD_PREFIX } from '../common/workspace.js';
import type { Prisma, User } from '../generated/prisma/client.js';

const LINK_LASTS_MS = 7 * 24 * 60 * 60 * 1000;
/** One text for every reason, so that nobody learns from it whether an address has an account. */
const NOT_VALID =
  'This invitation link is not valid: it was used already, has ended, or belongs to another address. Ask the person who invited you for a new one. If you have an account, sign in instead.';

const hashOf = (code: string) => createHash('sha256').update(code).digest('hex');

/** A code nobody can guess, for the person who invites. The database keeps only its hash. */
export function newInvitationLink(now: Date) {
  const code = randomBytes(32).toString('base64url');
  const expiresAt = new Date(now.getTime() + LINK_LASTS_MS);
  return { code, expiresAt, columns: { invitationHash: hashOf(code), invitationExpiresAt: expiresAt } };
}

/** What a used or answered invitation keeps of its link. */
export const NO_LINK = { invitationHash: null, invitationExpiresAt: null };

const stillOpen = (code: string, now: Date) =>
  ({ invitationHash: hashOf(code), status: 'invited', invitationExpiresAt: { gt: now } }) satisfies Prisma.MembershipWhereInput;

export async function readInvitationLink(db: Pick<Prisma.TransactionClient, 'membership'>, code: string, now: Date) {
  const seat = await db.membership.findFirst({
    where: stillOpen(code, now),
    include: { user: true, organization: { select: { name: true } } },
  });
  if (!seat) throw new ForbiddenException(NOT_VALID);
  return seat;
}

/**
 * Makes the account an invitation was written for and gives it its seat. The code works once:
 * of two requests at the same moment the second finds nothing left to take.
 */
export async function joinByLink(
  tx: Prisma.TransactionClient,
  { code, email, password, name }: { code: string; email: string; password: string; name?: string },
  now: Date,
): Promise<User> {
  const seat = await readInvitationLink(tx, code, now);
  const { id, clerkId, password: placeholder, email: invited } = seat.user;
  // Someone who has an account keeps it: they sign in and accept there.
  if (invited !== email || clerkId || !placeholder.startsWith(INVITED_PASSWORD_PREFIX)) throw new ForbiddenException(NOT_VALID);
  const { count } = await tx.membership.updateMany({
    where: { id: seat.id, ...stillOpen(code, now) },
    data: { status: 'active', ...NO_LINK },
  });
  if (!count) throw new ForbiddenException(NOT_VALID);
  return tx.user.update({
    where: { id },
    data: { password, ...(name && { name }), userStatus: 'active', organizationId: seat.organizationId, role: seat.role },
  });
}

import { createHmac } from 'node:crypto';
import { isIPv6 } from 'node:net';
import { requireSecret } from '../auth/security.js';
import type { PrismaClient } from '../generated/prisma/client.js';

/** At most `hits` requests in `seconds`, counted from the first one. */
export interface Limit {
  name: string;
  hits: number;
  seconds: number;
}

/** Everything a sign-in form can send, from one address. Allows a minute as much as nginx did. */
export const SIGN_IN_PER_ADDRESS: Limit = { name: 'sign-in', hits: 40, seconds: 60 };
/** For one account from all addresses together, against guessing its password. */
export const PASSWORD_PER_ACCOUNT: Limit = { name: 'password', hits: 10, seconds: 5 * 60 };

/**
 * Counts one request. Returns 0 when it is allowed, or the seconds to wait.
 *
 * One statement does it all: Postgres locks the row, so two processes that count at the same
 * moment cannot both take the last place. The time is the database's, the same for everyone.
 */
export async function countHit(db: Pick<PrismaClient, '$queryRaw'>, limit: Limit, who: string): Promise<number> {
  const key = `${limit.name}:${fingerprint(who)}`;
  const [bucket] = await db.$queryRaw<{ hits: number; wait: number }[]>`
    INSERT INTO rate_limit_bucket AS bucket (key, hits, resets_at)
    VALUES (${key}, 1, now() + ${limit.seconds}::int * interval '1 second')
    ON CONFLICT (key) DO UPDATE SET
      hits = CASE WHEN bucket.resets_at <= now() THEN 1 ELSE bucket.hits + 1 END,
      resets_at = CASE WHEN bucket.resets_at <= now() THEN excluded.resets_at ELSE bucket.resets_at END
    RETURNING hits, ceil(extract(epoch FROM resets_at - now()))::int AS wait`;
  return bucket.hits > limit.hits ? Math.max(1, bucket.wait) : 0;
}

/** Keyed, because plain hashes of all IPv4 addresses are quickly made. */
function fingerprint(who: string): string {
  return createHmac('sha256', requireSecret('JWT_SECRET')).update(`rate-limit:${who}`).digest('hex');
}

/** One visitor: an IPv4 address, or the /64 network one IPv6 customer gets. */
export function visitorOf(address: string | undefined): string {
  const plain = (address ?? 'unknown').replace(/^::ffff:(?=\d+\.)/i, '').replace(/%.*$/, '');
  if (!isIPv6(plain)) return plain;
  const [start, end] = plain.toLowerCase().split('::');
  const groups = start ? start.split(':') : [];
  if (end !== undefined) {
    const last = end ? end.split(':') : [];
    while (groups.length + last.length < 8) groups.push('0');
    groups.push(...last);
  }
  return groups.slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16)).join(':');
}

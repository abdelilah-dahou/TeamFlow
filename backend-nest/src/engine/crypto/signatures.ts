import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

type Body = string | Uint8Array;

/** Compares without telling, by its duration, how much was right. */
export function sameText(a: string, b: string): boolean {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
}

/** The header X-TeamFlow-Signature, on calls to a deploy hook and on its callbacks. */
export function signPayload(body: Body, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

/** Without a secret nothing is accepted. */
export function verifySignature(body: Body, signature: string | undefined, secret: string | undefined): boolean {
  return Boolean(secret && signature) && sameText(signPayload(body, secret!), signature!.trim());
}

const SLACK_MAX_AGE_SECONDS = 300;

export function hasValidSlackSignature(
  request: { body: Uint8Array; timestamp?: string; signature?: string },
  secret: string | undefined,
  now: Date,
): boolean {
  const { body, timestamp, signature } = request;
  if (!secret || !timestamp || !signature || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(now.getTime() / 1000 - Number(timestamp)) > SLACK_MAX_AGE_SECONDS) return false;
  const expected = createHmac('sha256', secret).update(`v0:${timestamp}:`).update(body).digest('hex');
  return sameText(`v0=${expected}`, signature);
}

/** The fingerprint of the ticket text a person saw when they sent it to a bot. */
export function ticketContentHash(title: string, description: string): string {
  return createHash('sha256').update(JSON.stringify([title, description])).digest('hex');
}

/** One spelling per value: sorted keys, no spaces, everything outside ASCII as \uXXXX. */
export function canonicalJson(value: unknown): string {
  const sorted = JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
      : item,
  );
  return sorted.replace(/[\x7F-\uFFFF]/g, (unit) => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

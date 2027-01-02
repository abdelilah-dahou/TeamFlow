import { sameText } from '../engine/crypto/signatures.js';

type Env = Record<string, string | undefined>;

const MIN_SECRET = 32;
const MIN_KNOWN_SECRET = 8;
/** Names of settings whose values must never reach a bot or come back from one. */
const SECRET_NAME = /(?:SECRET|PASSWORD|PASS|TOKEN|SALT|PAT|(?<!PUBLISHABLE_)KEY)$/;

const secretOf = (env: Env) => env.BOT_RELAY_SECRET?.trim() ?? '';

/** The one workspace the bots belong to; null while the relay is off or half set up. */
export function relayWorkspace(env: Env): number | null {
  const id = Number(env.BOT_RELAY_WORKSPACE_ID);
  return secretOf(env).length >= MIN_SECRET && Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function isRelay(authorization: string | undefined, env: Env): boolean {
  return relayWorkspace(env) !== null && sameText(authorization ?? '', `Bearer ${secretOf(env)}`);
}

/** An address with a password in it is a secret, and so is the password, as written and as meant. */
function secretsInAddress(value: string): string[] {
  const written = /^[a-z][a-z0-9+.-]*:\/\/[^/@]*?:([^/]+)@/i.exec(value)?.[1];
  if (!written) return [];
  try {
    return [value, written, decodeURIComponent(written)];
  } catch {
    return [value, written];
  }
}

export function knownSecrets(env: Env): string[] {
  const values = Object.entries(env).flatMap(([name, value = '']) => {
    const text = value.trim();
    return [...(SECRET_NAME.test(name) ? [text] : []), ...secretsInAddress(text)];
  });
  return [...new Set(values)].filter((value) => value.length >= MIN_KNOWN_SECRET);
}

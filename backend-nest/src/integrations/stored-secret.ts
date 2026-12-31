import { ServiceUnavailableException } from '@nestjs/common';
import { decryptIntegrationSecret, encryptIntegrationSecret } from '../engine/crypto/integration-secrets.js';

type Env = Record<string, string | undefined>;

/**
 * Locks a token or address for the database. undefined means "leave it", empty text removes it.
 * Without a key nothing is stored: a readable token is worse than no token.
 */
export function lock(secret: string | undefined, env: Env): string | undefined {
  if (!secret) return secret;
  if (!env.INTEGRATION_ENCRYPTION_KEY) {
    throw new ServiceUnavailableException('Integrations cannot be saved: INTEGRATION_ENCRYPTION_KEY is not configured.');
  }
  return encryptIntegrationSecret(secret, env);
}

/** The stored secret. Empty when it was locked with another key: people then see "not connected" and can connect again. */
export function unlock(stored: string, env: Env): string {
  try {
    return decryptIntegrationSecret(stored, env);
  } catch {
    return '';
  }
}

/** Enough to recognise a long token. A short one would nearly be given away. */
export function preview(secret: string): string {
  if (!secret) return '';
  return secret.length < 20 ? '****' : `${secret.slice(0, 4)}...${secret.slice(-4)}`;
}

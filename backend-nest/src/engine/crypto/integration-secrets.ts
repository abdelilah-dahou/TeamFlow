import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

/** How tokens of connected services are stored: AES-256-GCM, as "enc:v1:iv.tag.text". */
const PREFIX = 'enc:v1:';

function keyFrom(env: Record<string, string | undefined>): Buffer {
  const secret = env.INTEGRATION_ENCRYPTION_KEY;
  if (!secret) throw new Error('INTEGRATION_ENCRYPTION_KEY must be configured');
  return createHash('sha256').update(secret, 'utf8').digest();
}

/** Where a secret is stored. The stored value can only be read there. */
export interface SecretPlace {
  organizationId: number;
  field: 'github_token' | 'webhook_url' | 'bot_token';
}

const nameOf = ({ organizationId, field }: SecretPlace) => Buffer.from(`workspace:${organizationId}:${field}`);

/** Text in the form of a stored value, which people never have a reason to send. */
export const looksEncrypted = (text: string) => /^\s*enc:v\d+:/i.test(text);

/** Empty text stays empty. `place` is null only for the comparison with the Python version, which had none. */
export function encryptIntegrationSecret(
  text: string,
  env: Record<string, string | undefined>,
  place: SecretPlace | null,
  iv: Buffer = randomBytes(12),
): string {
  if (!text) return text;
  if (looksEncrypted(text)) throw new Error('This text is encrypted already');
  const cipher = createCipheriv('aes-256-gcm', keyFrom(env), iv);
  if (place) cipher.setAAD(nameOf(place));
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return PREFIX + [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
}

/** Throws when the key or the place is another one, or the stored text was changed. */
export function decryptIntegrationSecret(
  stored: string,
  env: Record<string, string | undefined>,
  place: SecretPlace | null,
): string {
  if (!stored?.startsWith(PREFIX)) return stored;
  const parts = stored.slice(PREFIX.length).split('.');
  if (parts.length !== 3) throw new Error('Malformed encrypted integration secret');
  const [iv, tag, encrypted] = parts.map((part) => Buffer.from(part, 'base64url'));
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error('Invalid IV or authentication tag length in encrypted secret');
  }
  const decipher = createDecipheriv('aes-256-gcm', keyFrom(env), iv);
  if (place) decipher.setAAD(nameOf(place));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

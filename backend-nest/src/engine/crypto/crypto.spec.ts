import { checkFunctionData } from '../../../test/function-data.js';
import { decryptIntegrationSecret, encryptIntegrationSecret } from './integration-secrets.js';
import {
  canonicalJson,
  hasValidSlackSignature,
  signPayload,
  ticketContentHash,
  verifySignature,
} from './signatures.js';

const PLACE = { organizationId: 8, field: 'github_token' as const };
const keyed = (key: string) => ({ INTEGRATION_ENCRYPTION_KEY: key });

checkFunctionData('encryption', {
  encrypt_integration_secret: (text: string, key: string, iv: string) =>
    encryptIntegrationSecret(text, keyed(key), null, Buffer.from(iv, 'hex')),
  decrypt_integration_secret: (stored: string, key: string) => decryptIntegrationSecret(stored, keyed(key), null),
  decrypt_refuses: (stored: string, key: string) => {
    try {
      decryptIntegrationSecret(stored, keyed(key), null);
      return false;
    } catch {
      return true;
    }
  },
});
checkFunctionData('signatures', {
  sign_payload: signPayload,
  verify_signature: verifySignature,
  has_valid_slack_signature: (body: string, timestamp: string, signature: string, secret: string, now: number) =>
    hasValidSlackSignature({ body: Buffer.from(body), timestamp, signature }, secret, new Date(now * 1000)),
  ticket_content_hash: ticketContentHash,
  canonical_json: canonicalJson,
});

it('never encrypts the same text to the same value', () => {
  const env = keyed('a test key');
  const [one, two] = [encryptIntegrationSecret('value', env, PLACE), encryptIntegrationSecret('value', env, PLACE)];
  expect(one).not.toBe(two);
  expect(one).not.toContain('value');
  expect(decryptIntegrationSecret(one, env, PLACE)).toBe('value');
});

it.each([
  ['another workspace', { ...PLACE, organizationId: 80 }],
  ['another field', { ...PLACE, field: 'bot_token' as const }],
  ['no place', null],
])('cannot be read for %s', (_name, place) => {
  const env = keyed('a test key');
  expect(() => decryptIntegrationSecret(encryptIntegrationSecret('value', env, PLACE), env, place)).toThrow();
});

it('refuses to work without a key instead of using a known one', () => {
  expect(() => encryptIntegrationSecret('value', {}, PLACE)).toThrow('INTEGRATION_ENCRYPTION_KEY');
});

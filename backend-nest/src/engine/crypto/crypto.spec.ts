import { checkFunctionData } from '../../../test/function-data.js';
import { decryptIntegrationSecret, encryptIntegrationSecret } from './integration-secrets.js';
import {
  canonicalJson,
  hasValidSlackSignature,
  signPayload,
  ticketContentHash,
  verifySignature,
} from './signatures.js';

const keyed = (key: string) => ({ INTEGRATION_ENCRYPTION_KEY: key });

checkFunctionData('encryption', {
  encrypt_integration_secret: (text: string, key: string, iv: string) =>
    encryptIntegrationSecret(text, keyed(key), Buffer.from(iv, 'hex')),
  decrypt_integration_secret: (stored: string, key: string) => decryptIntegrationSecret(stored, keyed(key)),
  decrypt_refuses: (stored: string, key: string) => {
    try {
      decryptIntegrationSecret(stored, keyed(key));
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
  const [one, two] = [encryptIntegrationSecret('value', env), encryptIntegrationSecret('value', env)];
  expect(one).not.toBe(two);
  expect(one).not.toContain('value');
  expect(decryptIntegrationSecret(one, env)).toBe('value');
});

it('refuses to work without a key instead of using a known one', () => {
  expect(() => encryptIntegrationSecret('value', {})).toThrow('INTEGRATION_ENCRYPTION_KEY');
});

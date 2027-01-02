import { createSign, generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048 });
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

interface Person {
  email: string;
  verified?: boolean;
  banned?: boolean;
}

/** A Clerk of our own on this computer, with invented keys: its public keys, its people and their session tokens. */
export async function startFakeClerk(webAddress: string) {
  const people = new Map<string, Person>();
  const [ours, strangers] = [pair(), pair()];
  const secretKey = 'sk_test_invented-for-this-test';
  const server = createServer((req, res) => {
    const answer = (status: number, body: object) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (req.url === '/.well-known/jwks.json') return answer(200, { keys: [{ ...ours.publicKey.export({ format: 'jwk' }), kid: 'ours', alg: 'RS256' }] });
    const person = people.get(decodeURIComponent(req.url?.replace('/v1/users/', '') ?? ''));
    if (req.headers.authorization !== `Bearer ${secretKey}` || !person) return answer(404, {});
    return answer(200, {
      primary_email_address_id: 'idn_1',
      email_addresses: [{ id: 'idn_1', email_address: person.email, verification: { status: person.verified === false ? 'unverified' : 'verified' } }],
      first_name: 'Nora',
      banned: Boolean(person.banned),
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  /** What the browser would get for a signed-in person. `claims` and `key` plant one thing that is wrong. */
  const token = (sub: string, claims: object = {}, key: 'ours' | 'strangers' = 'ours') => {
    const now = Math.floor(Date.now() / 1000);
    const text = `${part({ alg: 'RS256', typ: 'JWT', kid: 'ours' })}.${part({ iss: issuer, sub, azp: webAddress, iat: now, nbf: now - 10, exp: now + 60, ...claims })}`;
    const { privateKey } = key === 'ours' ? ours : strangers;
    return `${text}.${createSign('sha256').update(text).sign(privateKey).toString('base64url')}`;
  };
  const settings = {
    CLERK_SECRET_KEY: secretKey,
    CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from('clerk.example.test$').toString('base64')}`,
    CLERK_AUTHORIZED_PARTIES: webAddress,
    CLERK_ISSUER: issuer,
    CLERK_API_URL: `${issuer}/v1`,
  };
  return { people, token, settings, stop: () => new Promise((done) => server.close(done)) };
}

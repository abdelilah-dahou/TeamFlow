type Env = Record<string, string | undefined>;

const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;

export const clerkPublishableKey = (env: Env) =>
  (env.CLERK_PUBLISHABLE_KEY || env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || '').trim();

/** The publishable key holds the address of the Clerk application: "pk_test_" + base64 of "host$". */
export function issuerFromPublishableKey(key: string): string {
  const encoded = /^pk_(?:test|live)_([\w+/-]+=*)$/.exec(key)?.[1] ?? '';
  const text = Buffer.from(encoded, 'base64').toString('utf-8');
  const host = text.slice(0, -1);
  // Reading base64 also accepts a key with letters too many, so it must be the same when written again.
  const isWhole = Buffer.from(text).toString('base64url') === encoded.replace(/=+$/, '').replaceAll('+', '-').replaceAll('/', '_');
  return isWhole && text.endsWith('$') && HOST.test(host) ? `https://${host}` : '';
}

/** Web addresses, without a slash at the end. */
export const addresses = (list: string | undefined) =>
  (list ?? '').split(',').map((address) => address.trim().replace(/\/+$/, '')).filter(Boolean);

/** The web apps whose session tokens count. */
export const clerkAuthorizedParties = (env: Env) =>
  addresses(env.CLERK_AUTHORIZED_PARTIES || env.FRONTEND_URL || env.CORS_ALLOWED_ORIGINS);

const claimsSetting = (env: Env) => env.CLERK_SESSION_CLAIMS?.trim().toLowerCase() || 'off';

/** "on": Clerk's session token itself says the e-mail address and whether it is verified, so no secret key is needed. */
export const sessionClaimsAreOn = (env: Env) => claimsSetting(env) === 'on';

/** TeamFlow learns who signs in from Clerk's API, with the secret key, or from claims in the session token. */
function secretKeyProblems(env: Env): string[] {
  const secret = env.CLERK_SECRET_KEY?.trim() ?? '';
  if (!['on', 'off'].includes(claimsSetting(env))) return ['CLERK_SESSION_CLAIMS must be "on" or "off"'];
  if (!secret) return sessionClaimsAreOn(env) ? [] : [NO_SECRET_KEY];
  return /^sk_(test|live)_\S+$/.test(secret) ? [] : ['CLERK_SECRET_KEY is not a Clerk secret key'];
}

export const NO_SECRET_KEY = 'CLERK_SECRET_KEY is not set, and CLERK_SESSION_CLAIMS is not "on"';

/** What is missing before people can sign in with Clerk. Names of settings, never their values. */
export function clerkProblems(env: Env): string[] {
  const secret = env.CLERK_SECRET_KEY?.trim() ?? '';
  const publishable = clerkPublishableKey(env);
  const kindOf = (key: string) => /^[ps]k_(test|live)_/.exec(key)?.[1];
  const problems = secretKeyProblems(env);
  if (!issuerFromPublishableKey(publishable)) problems.push(`CLERK_PUBLISHABLE_KEY is ${publishable ? 'not a Clerk publishable key' : 'not set'}`);
  if (secret && !problems.length && kindOf(secret) !== kindOf(publishable)) problems.push('one Clerk key is for development, the other for production');
  if (!clerkAuthorizedParties(env).length) problems.push('CLERK_AUTHORIZED_PARTIES is not set to the address of the web app');
  return problems;
}

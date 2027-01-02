import { readdirSync } from 'node:fs';
import { checkDatabase, checkMigrations, checkSettings } from './check-config.js';

const ready = {
  JWT_SECRET: 'a-value-nobody-should-see-'.repeat(2),
  JWT_REFRESH_SECRET: 'b-value-nobody-should-see-'.repeat(2),
  INTEGRATION_ENCRYPTION_KEY: 'c-value-nobody-should-see-'.repeat(2),
  CRON_SECRET: 'd-value-nobody-should-see',
  FRONTEND_URL: 'https://web.example.test',
  GEMINI_API_KEY: 'e-value-nobody-should-see',
  VERCEL: '1',
};
const failures = (env: Record<string, string>) => checkSettings(env).filter(({ status }) => status === 'FAIL').map(({ name }) => name);

describe('configuration check', () => {
  it('accepts sign-in by e-mail and password only, without Clerk and Keycloak', () => {
    expect(failures(ready)).toEqual([]);
    expect(checkSettings(ready).find(({ name }) => name === 'Sign-in')?.detail).toBe('e-mail and password; Clerk: off, Keycloak: off');
  });

  const clerk = {
    PASSWORD_SIGN_IN: 'off',
    CLERK_SECRET_KEY: 'sk_test_nobody-should-see',
    CLERK_PUBLISHABLE_KEY: `pk_test_${Buffer.from('clerk.example.test$').toString('base64')}`,
    CLERK_AUTHORIZED_PARTIES: 'https://web.example.test',
  };
  const signIn = (env: object) => checkSettings({ ...ready, ...clerk, ...env }).find(({ name }) => name === 'Sign-in');

  it('accepts Clerk alone, also when its secret key is only on Vercel', () => {
    expect(signIn({})).toEqual({ name: 'Sign-in', status: 'OK', detail: 'no passwords; Clerk: on, Keycloak: off' });
    expect(signIn({ PASSWORD_SIGN_IN: 'on' })?.detail).toBe('e-mail and password; Clerk: on, Keycloak: off');
    expect(signIn({ CLERK_SECRET_KEY: '', CLERK_KEY_ON_VERCEL: 'yes' })).toMatchObject({ status: 'OK', detail: expect.stringContaining('cannot be checked here') });
  });

  it('accepts Clerk without its secret key when the session token carries the claims', () => {
    expect(signIn({ CLERK_SECRET_KEY: '', CLERK_SESSION_CLAIMS: 'on' })).toMatchObject({ status: 'OK', detail: expect.stringContaining('shows only when somebody signs in') });
    expect(signIn({ CLERK_SESSION_CLAIMS: 'on' })?.detail).toBe('no passwords; Clerk: on, Keycloak: off');
  });

  it.each([
    ['CLERK_SECRET_KEY is not set', { CLERK_SECRET_KEY: '' }],
    ['CLERK_SECRET_KEY is not set', { CLERK_SECRET_KEY: '', CLERK_SESSION_CLAIMS: 'off' }],
    ['CLERK_SESSION_CLAIMS must be', { CLERK_SESSION_CLAIMS: 'nobody-should-see' }],
    ['CLERK_SECRET_KEY is not a Clerk secret key', { CLERK_SECRET_KEY: clerk.CLERK_PUBLISHABLE_KEY }],
    ['CLERK_PUBLISHABLE_KEY is not set', { CLERK_PUBLISHABLE_KEY: '', CLERK_KEY_ON_VERCEL: 'yes' }],
    ['CLERK_PUBLISHABLE_KEY is not a Clerk publishable key', { CLERK_PUBLISHABLE_KEY: 'pk_test_nobody-should-see' }],
    ['the other for production', { CLERK_SECRET_KEY: 'sk_live_nobody-should-see' }],
    ['exactly the address of the web app', { CLERK_AUTHORIZED_PARTIES: '' }],
    ['exactly the address of the web app', { CLERK_AUTHORIZED_PARTIES: 'https://web.example.test,https://nobody-should-see' }],
    ['remove the KEYCLOAK settings', { KEYCLOAK_CLIENT_ID: 'nobody-should-see', KEYCLOAK_URL: 'https://nobody-should-see' }],
    ['PASSWORD_SIGN_IN must be', { PASSWORD_SIGN_IN: 'nobody-should-see' }],
  ])('fails when %s', (reason, change) => {
    const finding = signIn(change);
    expect(finding).toMatchObject({ status: 'FAIL', detail: expect.stringContaining(reason) });
    expect(finding?.detail).not.toMatch(/nobody-should-see|web\.example/);
  });

  it('never shows a value', () => {
    const relay = { BOT_RELAY_SECRET: 'nobody-should-see', BOT_RELAY_WORKSPACE_ID: 'nobody-should-see' };
    for (const env of [ready, { ...ready, ...relay, JWT_SECRET: 'nobody-should-see', DEPLOY_HOOK_URL_DEV: 'https://nobody-should-see' }]) {
      expect(JSON.stringify(checkSettings(env))).not.toMatch(/nobody-should-see|web\.example/);
    }
  });

  it.each([
    ['Secrets', { JWT_SECRET: 'short' }],
    ['Secrets', { JWT_REFRESH_SECRET: ready.JWT_SECRET }],
    ['Secrets', { CRON_SECRET: '' }],
    ['Web address', { FRONTEND_URL: '' }],
    ['Sign-in', { CLERK_SECRET_KEY: 'set' }],
    ['Sign-in', { KEYCLOAK_URL: 'set' }],
    ['Model provider', { GEMINI_API_KEY: '' }],
    ['Model provider', { GEMINI_API_KEY: ' ', AGENT_RUNS_ENABLED: 'true' }],
    ['Deployments', { DEPLOY_HOOK_URL_STAGING: 'set', DEPLOY_HOOK_WORKSPACE_ID: '4' }],
    ['Deployments', { DEPLOY_HOOK_URL_STAGING: 'set', DEPLOY_HOOK_SECRET: 'set' }],
    ['Deployments', { DEPLOY_HOOK_URL_STAGING: 'set', DEPLOY_HOOK_SECRET: 'set', DEPLOY_HOOK_WORKSPACE_ID: 'set' }],
    ['Payments', { STRIPE_SECRET_KEY: 'set' }],
    ['Bot relay', { BOT_RELAY_SECRET: 'x'.repeat(40) }],
    ['Access', { REGISTRATION_MODE: 'nobody-should-see' }],
    ['Access', { AI_ACCESS_MODE: 'yes' }],
    ['Safety', { ALLOW_MOCK_BILLING: 'true' }],
    ['Safety', { TRUST_PROXY: 'false' }],
    ['Safety', { CLERK_API_URL: 'https://nobody-should-see' }],
  ])('fails "%s" for %j', (name, change) => expect(failures({ ...ready, ...change })).toEqual([name]));

  it('says who may make an account and use the AI keys', () => {
    const find = (env: object) => checkSettings({ ...ready, ...env }).find(({ name }) => name === 'Access');
    expect(find({})).toMatchObject({ status: 'OK', detail: 'accounts need an invitation link; the AI keys are for the workspaces platform staff allow' });
    expect(find({ REGISTRATION_MODE: ' Open ', AI_ACCESS_MODE: 'all' })?.detail).toBe('anybody may make an account; the agents of every workspace may use the AI keys');
    expect(JSON.stringify(find({ REGISTRATION_MODE: 'nobody-should-see' }))).not.toContain('nobody-should-see');
  });

  it('allows local-only settings on a computer', () => {
    expect(failures({ ...ready, VERCEL: '', ALLOW_MOCK_BILLING: 'true' })).toEqual([]);
  });

  it('accepts a missing model key only while the agents are off, or when it is on Vercel', () => {
    const find = (env: object) => checkSettings({ ...ready, GEMINI_API_KEY: '', ...env }).find(({ name }) => name === 'Model provider');
    expect(find({ AGENT_RUNS_ENABLED: 'false' })).toMatchObject({ status: 'OK', detail: expect.stringContaining('none is needed') });
    expect(find({ AGENT_RUNS_ENABLED: 'true', MODEL_KEY_ON_VERCEL: 'yes' })).toMatchObject({ status: 'OK', detail: expect.stringContaining('on Vercel') });
  });

  it('knows a relay that is switched off but keeps its secret', () => {
    const find = (id: string) => checkSettings({ ...ready, BOT_RELAY_SECRET: 'x'.repeat(40), BOT_RELAY_WORKSPACE_ID: id }).find(({ name }) => name === 'Bot relay');
    expect(find('0')).toMatchObject({ status: 'OK', detail: 'off' });
    expect(find('12')).toMatchObject({ status: 'OK', detail: 'on' });
  });

  it('warns that a release without a person is no longer possible', () => {
    const find = (value?: string) => checkSettings({ ...ready, AGENT_REQUIRE_RELEASE_APPROVAL: value }).find(({ name }) => name === 'Releases');
    expect(find('False')).toMatchObject({ status: 'WARN', detail: expect.stringContaining('no longer has an effect') });
    for (const value of ['true', '', undefined]) expect(find(value)).toMatchObject({ status: 'OK' });
  });

  it('checks the database: address, certificate, extension and migrations', async () => {
    const local = 'postgresql://app:nobody-should-see@localhost/db';
    const answering = (vector: boolean): any => ({ $queryRaw: async () => [{ vector }], $disconnect: async () => undefined });
    const check = (DATABASE_URL: string, vector = true) => checkDatabase({ DATABASE_URL }, () => answering(vector));
    expect(await check(local)).toMatchObject({ status: 'OK' });
    expect((await check(local, false)).detail).toBe('the vector extension is not installed');
    expect((await check(local.replace('localhost', 'db.example.test'))).detail).toContain('DATABASE_CA_CERT');
    expect((await check('nobody-should-see')).detail).toBe('DATABASE_URL is not set to the address of a database');
    const broken: any = { $queryRaw: async () => Promise.reject(new Error('nobody-should-see')), $disconnect: async () => undefined };
    expect((await checkDatabase({ DATABASE_URL: local }, () => broken)).detail).toBe('could not be read (no code)');

    const migrations = (names: string[]) => checkMigrations({ DIRECT_URL: local }, async () => names.map((name) => ({ name })) as any);
    const all = readdirSync('prisma/migrations').filter((name) => /^\d/.test(name));
    expect(await migrations(all)).toMatchObject({ status: 'OK' });
    expect(await migrations(all.slice(1))).toMatchObject({ status: 'FAIL', detail: 'not applied: 20261231170000_init' });
    expect(await checkMigrations({})).toMatchObject({ status: 'WARN' });
  });
});

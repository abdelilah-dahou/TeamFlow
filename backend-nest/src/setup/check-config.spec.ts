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
    expect(find({ AGENT_RUNS_ENABLED: 'false' })).toMatchObject({ status: 'WARN', detail: expect.stringContaining('no key yet') });
    expect(find({ AGENT_RUNS_ENABLED: 'true', MODEL_KEY_ON_VERCEL: 'yes' })).toMatchObject({ status: 'OK', detail: expect.stringContaining('on Vercel') });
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

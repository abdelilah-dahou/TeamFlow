import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import request from 'supertest';
import { startFakeClerk } from './fake-clerk.js';
import { FakeDatabase } from './fake-database.js';
import { fakeLimits } from './fake-limits.js';

const WEB = 'https://web.example.test';
const AGENT_ADDRESS = 'pm+organization-1@agents.example.test';

/** The fake database, which also answers what the API asks about a person together with their places. */
function peopleDatabase() {
  const person = { password: 'pbkdf2$a$b$c', clerkId: null, agentKey: '', role: 'member', isActive: true, userStatus: 'active', isStaff: false, avatarUrl: '', dateJoined: new Date(), organizationId: 1 };
  const database = new FakeDatabase(
    {
      organization: [{ id: 1, name: 'Shop', founderId: 1, createdAt: new Date() }],
      user: [
        { ...person, id: 1, email: 'owner@example.test', name: 'Owner', role: 'ceo' },
        { ...person, id: 2, email: 'invited@example.test', name: 'invited', password: '!invited_x', userStatus: 'pending', organizationId: null },
        { ...person, id: 3, email: 'closed@example.test', name: 'Closed', isActive: false },
        { ...person, id: 4, email: 'seat@example.test', name: 'Agent', agentKey: 'pm' },
      ],
      membership: [
        { id: 1, userId: 1, organizationId: 1, role: 'ceo', status: 'active' },
        { id: 2, userId: 2, organizationId: 1, role: 'admin', status: 'invited', invitationHash: 'x' },
      ],
    },
    () => new Date(),
  );
  const { client, rows } = database;
  const limits = fakeLimits();
  const findUnique = async (args: any) => {
    const found = await client.user.findUnique(args);
    return found && {
      ...found,
      organization: rows('organization').find(({ id }) => id === found.organizationId) ?? null,
      memberships: rows('membership').filter(({ userId, status }) => userId === found.id && status === 'active'),
      assignedTasks: [],
    };
  };
  const users = new Proxy({}, { get: (_target, method: string) => (method === 'findUnique' ? findUnique : client.user[method]) });
  const prisma = new Proxy({} as any, { get: (_target, name: string) => ({ user: users, $queryRaw: limits.countHit })[name] ?? client[name] });
  return { prisma, rows, limits };
}

describe('Clerk is the only way to sign in', () => {
  let app: NestExpressApplication;
  let clerk: Awaited<ReturnType<typeof startFakeClerk>>;
  const { prisma, rows, limits } = peopleDatabase();

  async function build() {
    const compiled = '../dist';
    const { AppModule } = (await import(`${compiled}/app.module.js`)) as typeof import('../src/app.module.js');
    const { PrismaService } = (await import(`${compiled}/prisma/prisma.service.js`)) as typeof import('../src/prisma/prisma.service.js');
    const { configureApp } = (await import(`${compiled}/configure-app.js`)) as typeof import('../src/configure-app.js');
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(PrismaService).useValue(prisma).compile();
    return configureApp(module.createNestApplication<NestExpressApplication>({ logger: false }));
  }
  beforeAll(async () => {
    clerk = await startFakeClerk(WEB);
    const settings = {
      JWT_SECRET: 'clerk-only-access-'.repeat(3), JWT_REFRESH_SECRET: 'clerk-only-refresh-'.repeat(3), CORS_ALLOWED_ORIGINS: WEB,
      REGISTRATION_MODE: 'open', PASSWORD_SIGN_IN: 'off', AGENT_EMAIL_DOMAIN: 'agents.example.test', ...clerk.settings,
    };
    for (const [name, value] of Object.entries(settings)) vi.stubEnv(name, value);
    app = await build();
    await app.init();
  });
  beforeEach(() => limits.hits.clear());
  afterAll(async () => {
    await app?.close();
    await clerk?.stop();
    vi.unstubAllEnvs();
  });

  const post = (path: string, body: object, access?: string) => {
    const call = request(app.getHttpServer()).post(`/api${path}`).send(body);
    return access ? call.auth(access, { type: 'bearer' }) : call;
  };
  const me = (access: string) => request(app.getHttpServer()).get('/api/auth/me').auth(access, { type: 'bearer' });
  /** Somebody known to Clerk, who signs in to TeamFlow. */
  const enter = (id: string, email: string, more: object = {}) => {
    clerk.people.set(id, { email, ...more });
    return post('/auth/clerk', { token: clerk.token(id) });
  };

  it('refuses every way in with a password or Keycloak, whatever is sent, and counts or changes nothing', async () => {
    const before = structuredClone([rows('user'), rows('membership')]);
    const account = { email: 'new@example.test', password: 'invented-password-1' };
    const change = { old_password: 'a', new_password: 'invented-password-2' };
    for (const [path, body] of [['/auth/register', account], ['/auth/login', account], ['/auth/change-password', change], ['/auth/keycloak', { token: 'a.b.c' }]] as const) {
      for (const sent of [body, {}]) {
        const { status, text } = await post(path, sent);
        expect([path, status]).toEqual([path, 403]);
        expect(text).toContain('Use Clerk');
      }
    }
    expect(limits.hits.size).toBe(0);
    expect([rows('user'), rows('membership')]).toEqual(before);
    const { body } = await request(app.getHttpServer()).get('/api/auth/registration').expect(200);
    expect(body).toEqual({ registration: 'open', password_sign_in: false });
  });

  it('makes one account at the first sign-in, renews the session, and ends it at sign-out', async () => {
    const first = await enter('user_new', 'New@example.test').expect(200);
    expect(first.body.user).toMatchObject({ email: 'new@example.test', role: 'ceo', organization_name: "Nora's workspace" });
    const again = await enter('user_new', 'new@example.test').expect(200);
    expect(again.body.user.id).toBe(first.body.user.id);
    expect(rows('organization')).toHaveLength(2);

    await me(first.body.access).expect(200);
    const renewed = await post('/auth/refresh', { refresh: first.body.refresh }).expect(200);
    await me(renewed.body.access).expect(200);
    await post('/auth/logout', { refresh: renewed.body.refresh }, renewed.body.access).expect(200);
    await me(renewed.body.access).expect(401);
    await post('/auth/refresh', { refresh: renewed.body.refresh }).expect(401);
  });

  it('lets nobody set a password for somebody else', async () => {
    const { body } = await enter('user_owner', 'owner@example.test').expect(200);
    const person = { email: 'colleague@example.test', password: 'invented-password-3' };
    await post('/users', person, body.access).expect(403);
    await post('/auth/change-password', { old_password: 'a', new_password: 'invented-password-4' }, body.access).expect(403);
    expect(rows('user').some(({ email }) => email === person.email)).toBe(false);
  });

  it('ends a session that began with a password before the switch, until the person comes in with Clerk', async () => {
    const account = { email: 'before@example.test', password: 'invented-password-5', name: 'Before' };
    vi.stubEnv('PASSWORD_SIGN_IN', 'on');
    const { body: old } = await post('/auth/register', account).expect(201);
    await me(old.access).expect(200);
    vi.stubEnv('PASSWORD_SIGN_IN', 'off');
    await me(old.access).expect(401);
    await post('/auth/refresh', { refresh: old.refresh }).expect(401);

    const { body: now } = await enter('user_before', account.email).expect(200);
    expect(now.user.id).toBe(old.user.id);
    await me(now.access).expect(200);
    await me(old.access).expect(401);
  });

  it('refuses a token whose parts are JSON but no objects', async () => {
    const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const head = part({ alg: 'RS256', kid: 'ours' });
    for (const token of [`${head}.${part(null)}.x`, `${part(null)}.${part({})}.x`, `${head}.${part([])}.x`, `${head}.${part('text')}.x`]) {
      await post('/auth/clerk', { token }).expect(401);
    }
  });

  it.each([
    ['another issuer', { iss: 'https://clerk.stranger.test' }],
    ['a time that is over', { exp: Math.floor(Date.now() / 1000) - 120 }],
    ['a time that has not come', { nbf: Math.floor(Date.now() / 1000) + 600 }],
    ['another web app', { azp: 'https://web.example.test.stranger.test' }],
    ['no web app', { azp: undefined }],
    ['open sign-up steps', { sts: 'pending' }],
  ])('refuses a token with %s', async (_what, claims) => {
    clerk.people.set('user_token', { email: 'token@example.test' });
    await post('/auth/clerk', { token: clerk.token('user_token', claims) }).expect(401);
    expect(rows('user').some(({ email }) => email === 'token@example.test')).toBe(false);
  });

  it('refuses a token somebody else signed, a changed one, and an address without a token', async () => {
    clerk.people.set('user_token', { email: 'owner@example.test' });
    const [head, , signature] = clerk.token('user_token').split('.');
    const [, other] = clerk.token('user_other').split('.');
    for (const body of [{ token: clerk.token('user_token', {}, 'strangers') }, { token: `${head}.${other}.${signature}` }, { email: 'owner@example.test', clerk_id: 'user_token' }]) {
      await post('/auth/clerk', body).expect(401);
    }
  });

  it.each([
    ['an address that is not verified', 'late@example.test', { verified: false }, 401],
    ["a test address of Clerk, which anybody can confirm", 'owner+clerk_test@example.test', {}, 401],
    ['somebody Clerk has blocked', 'blocked@example.test', { banned: true }, 401],
    ['a disabled account', 'closed@example.test', {}, 401],
    ['the seat of an AI agent', 'seat@example.test', {}, 401],
    ['an address kept for AI agents', AGENT_ADDRESS, {}, 401],
  ])('refuses %s', async (_what, email, more, status) => {
    const before = structuredClone(rows('user'));
    await enter(`user_${email}`, email, more).expect(status);
    expect(rows('user')).toEqual(before);
  });

  it('ends the session of an account that is disabled later', async () => {
    const { body } = await enter('user_later', 'later@example.test').expect(200);
    rows('user').find(({ email }) => email === 'later@example.test')!.isActive = false;
    await me(body.access).expect(401);
    await post('/auth/refresh', { refresh: body.refresh }).expect(401);
    await enter('user_later', 'later@example.test').expect(401);
  });

  it('with closed registration, lets in only who was invited, and they accept with their Clerk account', async () => {
    vi.stubEnv('REGISTRATION_MODE', 'invited');
    try {
      const refused = await enter('user_stranger', 'stranger@example.test').expect(403);
      expect(refused.body.message).toContain('invitation link');
      const { body } = await enter('user_invited', 'invited@example.test').expect(200);
      expect(body.user).toMatchObject({ id: 2, organization: null });
      const joined = await post('/organizations/switch/1', {}, body.access);
      expect(joined.status, joined.text).toBeLessThan(300);
      expect(joined.body.user).toMatchObject({ organization: 1, role: 'admin' });
      expect(rows('membership').find(({ id }) => id === 2)).toMatchObject({ status: 'active', invitationHash: null });
    } finally {
      vi.stubEnv('REGISTRATION_MODE', 'open');
    }
  });

  describe('without the secret key, with claims in the session token', () => {
    let before: NestExpressApplication;
    const claims = (email: string, more: object = {}) => ({ email, email_verified: true, name: 'Nora Invented', ...more });
    beforeAll(async () => {
      before = app;
      vi.stubEnv('CLERK_SECRET_KEY', '');
      vi.stubEnv('CLERK_SESSION_CLAIMS', 'on');
      app = await build();
      await app.init();
    });
    afterAll(async () => {
      await app.close();
      app = before;
      vi.stubEnv('CLERK_SECRET_KEY', clerk.settings.CLERK_SECRET_KEY);
      vi.stubEnv('CLERK_SESSION_CLAIMS', '');
    });
    const enterWith = (id: string, given: object) => post('/auth/clerk', { token: clerk.token(id, given) });

    it('makes one account at the first sign-in, and finds it again when the address changed in Clerk', async () => {
      const first = await enterWith('user_claims', claims('Claims@example.test')).expect(200);
      expect(first.body.user).toMatchObject({ email: 'claims@example.test', name: 'Nora Invented', role: 'ceo' });
      const again = await enterWith('user_claims', claims('other@example.test')).expect(200);
      expect(again.body.user).toMatchObject({ id: first.body.user.id, email: 'claims@example.test' });
    });

    it.each([
      ['no claims', {}, 'must add the claims'],
      ['an address that is not verified', claims('claims-late@example.test', { email_verified: false }), 'not verified'],
      ['a test address of Clerk', claims('Owner+Clerk_Test@example.test'), 'test address'],
      ['"true" as a word', claims('claims-late@example.test', { email_verified: 'true' }), 'not verified'],
      ['no address', claims('', { email: null }), 'no primary email address'],
      ['a disabled account', claims('closed@example.test'), 'disabled'],
      ['the seat of an AI agent', claims('seat@example.test'), 'AI agent'],
      ['an address kept for AI agents', claims(AGENT_ADDRESS), 'AI agent'],
      ['another web app', claims('claims-late@example.test', { azp: 'https://stranger.test' }), 'another origin'],
    ])('refuses %s', async (_what, given, says) => {
      const people = structuredClone(rows('user'));
      const { body } = await enterWith('user_claims_refused', given).expect(401);
      expect(body.message).toContain(says);
      expect(rows('user')).toEqual(people);
    });

    it('takes claims only from Clerk', async () => {
      await post('/auth/clerk', { token: clerk.token('user_claims', claims('owner@example.test'), 'strangers') }).expect(401);
      await post('/auth/clerk', { email: 'owner@example.test', email_verified: true, clerk_id: 'user_claims' }).expect((answer) => expect([400, 401]).toContain(answer.status));
    });
  });

  it('stops the build on Vercel when nobody could sign in, so that the version online stays', () => {
    const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
    expect(scripts['vercel-build']).toContain('&& node dist/setup/main.js check-sign-in &&');
    const build = (more: object) => {
      const { status, stdout, stderr } = spawnSync(process.execPath, ['dist/setup/main.js', 'check-sign-in'], { env: { ...process.env, ...more }, encoding: 'utf8' });
      return { status, text: stdout + stderr };
    };
    expect(build({})).toEqual({ status: 0, text: '' });
    const wrong = build({ CLERK_SECRET_KEY: 'sk_live_typed-wrong' });
    expect(wrong).toMatchObject({ status: 1, text: expect.stringContaining('one Clerk key is for development, the other for production') });
    expect(wrong.text).not.toContain('typed-wrong');
  });

  it.each(['CLERK_SECRET_KEY', 'CLERK_PUBLISHABLE_KEY'])('does not start without %s, because nobody could sign in', async (name) => {
    const value = process.env[name];
    vi.stubEnv(name, '');
    try {
      const other = await build();
      await expect(other.init()).rejects.toThrow(`PASSWORD_SIGN_IN is off, so Clerk must be set completely: ${name} is not set`);
    } finally {
      vi.stubEnv(name, value);
    }
  });
});

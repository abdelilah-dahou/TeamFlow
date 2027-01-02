import { JwtService } from '@nestjs/jwt';
import { FakeDatabase } from '../../test/fake-database.js';
import { AuthService } from './auth.service.js';
import { newInvitationLink } from './invitation-link.js';
import { RegistrationController } from './registration.controller.js';

const DAY = 24 * 60 * 60 * 1000;
const ADDRESS = 'nora@example.test';
const PASSWORD = 'ci-secret-invented';

/** A workspace that invited one address. The other address has an account. */
function setup(mode?: string, seat: object = {}) {
  vi.stubEnv('REGISTRATION_MODE', mode);
  const link = newInvitationLink(new Date());
  const database = new FakeDatabase(
    {
      organization: [{ id: 3, name: 'Shop' }],
      user: [
        { id: 1, email: ADDRESS, name: 'nora', password: '!invited_x', clerkId: null, role: 'member', userStatus: 'pending', organizationId: null },
        { id: 2, email: 'known@example.test', name: 'Known', password: 'pbkdf2$a$b', clerkId: null, role: 'ceo', userStatus: 'active', organizationId: 9 },
      ],
      membership: [{ id: 5, userId: 1, organizationId: 3, role: 'admin', status: 'invited', ...link.columns, ...seat }],
    },
    () => new Date(),
  );
  const store = { record: vi.fn(), endAllSessions: vi.fn() };
  const service = new AuthService(database.client, new JwtService(), undefined, undefined, store as any);
  vi.spyOn(service, 'serializeUser').mockResolvedValue(null);
  const register = (more: object) => service.register({ email: ADDRESS, password: PASSWORD, name: 'Nora', ...more });
  return { database, register, code: link.code, controller: new RegistrationController(database.client), rows: database.rows };
}

beforeEach(() => {
  vi.stubEnv('JWT_SECRET', 'registration-access-'.repeat(2));
  vi.stubEnv('JWT_REFRESH_SECRET', 'registration-refresh-'.repeat(2));
});
afterEach(() => vi.unstubAllEnvs());

describe('without an invitation link', () => {
  it.each([undefined, '', 'invited', 'yes', 'opened'])('nobody signs up with the setting %j, and every address gets the same answer', async (mode) => {
    const { register, rows, controller } = setup(mode);
    expect(controller.mode()).toEqual({ registration: 'invited', password_sign_in: true });
    const answers = [];
    for (const email of ['new@example.test', 'known@example.test', ADDRESS]) {
      answers.push(await register({ email }).catch((error) => [error.getStatus(), error.message]));
    }
    expect(new Set(answers.map(String)).size).toBe(1);
    expect(answers[0]).toEqual([403, expect.stringContaining('need an invitation link')]);
    expect(rows('user')).toHaveLength(2);
    expect(rows('organization')).toHaveLength(1);
  });

  it.each(['open', ' OPEN '])('anybody signs up with the setting %j, into a workspace of their own whose agents wait', async (mode) => {
    const { register, rows, controller } = setup(mode);
    expect(controller.mode()).toEqual({ registration: 'open', password_sign_in: true });
    await register({ email: 'New@example.test', organization_name: 'Mine' });
    expect(rows('user').at(-1)).toMatchObject({ email: 'new@example.test', role: 'ceo', organizationId: 2 });
    expect(rows('organization').at(-1)).toMatchObject({ name: 'Mine', founderId: 3 });
    expect(rows('organization').at(-1)?.aiAllowed).toBeUndefined();
  });
});

describe('with an invitation link', () => {
  it.each(['invited', 'open'])('the person joins the workspace that invited them, when registration is %s', async (mode) => {
    const { register, rows, code, controller } = setup(mode);
    expect(await controller.invitation({ code })).toEqual({ email: ADDRESS, workspace: 'Shop', role: 'admin' });
    await register({ invitation: code, email: 'Nora@Example.test', organization_name: 'Ignored' });
    expect(rows('user')[0]).toMatchObject({ name: 'Nora', userStatus: 'active', organizationId: 3, role: 'admin', password: expect.stringMatching(/^pbkdf2/) });
    expect(rows('membership')).toEqual([expect.objectContaining({ status: 'active', invitationHash: null, invitationExpiresAt: null })]);
    expect(rows('organization')).toHaveLength(1);
  });

  it('works once, also for two at the same moment', async () => {
    const { register, code, controller } = setup();
    const both = await Promise.allSettled([register({ invitation: code }), register({ invitation: code, password: 'ci-secret-another' })]);
    expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    await expect(register({ invitation: code })).rejects.toMatchObject({ status: 403, message: expect.stringContaining('not valid') });
    await expect(controller.invitation({ code })).rejects.toMatchObject({ status: 403 });
  });

  it.each([
    ['ended', { invitationExpiresAt: new Date(Date.now() - 1000) }, {}],
    ['was answered by signing in', { status: 'active' }, {}],
    ['is for another address', {}, { email: 'new@example.test' }],
    ['is for another address, which has an account', {}, { email: 'known@example.test' }],
    ['is for somebody who has an account', { userId: 2 }, { email: 'known@example.test' }],
    ['was invented', {}, { invitation: 'x'.repeat(43) }],
  ])('a link that %s is refused, always in the same words', async (_name, seat, more) => {
    const { register, rows, code } = setup(undefined, seat);
    const before = structuredClone([rows('user'), rows('membership')]);
    await expect(register({ invitation: code, ...more })).rejects.toMatchObject({
      status: 403,
      message: 'This invitation link is not valid: it was used already, has ended, or belongs to another address. Ask the person who invited you for a new one. If you have an account, sign in instead.',
    });
    expect([rows('user'), rows('membership')]).toEqual(before);
  });

  it('lasts seven days, and is stored only as a hash', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const { code, columns } = newInvitationLink(now);
    expect(columns.invitationExpiresAt.getTime() - now.getTime()).toBe(7 * DAY);
    expect(JSON.stringify(columns)).not.toContain(code);
    expect(newInvitationLink(now).code).not.toBe(code);
  });
});

import { verifyPassword } from '../auth/security.js';
import { createFirstAdmin, refusePasswordOutsideKeyboard } from './first-admin.js';
import { terminal } from './terminal.js';

const PASSWORD = 'ci-secret-First-Admin';

function setup(answers: string[], accounts: any[] = []) {
  const screen: string[] = [];
  const next = async (question: string) => {
    screen.push(question);
    return answers.shift() ?? '';
  };
  const db: any = {
    user: {
      findUnique: async ({ where }: any) => accounts.find(({ email }) => email === where.email) ?? null,
      create: async ({ data }: any) => accounts.push(data),
    },
    organization: { create: vi.fn().mockResolvedValue({ id: 3 }) },
    $transaction: (work: any) => work(db),
  };
  const run = () => createFirstAdmin(db, { say: (text) => screen.push(text), ask: next, askHidden: next });
  return { run, db, accounts, screen };
}

describe('first admin', () => {
  it('creates the workspace, the owner seat and staff rights, and never shows the password', async () => {
    const { run, accounts, screen, db } = setup(['Owner@Example.test', 'Example Company', PASSWORD, PASSWORD]);
    await run();
    expect(db.organization.create).toHaveBeenCalledWith({ data: { name: 'Example Company', subscriptionTier: 'growth', aiAllowed: true } });
    expect(accounts).toEqual([
      expect.objectContaining({
        email: 'owner@example.test',
        role: 'ceo',
        isStaff: true,
        organizationId: 3,
        memberships: { create: { organizationId: 3, role: 'ceo' } },
        foundedWorkspaces: { connect: { id: 3 } },
      }),
    ]);
    expect(await verifyPassword(PASSWORD, accounts[0].password)).toBe(true);
    expect(screen.at(-1)).toBe('created');
    expect(screen.join('\n')).not.toContain(PASSWORD);
    expect(screen.join('\n')).not.toContain('pbkdf2');
  });

  it('changes nothing about an account that exists, and does not even ask for a password', async () => {
    const present = { email: 'owner@example.test', password: 'kept', isStaff: false };
    const { run, accounts, screen, db } = setup(['owner@example.test', 'Another', PASSWORD, PASSWORD], [present]);
    await run();
    expect(screen).toEqual(['E-mail: ', 'already exists']);
    expect(accounts).toEqual([{ email: 'owner@example.test', password: 'kept', isStaff: false }]);
    expect(db.organization.create).not.toHaveBeenCalled();
  });

  it.each([
    ['two different passwords', ['a@example.test', 'W', PASSWORD, `${PASSWORD}x`], 'different'],
    ['a short password', ['a@example.test', 'W', 'short', 'short'], 'password must be longer'],
    ['no e-mail address', ['nobody', 'W', PASSWORD, PASSWORD], 'email must be an email'],
    ['no workspace', ['a@example.test', '', PASSWORD, PASSWORD], 'workspace'],
    ['an address of an agent', ['pm+organization-1@teamflow.dev', 'W', PASSWORD, PASSWORD], 'reserved'],
  ])('refuses %s', async (_what, answers, reason) => {
    const { run, accounts } = setup(answers);
    const error: Error = await run().then(() => expect.fail('was accepted'), (problem) => problem);
    expect(error.message).toContain(reason);
    expect(error.message).not.toContain(PASSWORD);
    expect(accounts).toEqual([]);
  });

  it('refuses a password as an argument, from the environment or through a pipe', async () => {
    expect(() => refusePasswordOutsideKeyboard(['--password=x'], {})).toThrow('no arguments');
    expect(() => refusePasswordOutsideKeyboard([], { DJANGO_SUPERUSER_PASSWORD: PASSWORD })).toThrow('DJANGO_SUPERUSER_PASSWORD');
    expect(() => refusePasswordOutsideKeyboard([], {})).not.toThrow();
    Object.defineProperty(process.stdin, 'isTTY', { value: undefined, configurable: true });
    await expect(terminal.askHidden('Password: ')).rejects.toThrow('refused');
  });
});

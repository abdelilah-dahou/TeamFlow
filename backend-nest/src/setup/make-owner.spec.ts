import { makeOwner, OWNER_WORKSPACE } from './make-owner.js';

const person = (id: number, more: object = {}) => ({
  id, email: `person${id}@example.test`, password: 'pbkdf2_kept', clerkId: null, agentKey: '', role: 'ceo', isStaff: false, isSuperuser: false,
  isActive: true, userStatus: 'active', dateJoined: new Date('2027-01-02T10:20:30Z'), organizationId: id * 10,
  organization: { id: id * 10, name: `Workspace ${id}`, founderId: id }, ...more,
});

function setup(people: any[], env: Record<string, string | undefined> = {}) {
  const screen: string[] = [];
  const db: any = {
    $executeRaw: vi.fn(),
    $transaction: (work: any) => work(db),
    user: {
      findMany: async () => people,
      findUnique: async ({ where }: any) => people.find(({ id }) => id === where.id) ?? null,
      count: async ({ where }: any) => people.filter((one) => one.id !== where.id.not && (one.isStaff || one.isSuperuser)).length,
      update: vi.fn(),
    },
    membership: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    organization: { update: vi.fn() },
  };
  const terminal: any = { say: (text: string) => screen.push(text), ask: () => expect.fail('asked'), askHidden: () => expect.fail('asked') };
  const unchanged = () => [db.user.update, db.organization.update].forEach((change) => expect(change).not.toHaveBeenCalled());
  return { screen, db, unchanged, run: (...args: string[]) => makeOwner(db, terminal, args, env) };
}

describe('make an account the owner', () => {
  it('lists people with what the owner can recognise, and no agents', async () => {
    const { run, screen, unchanged } = setup([person(1), person(2, { isStaff: true, clerkId: 'user_2' }), person(3, { agentKey: 'pm' }), person(4, { email: 'pm+organization-1@teamflow.dev' })]);
    await run('--list');
    expect(screen.slice(1)).toEqual([
      'id 1  "person1@example.test"  workspace "Workspace 1"  registered 2027-01-02 10:20 UTC  Clerk not linked',
      'id 2  "person2@example.test"  workspace "Workspace 2"  registered 2027-01-02 10:20 UTC  Clerk linked  OWNER',
    ]);
    unchanged();
  });

  it('does not let a name fake a line of the list', async () => {
    const { run, screen } = setup([person(1, { organization: { name: 'A"\nid 9\u001b[31m\u202e\u2028' } })]);
    await run('--list');
    expect(screen[1]).toContain('workspace "A??id 9?[31m??"');
  });

  it('gives exactly one account what first-admin gives, and leaves the password alone', async () => {
    const { run, db, screen } = setup([person(1), person(2)]);
    await run('--account', '2');
    expect(db.user.update.mock.calls).toEqual([[{ where: { id: 2 }, data: { role: 'ceo', isStaff: true } }]]);
    expect(db.organization.update.mock.calls).toEqual([[{ where: { id: 20 }, data: OWNER_WORKSPACE }]]);
    expect(db.membership.updateMany.mock.calls).toEqual([[{ where: { userId: 2, organizationId: 20, status: 'active' }, data: { role: 'ceo' } }]]);
    expect(screen).toEqual(['"person2@example.test" is now the owner, with the workspace "Workspace 2"']);
  });

  it('refuses a second owner unless asked for, and changes nothing for the owner there is', async () => {
    const { run, db, screen, unchanged } = setup([person(1, { isStaff: true }), person(2)]);
    await expect(run('--account', '2')).rejects.toThrow('has an owner already');
    await run('--account', '1');
    expect(screen).toEqual(['already the owner']);
    unchanged();
    await run('--account', '2', '--second-owner');
    expect(db.user.update).toHaveBeenCalledOnce();
  });

  it.each([
    ['an agent', { agentKey: 'pm' }, 'AI agent'],
    ['the address of an agent', { email: 'pm+organization-1@teamflow.dev' }, 'AI agent'],
    ['somebody invited who never came', { password: '!invited_x' }, 'Nobody can sign in'],
    ['a closed account', { isActive: false }, 'Nobody can sign in'],
    ['a workspace of somebody else', { organization: { id: 10, name: 'Theirs', founderId: 7 } }, 'made itself'],
    ['no workspace', { organization: null }, 'made itself'],
  ])('refuses %s', async (_what, more, reason) => {
    const { run, unchanged } = setup([person(1, more)]);
    await expect(run('--account', '1')).rejects.toThrow(reason);
    unchanged();
  });

  it('takes an account made with Clerk, and with passwords off no other one', async () => {
    const withClerk = person(1, { clerkId: 'user_1', password: '!sso_clerk_x' });
    for (const env of [{}, { PASSWORD_SIGN_IN: 'off' }]) {
      const { run, db } = setup([withClerk], env);
      await run('--account', '1');
      expect(db.user.update.mock.calls).toEqual([[{ where: { id: 1 }, data: { role: 'ceo', isStaff: true } }]]);
    }
    const { run, unchanged } = setup([person(1)], { PASSWORD_SIGN_IN: 'off' });
    await expect(run('--account', '1')).rejects.toThrow('Nobody can sign in to account 1 with Clerk');
    unchanged();
  });

  it('never chooses an account itself', async () => {
    const { run, unchanged } = setup([person(1)]);
    for (const args of [[], ['--account'], ['--account', '0'], ['--account', '1x'], ['--account', '1', '2'], ['--list', '1'], ['--account', '1', '--second-owner', 'x']]) {
      await expect(run(...args)).rejects.toThrow('Nothing was changed');
    }
    await expect(run('--account', '5')).rejects.toThrow('no account 5');
    unchanged();
  });
});

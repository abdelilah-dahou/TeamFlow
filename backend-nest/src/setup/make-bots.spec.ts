import { BOTS } from '../bot-relay/bots.js';
import { findBotWorkspace, makeBots } from './make-bots.js';

const seatOf = (organizationId: number, more: object = {}) => ({ organizationId, role: 'ceo', status: 'active', ...more });
const owner = (more: object = {}) => ({
  id: 7, email: 'owner@example.test', password: '!sso', clerkId: 'user_1', agentKey: '', isStaff: true, isActive: true, userStatus: 'active',
  foundedWorkspaces: [{ id: 70, name: 'Studio' }], memberships: [seatOf(70)], ...more,
});

function setup(person: object | null, seats: object[] = [], workspaces: object[] = []) {
  const screen: string[] = [];
  const db: any = {
    $executeRaw: vi.fn(),
    $transaction: (work: any) => work(db),
    user: { findUnique: async () => person, findMany: vi.fn(async () => seats) },
    customAgent: { create: vi.fn() },
    organization: { findMany: async () => workspaces },
  };
  const terminal: any = { say: (text: string) => screen.push(text) };
  const env = { PASSWORD_SIGN_IN: 'off', AGENT_EMAIL_DOMAIN: 'agents.example.invalid' };
  return { screen, db, run: (...args: string[]) => makeBots(db, terminal, args, env), find: () => findBotWorkspace(db, terminal) };
}

describe('seats for the Orca bots', () => {
  it('shows a plan and changes nothing', async () => {
    const { run, db, screen } = setup(owner(), [{ agentKey: 'custom-audit', name: 'Reviewer', isActive: false }]);
    await run('--plan', '--account', '7');
    expect(screen[0]).toBe('Seats for the Orca bots, in the workspace "Studio" (number 70) of "owner@example.test":');
    expect(screen).toContainEqual(expect.stringMatching(/^- audit: there already as "Reviewer", stays as it is \(turned off\)/));
    expect(screen).toContainEqual(expect.stringMatching(/^- Asta: new\. Orca bot: /));
    expect(screen.at(-1)).toMatch(/only the plan/);
    expect(db.customAgent.create).not.toHaveBeenCalled();
  });

  it('makes the missing seats in the own workspace only, and no seat may write code', async () => {
    const { run, db, screen } = setup(owner(), [{ agentKey: 'custom-audit', name: 'audit', isActive: true }]);
    await run('--account', '7');
    const made = db.customAgent.create.mock.calls.map(([{ data }]: any) => data);
    expect(made.map((data: any) => data.user.create.agentKey)).toEqual(BOTS.filter(({ slug }) => slug !== 'audit').map(({ slug }) => `custom-${slug}`));
    for (const { canWriteCode, title, createdBy, user } of made) {
      expect([canWriteCode, createdBy, user.create.organization]).toEqual([false, { connect: { id: 7 } }, { connect: { id: 70 } }]);
      expect(title.length).toBeLessThanOrEqual(120);
      expect(user.create.email).toMatch(/\+organization-70@agents\.example\.invalid$/);
      expect(user.create.password).toMatch(/^!/);
    }
    expect(screen.at(-1)).toBe('5 seat(s) made.');
  });

  it.each([
    ['nobody', null, 'no account 7'],
    ['somebody who is not the owner', owner({ isStaff: false }), 'not the owner'],
    ['an agent', owner({ agentKey: 'pm' }), 'not the owner'],
    ['a closed account', owner({ isActive: false }), 'Nobody can sign in'],
    ['an account without Clerk where only Clerk counts', owner({ clerkId: null, password: 'pbkdf2_x' }), 'Nobody can sign in'],
    ['a workspace of somebody else', owner({ foundedWorkspaces: [] }), 'has 0 workspaces'],
    ['a workspace they left', owner({ memberships: [] }), 'has 0 workspaces'],
    ['a workspace where they lost the lead', owner({ memberships: [seatOf(70, { role: 'member' })] }), 'has 0 workspaces'],
    ['two workspaces', owner({ foundedWorkspaces: [{ id: 70 }, { id: 71 }], memberships: [seatOf(70), seatOf(71)] }), 'has 2 workspaces'],
  ])('refuses %s', async (_what, person, reason) => {
    const { run, db } = setup(person);
    for (const args of [['--account', '7'], ['--plan', '--account', '7']]) await expect(run(...args)).rejects.toThrow(reason);
    expect(db.customAgent.create).not.toHaveBeenCalled();
  });

  it('never chooses an account itself', async () => {
    const { run } = setup(owner());
    for (const args of [[], ['--plan'], ['--account'], ['--account', '0'], ['--account', '7x'], ['--account', '7', '--plan'], ['--account', '7', '8']]) {
      await expect(run(...args)).rejects.toThrow('Nothing was changed');
    }
  });
});

describe('the workspace of the relay', () => {
  const workspace = (id: number, founderId: number, leads: number[]) => ({ id, founderId, memberships: leads.map((userId) => ({ userId })) });

  it('is the one the owner made, with seats for bots', async () => {
    const { find, screen } = setup(null, [], [workspace(70, 7, [7, 8])]);
    await find();
    expect(screen).toEqual(['bot workspace: 70']);
  });

  it('stops when there is none, or more than one', async () => {
    await expect(setup(null).find()).rejects.toThrow('Use make-owner, then make-bots');
    await expect(setup(null, [], [workspace(70, 7, [8])]).find()).rejects.toThrow('Use make-owner, then make-bots');
    await expect(setup(null, [], [workspace(70, 7, [7]), workspace(80, 8, [8])]).find()).rejects.toThrow('2 workspaces');
  });
});

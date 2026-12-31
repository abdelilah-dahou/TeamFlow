import { checkFunctionData } from '../../../test/function-data.js';
import { agentEmail, agentUser } from './agent-users.js';
import { AGENT_ALIASES } from './aliases.js';
import { detectDirectives, extractAgentTags, isQuestion } from './mentions.js';
import { agentKeyFromIdentifier, agentRoster, agentSpec, resolveAgentKey } from './registry.js';
import { AGENT_SEATS } from './seats.js';

/** The data uses Python's names: emailLocal is email_local there. */
const pythonNames = (seat: object) =>
  Object.fromEntries(
    Object.entries(seat).map(([key, value]) => [key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`), value]),
  );

checkFunctionData('registry', {
  agent_seats: () => Object.fromEntries(AGENT_SEATS.map((seat) => [seat.key, pythonNames(seat)])),
  agent_aliases: () => AGENT_ALIASES,
  active_agent_status: agentRoster,
  resolve_agent_key: resolveAgentKey,
  get_agent_spec: (key: string) => pythonNames(agentSpec(key)),
  agent_key_from_identifier: agentKeyFromIdentifier,
  scoped_email: agentEmail,
  extract_agent_tags: extractAgentTags,
  detect_directives: detectDirectives,
  is_question: isQuestion,
});

it('starts workspace actions only for explicit orders', () => {
  expect(detectDirectives('Add push notifications to the dashboard')).toEqual(new Set());
  expect(detectDirectives('Write the latest test fixtures')).toEqual(new Set());
  expect(detectDirectives('How do I run the build?')).toEqual(new Set());
  expect(detectDirectives('Pull the latest changes, then run the build and push the branch')).toEqual(
    new Set(['pull', 'build', 'push']),
  );
});

describe('agent accounts', () => {
  const unique = Object.assign(new Error('unique'), { code: 'P2002' });
  function setup(...found: unknown[]) {
    const user = {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn(async ({ data }: any) => ({ id: 40, ...data })),
    };
    for (const row of found) user.findFirst.mockResolvedValueOnce(row);
    return { user, deps: { db: { user }, env: { AGENT_EMAIL_DOMAIN: 'agents.example.test' } } as any };
  }

  it('makes a built-in agent at first use, one per workspace, that cannot sign in', async () => {
    const { deps, user } = setup();
    const first = await agentUser(deps, 'backend', 1);
    const second = await agentUser(deps, 'backend_core', 2);
    expect(first).toMatchObject({ agentKey: 'backend_core', role: 'backend', organizationId: 1 });
    expect(first.email).toBe('backend1+organization-1@agents.example.test');
    expect(second.email).toBe('backend1+organization-2@agents.example.test');
    expect(first.password).toMatch(/^!/);
    expect(user.create).toHaveBeenCalledTimes(2);
  });

  it('uses the account that is there, also when another run made it a moment ago', async () => {
    const existing = { id: 9, agentKey: 'qa' };
    expect(await agentUser(setup(existing).deps, 'qa', 1)).toBe(existing);
    const race = setup(null, existing);
    race.user.create.mockRejectedValue(unique);
    expect(await agentUser(race.deps, 'qa', 1)).toBe(existing);
  });

  it("never takes over a person's account", async () => {
    const { deps, user } = setup();
    user.create.mockRejectedValue(unique);
    await expect(agentUser(deps, 'qa', 1)).rejects.toThrow('belongs to another account');
  });

  it('never replaces a custom agent by another one', async () => {
    const { deps, user } = setup();
    await expect(agentUser(deps, 'custom-3f2a', 1)).rejects.toThrow('no agent "custom-3f2a"');
    expect(user.findFirst).toHaveBeenCalledWith({ where: { agentKey: 'custom-3f2a', organizationId: 1 } });
    expect(user.create).not.toHaveBeenCalled();
  });
});

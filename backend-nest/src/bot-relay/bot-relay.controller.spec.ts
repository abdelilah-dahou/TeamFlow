import { BotHandoffController, BotRelayController } from './bot-relay.controller.js';

const user = { id: 7, organizationId: 3, role: 'ceo' };
const HANDOFF = '00000000-0000-4000-8000-000000000001';

function setup(response: { status: number; data: unknown }) {
  const axiosRef = {
    get: vi.fn().mockResolvedValue(response),
    post: vi.fn().mockResolvedValue(response),
  };
  const http = { axiosRef } as any;
  return { axiosRef, people: new BotHandoffController(http), relay: new BotRelayController(http) };
}

beforeEach(() => {
  vi.stubEnv('PYTHON_AI_SERVICE_URL', 'http://python.test');
  vi.stubEnv('PYTHON_AI_JWT_SECRET', 'a-bridge-secret-of-at-least-32-characters');
});
afterEach(() => vi.unstubAllEnvs());

it('sends a ticket as the person who asked and forwards the confirmed hash', async () => {
  const { people, axiosRef } = setup({ status: 201, data: { can_send: true } });
  expect(await people.show(4, user)).toEqual({ can_send: true });
  const payload = { content_hash: 'a'.repeat(64) };
  await people.send(4, payload, user);
  const [url, sentBody, options] = axiosRef.post.mock.calls[0];
  expect(url).toBe('http://python.test/api/agents/bots/4/');
  expect(sentBody).toEqual(payload);
  expect(options.headers.Authorization).toMatch(/^Bearer ey/);
  await expect(people.send(4, payload, { ...user, organizationId: null })).rejects.toThrow();
  expect(axiosRef.post).toHaveBeenCalledTimes(1);
});

it("passes on the relay's own credentials, never a service token", async () => {
  const { relay, axiosRef } = setup({ status: 200, data: { handoff: null } });
  await relay.claim({ relay_id: 'r' }, 'Bearer relay-secret');
  await relay.report(HANDOFF, { relay_id: 'r', result: 'sent' });
  expect(axiosRef.post.mock.calls.map(([url, , options]) => [url, options.headers])).toEqual([
    ['http://python.test/api/agents/bot-relay/claim/', { Authorization: 'Bearer relay-secret' }],
    [`http://python.test/api/agents/bot-relay/${HANDOFF}/`, { Authorization: '' }],
  ]);
});

it.each([400, 403, 404, 409, 429])('passes a %s refusal on with its reason', async (status) => {
  const { relay } = setup({ status, data: { detail: 'The reason' } });
  const error = await relay.claim({}, 'Bearer wrong').catch((e) => e);
  expect(error.getStatus()).toBe(status);
  expect(JSON.stringify(error.getResponse())).toContain('The reason');
});

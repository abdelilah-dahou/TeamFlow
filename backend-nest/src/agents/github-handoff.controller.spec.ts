import { GitHubHandoffController } from './github-handoff.controller.js';

const user = { id: 7, organizationId: 3, role: 'ceo' };

function setup(response: { status: number; data: unknown }) {
  const axiosRef = {
    get: vi.fn().mockResolvedValue(response),
    post: vi.fn().mockResolvedValue(response),
  };
  return { axiosRef, controller: new GitHubHandoffController({ axiosRef } as any) };
}

beforeEach(() => {
  vi.stubEnv('PYTHON_AI_SERVICE_URL', 'http://python.test');
  vi.stubEnv('PYTHON_AI_JWT_SECRET', 'a-bridge-secret-of-at-least-32-characters');
});
afterEach(() => vi.unstubAllEnvs());

it('sends and checks as the caller, once each', async () => {
  const { controller, axiosRef } = setup({ status: 201, data: { can_send: true } });
  expect(await controller.show(4, user)).toEqual({ can_send: true });
  await controller.send(4, user);
  await controller.check(4, user);
  expect(axiosRef.post.mock.calls.map(([url]) => url)).toEqual([
    'http://python.test/api/agents/github/4/',
    'http://python.test/api/agents/github/4/check/',
  ]);
  expect(axiosRef.post.mock.calls[0][2].headers.Authorization).toMatch(/^Bearer /);
});

it.each([400, 403, 503])('passes a %s refusal on with its reason', async (status) => {
  const { controller } = setup({ status, data: { detail: 'The reason' } });
  const error = await controller.send(4, user).catch((e) => e);
  expect(error.getStatus()).toBe(status);
  expect(JSON.stringify(error.getResponse())).toContain('The reason');
});

it('needs a workspace', async () => {
  const { controller, axiosRef } = setup({ status: 201, data: {} });
  await expect(controller.send(4, { ...user, organizationId: null })).rejects.toThrow();
  expect(axiosRef.post).not.toHaveBeenCalled();
});

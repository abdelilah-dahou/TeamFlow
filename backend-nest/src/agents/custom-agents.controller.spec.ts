import { CustomAgentsController } from './custom-agents.controller.js';

const owner = { id: 7, organizationId: 3, role: 'ceo' };
const dto = { name: 'Notes', title: 'Writes notes', instructions: 'Write notes.' };

function setup(response: { status: number; data: unknown } = { status: 200, data: { id: 1 } }) {
  const axiosRef = {
    get: vi.fn().mockResolvedValue(response),
    post: vi.fn().mockResolvedValue(response),
    patch: vi.fn().mockResolvedValue(response),
  };
  return { axiosRef, controller: new CustomAgentsController({ axiosRef } as any) };
}

beforeEach(() => {
  vi.stubEnv('PYTHON_AI_SERVICE_URL', 'http://python.test');
  vi.stubEnv('PYTHON_AI_JWT_SECRET', 'a-bridge-secret-of-at-least-32-characters');
});
afterEach(() => vi.unstubAllEnvs());

it.each(['member', 'tech_lead'])('refuses a %s before calling Django', async (role) => {
  const { controller, axiosRef } = setup();
  const user = { ...owner, role };
  await expect(controller.list(user)).rejects.toThrow('owner or admin');
  await expect(controller.create(dto, user)).rejects.toThrow('owner or admin');
  await expect(controller.update(1, {}, user)).rejects.toThrow('owner or admin');
  expect(axiosRef.get).not.toHaveBeenCalled();
  expect(axiosRef.post).not.toHaveBeenCalled();
  expect(axiosRef.patch).not.toHaveBeenCalled();
});

it('forwards changes to Django as the caller', async () => {
  const { controller, axiosRef } = setup();
  expect(await controller.update(4, { is_active: false }, owner)).toEqual({ id: 1 });
  const [url, body, options] = axiosRef.patch.mock.calls[0];
  expect(url).toBe('http://python.test/api/agents/custom/4/');
  expect(body).toEqual({ is_active: false });
  expect(options.headers.Authorization).toMatch(/^Bearer /);
});

it('passes a validation error through', async () => {
  const { controller } = setup({ status: 400, data: { name: ['Already exists.'] } });
  await expect(controller.create(dto, owner)).rejects.toMatchObject({
    status: 400,
    response: { name: ['Already exists.'] },
  });
});

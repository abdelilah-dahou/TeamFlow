import { DeploymentsService } from './deployments.service.js';

const devops = { id: 5, organizationId: 3, role: 'devops', name: 'Joan', email: 'joan@example.invalid' };
const project = { id: 9, organizationId: 3, name: 'Payments', githubRepo: 'acme/payments' };
const released = { id: 40, organizationId: 3, projectId: 9, status: 'success', environment: 'staging', branch: 'main', commitSha: 'abc1234' };
const NOT_CONFIGURED = "No deployment provider is configured for the 'staging' environment.";

function setup(target: any = released) {
  let row: any;
  const deployment = {
    findUnique: vi.fn(async ({ where }: any) => (where.id === 44 ? row : target)),
    create: vi.fn(async ({ data }: any) => (row = { id: 44, durationSeconds: 0, finishedAt: null, ...data })),
    update: vi.fn(async ({ data }: any) => (row = { ...row, ...data })),
  };
  const prisma: any = {
    project: { findFirst: vi.fn().mockResolvedValue(project) },
    user: { findMany: vi.fn().mockResolvedValue([{ id: 1 }, { id: 2 }]) },
    notification: { createMany: vi.fn().mockResolvedValue({ count: 2 }) },
    deployment,
    $queryRaw: vi.fn(),
    $transaction: (work: any) => work(prisma),
  };
  return { prisma, service: new DeploymentsService(prisma) };
}

const hook = vi.fn();
beforeEach(() => {
  hook.mockReset().mockResolvedValue(new Response('accepted', { status: 202 }));
  vi.stubGlobal('fetch', hook);
  vi.stubEnv('DEPLOY_HOOK_URL_STAGING', 'https://deploy.example.invalid/staging');
  vi.stubEnv('DEPLOY_HOOK_SECRET', 'hook-secret');
  vi.stubEnv('DEPLOY_HOOK_WORKSPACE_ID', '3');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('rejects members before anything is sent', async () => {
  const { service } = setup();
  const member = { ...devops, role: 'member' };
  await expect(service.create({ project: 9 }, member)).rejects.toThrow('Only DevOps');
  await expect(service.rollback(40, member)).rejects.toThrow('Only DevOps');
  expect(hook).not.toHaveBeenCalled();
});

it('requires a visible project in the caller workspace', async () => {
  const { service, prisma } = setup();
  prisma.project.findFirst.mockResolvedValue(null);
  await expect(service.create({ project: 9 }, devops)).rejects.toThrow('Project not found');
  await expect(service.findOne(40, { id: 8, organizationId: 3, role: 'member' })).rejects.toThrow('Project not found');
  expect(hook).not.toHaveBeenCalled();
});

it('says "not configured" without a hook, and records nothing', async () => {
  const { service, prisma } = setup();
  vi.stubEnv('DEPLOY_HOOK_URL_STAGING', '');
  await expect(service.create({ project: 9 }, devops)).rejects.toMatchObject({ status: 503, message: NOT_CONFIGURED });
  await expect(service.rollback(40, devops)).rejects.toMatchObject({ status: 503, message: NOT_CONFIGURED });
  expect(prisma.deployment.create).not.toHaveBeenCalled();
  expect(prisma.notification.createMany).not.toHaveBeenCalled();
});

it('starts a deployment and tells the team, except the person who asked', async () => {
  const { service, prisma } = setup();
  const result = await service.create({ project: 9, commit_sha: ' abc1234 ' }, devops);
  expect(result).toMatchObject({
    id: 44, project: 9, project_name: 'Payments', status: 'in_progress', commit_sha: 'abc1234', triggered_by: 5,
    triggered_by_name: 'Joan', finished_at: null,
  });
  expect(JSON.parse(hook.mock.calls[0][1].body)).toMatchObject({ action: 'deploy', deployment_id: 44, github_repo: 'acme/payments' });
  expect(prisma.user.findMany.mock.calls[0][0].where.id).toEqual({ not: 5 });
  const shared = {
    actorId: 5, organizationId: 3, link: '/deployments', title: 'Deployment in_progress: Payments (staging)',
    message: 'Joan requested a deployment of main to staging.',
  };
  expect(prisma.notification.createMany).toHaveBeenCalledWith({ data: [{ ...shared, recipientId: 1 }, { ...shared, recipientId: 2 }] });
});

it('reports a provider rejection as 502 with the recorded deployment', async () => {
  hook.mockResolvedValue(new Response('boom', { status: 500 }));
  await expect(setup().service.create({ project: 9 }, devops)).rejects.toMatchObject({
    status: 502, response: { deployment: { id: 44, status: 'failed' } },
  });
});

it('does not fail a started deployment because of its notifications', async () => {
  const { service, prisma } = setup();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  prisma.notification.createMany.mockRejectedValue(new Error('down'));
  expect(await service.create({ project: 9 }, devops)).toMatchObject({ status: 'in_progress' });
});

it('rolls back to the recorded release', async () => {
  const { service, prisma } = setup();
  expect(await service.rollback(40, devops)).toMatchObject({ id: 44, status: 'in_progress', commit_sha: 'abc1234' });
  expect(JSON.parse(hook.mock.calls[0][1].body)).toMatchObject({ action: 'rollback', commit_sha: 'abc1234', deployment_id: 44 });
  expect(prisma.notification.createMany.mock.calls[0][0].data[0]).toMatchObject({
    title: 'Rollback in_progress: Payments (staging)', message: 'Joan requested a rollback to abc1234.',
  });
});

it.each([
  ['another workspace', { ...released, organizationId: 99 }, 404],
  ['a failed deployment', { ...released, status: 'failed' }, 400],
  ['a deployment without a commit', { ...released, commitSha: '' }, 400],
])('does not roll back %s', async (_, target, status) => {
  await expect(setup(target).service.rollback(40, devops)).rejects.toMatchObject({ status });
  expect(hook).not.toHaveBeenCalled();
});

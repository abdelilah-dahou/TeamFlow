import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import request from 'supertest';

// The compiled app with its real setup, a fake database and no Django service.
describe('HTTP setup and features that are not available yet', () => {
  let app: NestExpressApplication;
  let access: string;
  const owner = {
    id: 1,
    organizationId: 10,
    role: 'ceo',
    agentKey: '',
    isActive: true,
    isStaff: true,
    memberships: [{ organizationId: 10, role: 'ceo' }],
  };
  const project = { id: 5, organizationId: 10, ownerId: 1, githubRepo: 'acme/shop', members: [] };
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue(owner) },
    refreshSession: { findFirst: vi.fn().mockResolvedValue({ rotatedAt: null }) },
    project: { findFirst: vi.fn().mockResolvedValue(project), findUnique: vi.fn().mockResolvedValue(project) },
    task: { findFirst: vi.fn().mockResolvedValue({ id: 7, project, assignee: null }) },
    deployment: { findUnique: vi.fn().mockResolvedValue({ id: 3, organizationId: 10, projectId: 5 }) },
  };

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'http-test-access-secret-'.repeat(3));
    vi.stubEnv('JWT_REFRESH_SECRET', 'http-test-refresh-secret-'.repeat(3));
    vi.stubEnv('CORS_ALLOWED_ORIGINS', 'http://web.test');
    vi.stubEnv('PYTHON_AI_SERVICE_URL', '');
    vi.stubEnv('ALLOW_MOCK_BILLING', '');
    const compiled = '../dist';
    const { AppModule } = (await import(`${compiled}/app.module.js`)) as typeof import('../src/app.module.js');
    const { PrismaService } = (await import(
      `${compiled}/prisma/prisma.service.js`
    )) as typeof import('../src/prisma/prisma.service.js');
    const { configureApp } = (await import(`${compiled}/configure-app.js`)) as typeof import('../src/configure-app.js');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prisma)
      .compile();
    app = configureApp(module.createNestApplication<NestExpressApplication>());
    // Stands in for the two signed routes, which later steps add.
    const echo = (req: Request & { rawBody?: Buffer }, res: Response) =>
      res.json({ raw: req.rawBody?.toString() ?? null });
    app.use('/api/billing/webhook', echo);
    app.use('/api/deployments/3/provider_callback', echo);
    app.use('/api/echo', echo);
    await app.init();
    access = new JwtService().sign(
      { user_id: 1, token_type: 'access', sid: 'session-1' },
      { secret: process.env.JWT_SECRET, expiresIn: '5m' },
    );
  });
  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });

  it.each([
    ['get', 'agents/status'],
    ['post', 'agents/dispatch/7/'],
    ['post', 'agents/swarm-chain/7/'],
    ['post', 'agents/ingest-rag/'],
    ['get', 'agents/approvals/'],
    ['post', 'agents/approvals/1/approve/'],
    ['get', 'agents/custom/'],
    ['get', 'agents/bots/7/'],
    ['post', 'agents/bot-relay/claim/'],
    ['get', 'queues/metrics/'],
    ['get', 'integrations/github/'],
    ['post', 'projects/5/pm_generate_tasks/', { plan: 'a plan' }],
    ['post', 'projects/5/devops_create_repo/', {}],
    ['post', 'deployments/', { project: 5 }],
    ['post', 'deployments/3/rollback/'],
    ['post', 'billing/customer-portal/', { return_url: 'http://web.test/settings' }],
  ] as const)('answers a clear 503: %s %s', async (method, path, body?: object) => {
    const client = request(app.getHttpServer());
    const response = await client[method](`/api/${path}`)
      .auth(access, { type: 'bearer' })
      .send(body ?? {});
    expect(response.body.message).toBe('This feature is not available in this version of TeamFlow yet.');
    expect(response.status).toBe(503);
  });

  it('refuses a code agent in a project without a repository, before anything else', async () => {
    prisma.task.findFirst.mockResolvedValueOnce({ id: 7, project: { githubRepo: '' }, assignee: null } as any);
    const response = await request(app.getHttpServer())
      .post('/api/agents/dispatch/7')
      .auth(access, { type: 'bearer' })
      .expect(400);
    expect(response.body.detail).toContain('GitHub repository');
  });

  it('keeps the exact body of signed routes, and of no other', async () => {
    const body = '{"a" : 1}';
    const send = (path: string) =>
      request(app.getHttpServer()).post(path).set('content-type', 'application/json').send(body);
    expect((await send('/api/billing/webhook/')).body.raw).toBe(body);
    expect((await send('/api/deployments/3/provider_callback/')).body.raw).toBe(body);
    expect((await send('/api/echo')).body.raw).toBeNull();
  });

  it('allows only the configured web origin and hides the server name', async () => {
    const response = await request(app.getHttpServer()).get('/api').set('origin', 'http://web.test').expect(200);
    expect(response.headers['access-control-allow-origin']).toBe('http://web.test');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });

  it('keeps the background self-test for platform staff', async () => {
    await request(app.getHttpServer()).post('/api/system/self-test').expect(401);
    prisma.user.findUnique.mockResolvedValueOnce({ ...owner, isStaff: false });
    await request(app.getHttpServer()).post('/api/system/self-test').auth(access, { type: 'bearer' }).expect(403);
  });
});

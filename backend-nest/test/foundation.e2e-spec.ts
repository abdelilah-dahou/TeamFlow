import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import request from 'supertest';
import { fakeLimits } from './fake-limits.js';

// The compiled app with its real setup, a fake database and no Django service.
describe('HTTP setup', () => {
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
  const limits = fakeLimits();
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue(owner) },
    refreshSession: { findFirst: vi.fn().mockResolvedValue({ rotatedAt: null }) },
    project: { findFirst: vi.fn().mockResolvedValue(project), findUnique: vi.fn().mockResolvedValue(project) },
    approvalRequest: { findMany: vi.fn().mockResolvedValue([]) },
    task: { findFirst: vi.fn().mockResolvedValue({ id: 7, project, assignee: null }) },
    organization: { findUnique: vi.fn().mockResolvedValue({ aiAllowed: true }) },
    $queryRaw: vi.fn(limits.countHit),
  };

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'http-test-access-secret-'.repeat(3));
    vi.stubEnv('JWT_REFRESH_SECRET', 'http-test-refresh-secret-'.repeat(3));
    vi.stubEnv('CORS_ALLOWED_ORIGINS', 'http://web.test');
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
    // Stands in for the signed billing route, to see the body it is given.
    const echo = (req: Request & { rawBody?: Buffer }, res: Response) =>
      res.json({ raw: req.rawBody?.toString() ?? null });
    app.use('/api/billing/webhook', echo);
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

  it('logs an unexpected error as clean text only, and answers a plain 500', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const nest = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
    const config = { headers: { Authorization: 'Bearer odd-value' } };
    prisma.task.findFirst.mockRejectedValueOnce(Object.assign(new Error('socket closed'), { config }));
    const response = await request(app.getHttpServer())
      .post('/api/agents/dispatch/7')
      .auth(access, { type: 'bearer' })
      .expect(500);
    const logged = [...log.mock.calls.flat(), ...nest.mock.calls.map(([text]) => text)];
    log.mockRestore();
    nest.mockRestore();
    expect(response.body).toEqual({ statusCode: 500, message: 'Internal server error' });
    expect(logged).toEqual([expect.stringMatching(/^Unexpected error while answering a request\. Error: socket closed\n\s+at /)]);
  });

  it('refuses a code agent in a project without a repository, before anything else', async () => {
    prisma.task.findFirst.mockResolvedValueOnce({ id: 7, project: { githubRepo: '' }, assignee: null } as any);
    const response = await request(app.getHttpServer())
      .post('/api/agents/dispatch/7')
      .auth(access, { type: 'bearer' })
      .expect(400);
    expect(response.body.detail).toContain('GitHub repository');
  });

  it('lists the releases of the own workspace only', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/agents/approvals/?status=pending')
      .auth(access, { type: 'bearer' })
      .expect(200);
    expect(response.body).toEqual([]);
    expect(prisma.approvalRequest.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 10, status: 'pending', task: expect.anything() } }),
    );
  });

  it('keeps the exact body of signed routes, and of no other', async () => {
    const body = '{"a" : 1}';
    const send = (path: string) =>
      request(app.getHttpServer()).post(path).set('content-type', 'application/json').send(body);
    expect((await send('/api/billing/webhook/')).body.raw).toBe(body);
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

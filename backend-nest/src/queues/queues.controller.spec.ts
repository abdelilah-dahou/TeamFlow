import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { QueuesController } from './queues.controller.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QueuesService } from './queues.service.js';

const ROUTES: ['get' | 'post', string, string, unknown[]][] = [
  ['get', '/queues/metrics', 'metrics', []],
  ['get', '/queues/dlq', 'list', [{}]],
  ['get', '/queues/dlq/4', 'detail', [4]],
  ['post', '/queues/dlq/4/replay', 'replay', [4]],
  ['post', '/queues/dlq/replay-all', 'replayAll', []],
  ['post', '/queues/dlq/purge-all', 'purgeAll', []],
  ['post', '/queues/simulate-failure', 'simulateFailure', [undefined]],
];

describe('queue routes', () => {
  let app: INestApplication;
  let user: Record<string, unknown>;
  const queues = Object.fromEntries(ROUTES.map(([, , name]) => [name, vi.fn(async () => ({ ok: true }))]));

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'limits-test-'.repeat(4));
    const module = await Test.createTestingModule({
      controllers: [QueuesController],
      providers: [
        { provide: QueuesService, useValue: queues },
        { provide: PrismaService, useValue: { $queryRaw: async () => [{ hits: 1, wait: 60 }] } },
      ],
    })
      // Sign-in itself (401) is covered by the HTTP test of the whole app.
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate: (context: any) => {
          context.switchToHttp().getRequest().user = user;
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    user = { id: 1, organizationId: 3, role: 'ceo', isStaff: true };
  });

  const call = (method: 'get' | 'post', path: string) => request(app.getHttpServer())[method](path);

  it.each(ROUTES)('%s %s works for platform staff', async (method, path, name, args) => {
    const response = await call(method, `${path}/`);
    expect(response.ok).toBe(true);
    expect(response.body).toEqual({ ok: true });
    expect(queues[name]).toHaveBeenCalledWith(...args);
  });

  it.each(ROUTES)('%s %s refuses workspace owners and admins who are not staff', async (method, path, name) => {
    for (const role of ['ceo', 'admin', 'member']) {
      user = { id: 2, organizationId: 3, role, isStaff: false };
      await call(method, path).expect(403);
    }
    user = { id: 2, organizationId: 3, role: 'ceo', isStaff: false, isSuperuser: true };
    await call(method, path).expect(403);
    expect(queues[name]).not.toHaveBeenCalled();
  });

  it('passes the filters on and rejects bad ones', async () => {
    await call('get', '/queues/dlq?status=pending&limit=100').expect(200);
    expect(queues.list).toHaveBeenCalledWith({ status: 'pending', limit: 100 });
    for (const query of ['status=lost', 'limit=0', 'limit=101', 'limit=x', 'other=1']) {
      await call('get', `/queues/dlq?${query}`).expect(400);
    }
    await call('get', '/queues/dlq/abc').expect(400);
    await call('post', '/queues/simulate-failure').send({ message: 'x'.repeat(501) }).expect(400);
  });
});

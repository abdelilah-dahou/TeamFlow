import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { QueuesController } from './queues.controller.js';

const ROUTES: ['get' | 'post', string, string][] = [
  ['get', '/queues/metrics', '/api/queues/metrics/'],
  ['get', '/queues/dlq', '/api/queues/dlq/'],
  ['get', '/queues/dlq/4', '/api/queues/dlq/4/'],
  ['post', '/queues/dlq/4/replay', '/api/queues/dlq/4/replay/'],
  ['post', '/queues/dlq/replay-all', '/api/queues/dlq/replay-all/'],
  ['post', '/queues/dlq/purge-all', '/api/queues/dlq/purge-all/'],
  ['post', '/queues/simulate-failure', '/api/queues/simulate-failure/'],
];

describe('queue routes', () => {
  let app: INestApplication;
  let user: Record<string, unknown>;
  const axiosRef = { get: vi.fn(), post: vi.fn() };

  beforeAll(async () => {
    vi.stubEnv('PYTHON_AI_SERVICE_URL', 'http://python.test');
    vi.stubEnv('PYTHON_AI_JWT_SECRET', 'a-bridge-secret-of-at-least-32-characters');
    const module = await Test.createTestingModule({
      controllers: [QueuesController],
      providers: [{ provide: HttpService, useValue: { axiosRef } }],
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
    axiosRef.get.mockResolvedValue({ status: 200, data: { ok: true } });
    axiosRef.post.mockResolvedValue({ status: 200, data: { ok: true } });
  });

  const call = (method: 'get' | 'post', path: string) => request(app.getHttpServer())[method](path);

  it.each(ROUTES)('%s %s reaches Django as the caller', async (method, path, target) => {
    const response = await call(method, `${path}/`);
    expect(response.ok).toBe(true);
    expect(response.body).toEqual({ ok: true });
    const args = axiosRef[method].mock.calls[0];
    expect(args[0]).toBe(`http://python.test${target}`);
    expect(args.at(-1).headers.Authorization).toMatch(/^Bearer /);
  });

  it.each(ROUTES)('%s %s refuses workspace owners and admins who are not staff', async (method, path) => {
    for (const role of ['ceo', 'admin', 'member']) {
      user = { id: 2, organizationId: 3, role, isStaff: false };
      await call(method, path).expect(403);
    }
    user = { id: 2, organizationId: 3, role: 'ceo', isStaff: false, isSuperuser: true };
    await call(method, path).expect(403);
    expect(axiosRef[method]).not.toHaveBeenCalled();
  });

  it('passes the filters on and rejects bad ones', async () => {
    await call('get', '/queues/dlq?status=pending&limit=100').expect(200);
    expect(axiosRef.get.mock.calls[0][0]).toBe('http://python.test/api/queues/dlq/?status=pending&limit=100');
    axiosRef.get.mockClear();
    for (const query of ['status=lost', 'limit=0', 'limit=101', 'limit=x']) {
      await call('get', `/queues/dlq?${query}`).expect(400);
    }
    await call('get', '/queues/dlq/abc').expect(400);
    expect(axiosRef.get).not.toHaveBeenCalled();
  });

  it('keeps the reason a replay was refused and hides Django crashes', async () => {
    axiosRef.post.mockResolvedValue({ status: 400, data: { success: false, error: 'Unregistered task' } });
    const refused = await call('post', '/queues/dlq/4/replay').expect(400);
    expect(refused.body.error).toBe('Unregistered task');
    axiosRef.get.mockResolvedValue({ status: 500, data: 'Traceback' });
    const crashed = await call('get', '/queues/metrics').expect(502);
    expect(JSON.stringify(crashed.body)).not.toContain('Traceback');
  });
});

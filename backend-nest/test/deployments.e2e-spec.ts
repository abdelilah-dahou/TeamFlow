import 'reflect-metadata';
import { createHmac } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

// The compiled app with its real setup and a fake database.
describe('deployment provider callback over HTTP', () => {
  const SECRET = 'http-test-deploy-secret';
  const PATH = '/api/deployments/3/provider_callback/';
  let app: NestExpressApplication;
  let row: any;
  const deployment = {
    findUnique: vi.fn(async ({ where }: any) => (where.id === 3 ? { ...row } : null)),
    update: vi.fn(async ({ data }: any) => (row = { ...row, ...data })),
  };
  const prisma: any = { deployment, $queryRaw: vi.fn(), $transaction: (work: any) => work(prisma) };

  beforeAll(async () => {
    vi.stubEnv('JWT_SECRET', 'http-test-access-secret-'.repeat(3));
    vi.stubEnv('JWT_REFRESH_SECRET', 'http-test-refresh-secret-'.repeat(3));
    vi.stubEnv('CORS_ALLOWED_ORIGINS', 'http://web.test');
    vi.stubEnv('DEPLOY_HOOK_SECRET', SECRET);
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
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
    vi.unstubAllEnvs();
  });
  beforeEach(() => {
    row = { id: 3, status: 'in_progress', commitSha: '', logs: '', startedAt: new Date(), finishedAt: null };
    deployment.update.mockClear();
  });

  const sign = (body: string, secret = SECRET) => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
  const send = (body: string, signature?: string, path = PATH) => {
    const call = request(app.getHttpServer()).post(path).set('content-type', 'application/json');
    return (signature === undefined ? call : call.set('X-TeamFlow-Signature', signature)).send(body);
  };

  it('needs no sign-in, and checks the signature over the exact bytes', async () => {
    const body = '{ "deployment_id":3, "status" : "success",\n "logs":"déployé 🚀" }';
    expect((await send(body, sign(JSON.stringify(JSON.parse(body))))).status).toBe(401);
    const answer = await send(body, sign(body));
    expect([answer.status, answer.body]).toEqual([200, { id: 3, status: 'success' }]);
    expect(row.logs).toContain('déployé 🚀');
  });

  it('refuses a missing and a wrong signature', async () => {
    const body = '{"status":"success"}';
    for (const signature of [undefined, '', 'sha256=bad', sign(body, 'other')]) {
      const answer = await send(body, signature);
      expect([answer.status, answer.body]).toEqual([401, { detail: 'Invalid signature.' }]);
    }
    expect(deployment.update).not.toHaveBeenCalled();
  });

  it('answers 409 to a repeated and to a late report, and keeps the first result', async () => {
    const body = '{"deployment_id":3,"status":"success"}';
    expect((await send(body, sign(body))).status).toBe(200);
    const kept = { ...row };
    for (const late of [body, '{"deployment_id":3,"status":"failed","logs":"late"}', '{"deployment_id":3,"status":"in_progress"}']) {
      expect((await send(late, sign(late))).status).toBe(409);
    }
    expect(row).toEqual(kept);
  });

  it('answers 400 to a body that is no report, 404 to an unknown deployment', async () => {
    expect((await send('hello', sign('hello'))).status).toBe(400);
    expect((await send('[]', sign('[]'))).status).toBe(400);
    expect((await send('{"status":"success"}', sign('{"status":"success"}'), PATH.replace('3', '4'))).status).toBe(404);
  });
});

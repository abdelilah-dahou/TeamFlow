import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PlatformController } from './platform.controller.js';
import { PlatformService } from './platform.service.js';

const row = (aiAllowed: boolean) => ({
  id: 4, name: 'Shop', createdAt: new Date('2026-01-01T00:00:00Z'), aiAllowed, founder: { email: 'nora@example.test' }, _count: { memberships: 2 },
});
const shown = { id: 4, name: 'Shop', founder: 'nora@example.test', members: 2, created_at: '2026-01-01T00:00:00.000Z' };

describe('workspaces, for platform staff', () => {
  let app: INestApplication;
  let user: object;
  const organization = {
    count: vi.fn(async () => 1),
    findMany: vi.fn(async () => [row(false)]),
    updateMany: vi.fn(async ({ where }: any) => ({ count: where.id === 4 ? 1 : 0 })),
    findUniqueOrThrow: vi.fn(async () => row(organization.updateMany.mock.calls.at(-1)![0].data.aiAllowed)),
  };

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      controllers: [PlatformController],
      providers: [PlatformService, { provide: PrismaService, useValue: { organization } }],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({ canActivate: (context: any) => Boolean((context.switchToHttp().getRequest().user = user)) })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => {
    vi.clearAllMocks();
    user = { id: 1, role: 'member', isStaff: true };
  });
  afterEach(() => vi.unstubAllEnvs());
  const http = () => request(app.getHttpServer());

  it('lists them with the state of their agents, and finds one by its name or its people', async () => {
    const { body } = await http().get('/platform/workspaces').expect(200);
    expect(body).toEqual({ ai_access: 'approved', total: 1, workspaces: [{ ...shown, ai_allowed: false }] });
    expect(organization.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: {}, take: 100 }));
    await http().get('/platform/workspaces?search=%20nora%20').expect(200);
    const contains = { contains: 'nora', mode: 'insensitive' };
    expect(organization.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({ where: { OR: [{ name: contains }, { memberships: { some: { status: 'active', user: { email: contains } } } }] } }),
    );
    vi.stubEnv('AI_ACCESS_MODE', 'all');
    expect((await http().get('/platform/workspaces')).body.ai_access).toBe('all');
  });

  it('allows and stops the agents of one workspace', async () => {
    for (const ai_allowed of [true, false]) {
      const { body } = await http().patch('/platform/workspaces/4').send({ ai_allowed }).expect(200);
      expect(body).toEqual({ ...shown, ai_allowed });
    }
    await http().patch('/platform/workspaces/5').send({ ai_allowed: true }).expect(404);
    await http().patch('/platform/workspaces/4').send({ ai_allowed: 'yes' }).expect(400);
  });

  it('is closed to the owner of a workspace', async () => {
    user = { id: 2, role: 'ceo', isStaff: false };
    await http().get('/platform/workspaces').expect(403);
    await http().patch('/platform/workspaces/4').send({ ai_allowed: true }).expect(403);
    expect(organization.updateMany).not.toHaveBeenCalled();
  });
});

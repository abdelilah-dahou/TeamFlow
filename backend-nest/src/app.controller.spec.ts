import { Test, TestingModule } from '@nestjs/testing';
import { AppController } from './app.controller.js';
import { PrismaService } from './prisma/prisma.service.js';

describe('AppController', () => {
  let appController: AppController;

  const mockPrisma = {
    $queryRaw: vi.fn().mockResolvedValue([{ 1: 1 }]),
  };

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
      ],
    }).compile();

    appController = app.get<AppController>(AppController);
  });

  describe('root', () => {
    it('should return API metadata', () => {
      const root = appController.getRoot();
      expect(root.name).toBe('TeamFlow NestJS Core API');
      expect(root.version).toBe('1.0.0');
    });
  });

  describe('health', () => {
    it.each([
      [{ RELEASE_VERSION: 'a'.repeat(40), VERCEL_GIT_COMMIT_SHA: 'b' }, 'a'.repeat(12)],
      [{ RELEASE_VERSION: '', VERCEL_GIT_COMMIT_SHA: 'b' }, 'b'],
      [{ RELEASE_VERSION: '', VERCEL_GIT_COMMIT_SHA: '' }, 'unknown'],
    ])('says which version runs: %j', async (env, version) => {
      for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);
      const res: any = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn() };
      await appController.health(res);
      vi.unstubAllEnvs();
      expect(res.setHeader).toHaveBeenCalledWith('X-Api-Version', version);
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });
});

import { DailyCleanupController } from './daily-cleanup.controller.js';
import { dailyCleanup } from './daily-cleanup.js';

describe('daily clean-up', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('removes only what has run out, and fails runs older than 20 minutes', async () => {
    const now = new Date('2027-01-02T03:00:00Z');
    const db: any = {
      rateLimitBucket: { deleteMany: vi.fn().mockResolvedValue({ count: 4 }) },
      refreshSession: { deleteMany: vi.fn().mockResolvedValue({ count: 2 }) },
      agentExecutionTrace: { findMany: vi.fn().mockResolvedValue([{ id: 9, graphState: {} }]), updateMany: vi.fn() },
      approvalRequest: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const report = await dailyCleanup({ db, now: () => now, env: {}, fetch });
    expect(report).toEqual({ rate_limits: 4, sessions: 2, stuck_runs: 1, lost_releases: 0 });
    expect(db.rateLimitBucket.deleteMany).toHaveBeenCalledWith({ where: { resetsAt: { lt: now } } });
    expect(db.refreshSession.deleteMany).toHaveBeenCalledWith({ where: { expiresAt: { lt: now } } });
    expect(db.agentExecutionTrace.findMany.mock.calls[0][0].where).toEqual({
      status: 'running',
      createdAt: { lt: new Date('2027-01-02T02:40:00Z') },
    });
  });

  it.each([
    ['no secret is configured', '', 'Bearer '],
    ['the secret is too short', 'short', 'Bearer short'],
    ['the caller has another one', 'ci-secret-cron-0123456789', 'Bearer ci-secret-cron-9876543210'],
    ['the caller has none', 'ci-secret-cron-0123456789', undefined],
  ])('refuses the call when %s', (_when, secret, header) => {
    vi.stubEnv('CRON_SECRET', secret);
    expect(() => new DailyCleanupController().run(header)).toThrow('Unauthorized');
  });
});

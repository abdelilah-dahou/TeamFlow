import { RefreshTokenStore } from './refresh-token.store.js';

function setup() {
  const refreshSession = {
    create: vi.fn(),
    findFirst: vi.fn().mockResolvedValue(null),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    deleteMany: vi.fn(),
  };
  return { refreshSession, store: new RefreshTokenStore({ refreshSession } as any) };
}

it('stores a fingerprint instead of the refresh token', async () => {
  const { refreshSession, store } = setup();
  await store.record('jti-1', 7, 'secret.refresh.token', new Date());
  const { data } = refreshSession.create.mock.calls[0][0];
  expect(data).toMatchObject({ jti: 'jti-1', userId: 7 });
  expect(data.tokenHash).toMatch(/^[0-9a-f]{64}$/);
  expect(JSON.stringify(data)).not.toContain('secret.refresh.token');
});

it('reports unknown, active, and revoked sessions', async () => {
  const { refreshSession, store } = setup();
  expect(await store.status('missing')).toBe('unknown');
  refreshSession.findFirst.mockResolvedValueOnce({ rotatedAt: null });
  expect(await store.status('live')).toBe('active');
  refreshSession.findFirst.mockResolvedValueOnce({ rotatedAt: new Date() });
  expect(await store.status('used')).toBe('revoked');
  expect(refreshSession.findFirst.mock.calls[0][0].where.expiresAt.gt).toBeInstanceOf(Date);
});

it('consumes a refresh token only once', async () => {
  const { refreshSession, store } = setup();
  expect(await store.rotate('jti-1')).toBe(true);
  refreshSession.updateMany.mockResolvedValueOnce({ count: 0 });
  expect(await store.rotate('jti-1')).toBe(false);
  expect(refreshSession.updateMany.mock.calls[0][0].where).toEqual({ jti: 'jti-1', rotatedAt: null });
});

it('ends one session, or all sessions of a user', async () => {
  const { refreshSession, store } = setup();
  await store.endSession('jti-1');
  await store.endAllSessions(7);
  expect(refreshSession.deleteMany.mock.calls).toEqual([[{ where: { jti: 'jti-1' } }], [{ where: { userId: 7 } }]]);
});

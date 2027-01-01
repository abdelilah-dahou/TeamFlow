import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthController } from '../auth/auth.controller.js';
import { RequestLimitGuard } from './limit-requests.js';
import { visitorOf } from './rate-limits.js';

describe('request limits', () => {
  /** Counts like the database statement, without the clock. */
  function setup() {
    const hits = new Map<string, number>();
    const prisma: any = {
      $queryRaw: vi.fn(async (_sql: TemplateStringsArray, key: string, seconds: number) => {
        hits.set(key, (hits.get(key) ?? 0) + 1);
        return [{ hits: hits.get(key), wait: seconds }];
      }),
    };
    const guard = new RequestLimitGuard(new Reflector(), prisma);
    const setHeader = vi.fn();
    const call = (route: keyof AuthController, request: object) =>
      guard.canActivate({
        getHandler: () => AuthController.prototype[route],
        switchToHttp: () => ({ getRequest: () => ({ ip: '203.0.113.1', body: {}, ...request }), getResponse: () => ({ setHeader }) }),
      } as unknown as ExecutionContext);
    return { call, hits, setHeader };
  }
  beforeEach(() => vi.stubEnv('JWT_SECRET', 'rate-limit-test-'.repeat(3)));
  afterEach(() => vi.unstubAllEnvs());

  it('stops the eleventh password for one account, from whatever address it comes', async () => {
    const { call, setHeader } = setup();
    for (let i = 0; i < 10; i += 1) await call('login', { ip: `203.0.113.${i}`, body: { email: 'Owner@example.test' } });
    await expect(call('login', { ip: '203.0.113.99', body: { email: ' owner@example.test' } })).rejects.toMatchObject({ status: 429 });
    expect(setHeader).toHaveBeenCalledWith('Retry-After', '300');
    await expect(call('login', { ip: '203.0.113.99', body: { email: 'other@example.test' } })).resolves.toBe(true);
  });

  it.each(['login', 'refresh', 'clerkLogin', 'keycloakLogin', 'changePassword'] as const)(
    'counts %s in the one limit of its address',
    async (route) => {
      const { call } = setup();
      for (let i = 0; i < 40; i += 1) await call('refresh', {});
      await expect(call(route, {})).rejects.toMatchObject({ status: 429 });
      await expect(call(route, { ip: '203.0.113.2' })).resolves.toBe(true);
    },
  );

  it('lets twenty tries to sign up an hour come from one address, whatever they type', async () => {
    const { call, setHeader } = setup();
    for (let i = 0; i < 20; i += 1) await call('register', { body: { email: `${i}@example.test` } });
    await expect(call('register', { body: { email: 'next@example.test' } })).rejects.toMatchObject({ status: 429 });
    expect(setHeader).toHaveBeenCalledWith('Retry-After', '3600');
    await expect(call('register', { ip: '203.0.113.2', body: { email: 'next@example.test' } })).resolves.toBe(true);
    // Signing in from there still works.
    await expect(call('refresh', {})).resolves.toBe(true);
  });

  it('counts password changes for the signed-in person, not for the address in the body', async () => {
    const { call } = setup();
    const request = (i: number, id: number) => ({ ip: `203.0.113.${i}`, user: { id }, body: { email: `${i}@example.test` } });
    for (let i = 0; i < 10; i += 1) await call('changePassword', request(i, 7));
    await expect(call('changePassword', request(20, 7))).rejects.toMatchObject({ status: 429 });
    await expect(call('changePassword', request(20, 8))).resolves.toBe(true);
  });

  it('stores neither addresses nor accounts', async () => {
    const { call, hits } = setup();
    await call('login', { body: { email: 'owner@example.test' } });
    expect([...hits.keys()]).toEqual([expect.stringMatching(/^sign-in:[0-9a-f]{64}$/), expect.stringMatching(/^password:[0-9a-f]{64}$/)]);
  });

  it.each([
    ['203.0.113.5', '203.0.113.5'],
    ['::ffff:203.0.113.5', '203.0.113.5'],
    ['2001:db8:1:2:aaaa::1', '2001:db8:1:2'],
    ['2001:DB8:1:2:bbbb:0:0:9', '2001:db8:1:2'],
    ['2001:db8::1', '2001:db8:0:0'],
    ['::1', '0:0:0:0'],
    [undefined, 'unknown'],
  ])('treats %s as the visitor %s', (address, visitor) => expect(visitorOf(address)).toBe(visitor));
});

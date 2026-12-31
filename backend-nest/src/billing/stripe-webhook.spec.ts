import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import Stripe from 'stripe';
import request from 'supertest';
import { checkFunctionData } from '../../test/function-data.js';
import { configureApp } from '../configure-app.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StripeConnection } from './stripe-connection.js';
import { StripeWebhookController } from './stripe-webhook.controller.js';
import { StripeWebhookService } from './stripe-webhook.service.js';

const SECRET = 'invented-webhook-secret';
const NEW = {
  id: 5,
  stripeCustomerId: null as string | null,
  stripeSubscriptionId: null as string | null,
  subscriptionTier: 'starter',
  subscriptionStatus: 'active',
};
type Workspace = typeof NEW;

/** Tells whether a row fits a Prisma filter, for the few forms the service uses. */
function fits(row: any, where: any): boolean {
  return Object.entries(where).every(([field, wanted]: [string, any]) => {
    if (field === 'OR') return wanted.some((one: any) => fits(row, one));
    // As in SQL, null is not "different from x".
    if (wanted && typeof wanted === 'object') return row[field] !== null && row[field] !== wanted.not;
    return row[field] === wanted;
  });
}

function setup(start: Partial<Workspace> = {}) {
  const workspace: Workspace = { ...NEW, ...start };
  const updateMany = vi.fn(async ({ where, data }: any) => {
    if (fits(workspace, where)) Object.assign(workspace, data);
  });
  const retrieve = vi.fn();
  const connection = new StripeConnection();
  vi.spyOn(connection, 'client').mockImplementation(() =>
    process.env.STRIPE_SECRET_KEY ? ({ subscriptions: { retrieve } } as any) : null,
  );
  const prisma = { organization: { updateMany } } as any;
  return { workspace, retrieve, prisma, connection, service: new StripeWebhookService(prisma, connection) };
}

const event = (type: string, object: object) =>
  JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object } });
const sign = (payload: string, secret = SECRET) => Stripe.webhooks.generateTestHeaderString({ payload, secret });

const paid = (subscription = 'sub_1', tier = 'enterprise') =>
  event('checkout.session.completed', { metadata: { org_id: '5', tier }, customer: 'cus_1', subscription });
const changed = (status: string) => event('customer.subscription.updated', { id: 'sub_1', status });
const ended = event('customer.subscription.deleted', { id: 'sub_1' });

beforeEach(() => {
  vi.stubEnv('STRIPE_WEBHOOK_SECRET', SECRET);
  vi.stubEnv('STRIPE_SECRET_KEY', '');
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const pythonNames = (workspace: Workspace) => ({
  id: workspace.id,
  stripe_customer_id: workspace.stripeCustomerId,
  stripe_subscription_id: workspace.stripeSubscriptionId,
  subscription_tier: workspace.subscriptionTier,
  subscription_status: workspace.subscriptionStatus,
});

checkFunctionData('stripe', {
  webhook: async (body: string, signature: string | null, secret: string, before: Record<string, any>) => {
    vi.useFakeTimers({ now: 1767323045_000, toFake: ['Date'] });
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', secret);
    const { service, workspace } = setup({
      stripeCustomerId: before.stripe_customer_id,
      stripeSubscriptionId: before.stripe_subscription_id,
      subscriptionTier: before.subscription_tier,
      subscriptionStatus: before.subscription_status,
    });
    let answer: object = { status: 200, body: { status: 'success' } };
    try {
      await service.receive(Buffer.from(body), signature ?? undefined);
    } catch (error: any) {
      answer = { status: error.getStatus(), body: error.getResponse() };
    }
    return { ...answer, workspace: pythonNames(workspace) };
  },
});

describe('events twice or in the wrong order', () => {
  const send = async (service: StripeWebhookService, ...bodies: string[]) => {
    for (const body of bodies) await service.receive(Buffer.from(body), sign(body));
  };
  const over = { subscriptionTier: 'starter', subscriptionStatus: 'canceled' };
  const active = { subscriptionTier: 'enterprise', subscriptionStatus: 'active', stripeSubscriptionId: 'sub_1' };

  it.each([
    ['paid', [paid()], active],
    ['late', [paid(), changed('past_due')], { ...active, subscriptionStatus: 'past_due' }],
    ['ended', [paid(), ended], over],
  ])('gives the same state when every event comes twice: %s', async (_name, bodies, state) => {
    const { service, workspace } = setup();
    await send(service, ...bodies.flatMap((body) => [body, body]));
    expect(workspace).toMatchObject(state);
  });

  it.each([
    ['the payment', paid()],
    ['a change to active', changed('active')],
  ])('does not bring back an ended subscription when %s arrives late', async (_name, late) => {
    const { service, workspace } = setup();
    await send(service, paid(), ended, late);
    expect(workspace).toMatchObject(over);
  });

  it('lets a workspace buy again after its subscription ended', async () => {
    const { service, workspace } = setup();
    await send(service, paid(), ended, paid('sub_2', 'growth'), ended);
    expect(workspace).toMatchObject({
      subscriptionTier: 'growth',
      subscriptionStatus: 'active',
      stripeSubscriptionId: 'sub_2',
    });
  });

  it('lets a workspace buy that was canceled before it ever had a subscription', async () => {
    const { service, workspace } = setup({ subscriptionStatus: 'canceled' });
    await send(service, paid());
    expect(workspace).toMatchObject(active);
  });

  describe('with a Stripe key', () => {
    beforeEach(() => vi.stubEnv('STRIPE_SECRET_KEY', 'invented'));

    it('believes Stripe, not an old event', async () => {
      const { service, workspace, retrieve } = setup(active);
      retrieve.mockResolvedValue({ status: 'active' });
      await send(service, changed('past_due'));
      expect(workspace.subscriptionStatus).toBe('active');
      retrieve.mockResolvedValue({ status: 'past_due' });
      await send(service, paid());
      expect(workspace.subscriptionStatus).toBe('past_due');
    });

    it('does not start a subscription that ended before its payment arrived', async () => {
      const { service, workspace, retrieve } = setup();
      retrieve.mockResolvedValue({ status: 'canceled' });
      await send(service, ended, paid());
      expect(workspace).toEqual(NEW);
    });

    it('fails when Stripe cannot be asked, so Stripe sends the event again', async () => {
      const { service, workspace, retrieve } = setup();
      retrieve.mockRejectedValue(new Error('no connection'));
      await expect(send(service, paid())).rejects.toThrow('no connection');
      expect(workspace).toEqual(NEW);
    });
  });
});

describe('over HTTP', () => {
  let app: NestExpressApplication;
  const parts = setup();

  beforeAll(async () => {
    vi.stubEnv('CORS_ALLOWED_ORIGINS', 'http://web.test');
    const module = await Test.createTestingModule({
      controllers: [StripeWebhookController],
      providers: [
        StripeWebhookService,
        { provide: PrismaService, useValue: parts.prisma },
        { provide: StripeConnection, useValue: parts.connection },
      ],
    }).compile();
    app = configureApp(module.createNestApplication<NestExpressApplication>({ bodyParser: false }));
    await app.init();
  });
  afterAll(() => app.close());

  const post = (body: string, signature?: string, path = '/api/billing/webhook/') => {
    const call = request(app.getHttpServer()).post(path).type('application/json');
    return (signature ? call.set('Stripe-Signature', signature) : call).send(body);
  };

  it('needs no login, only the signature over the exact text', async () => {
    // Spaces and other languages would be lost if the parsed body were signed again.
    const body = paid().replace('"evt_1"', '  "evt_é部"');
    for (const path of ['/api/billing/webhook/', '/api/billing/webhook']) {
      const response = await post(body, sign(body), path);
      expect([response.status, response.body]).toEqual([200, { status: 'success' }]);
    }
    expect(parts.workspace.subscriptionTier).toBe('enterprise');
  });

  it('refuses everything else and changes nothing', async () => {
    const before = { ...parts.workspace };
    const cases: [string | undefined, string][] = [
      [undefined, 'Stripe webhook signature not configured.'],
      [sign(ended, 'another-secret'), 'Invalid signature'],
      [sign(paid()), 'Invalid signature'],
    ];
    for (const [signature, detail] of cases) {
      const response = await post(ended, signature);
      expect([response.status, response.body]).toEqual([400, { detail }]);
    }
    expect(parts.workspace).toEqual(before);
  });
});

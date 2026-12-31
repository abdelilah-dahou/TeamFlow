import Stripe from 'stripe';
import { checkFunctionData } from '../../test/function-data.js';
import { BillingService } from './billing.service.js';
import { redirectProblem } from './redirect-url.js';
import { StripeConnection } from './stripe-connection.js';

const PAGE = 'http://localhost:3000/billing';
const owner = { id: 1, organizationId: 5, role: 'ceo' };

/** The service with a workspace in memory and a Stripe that only notes what it is asked. */
function setup(customer: string | null = null) {
  const workspace = { id: 5, name: 'Parity é', stripeCustomerId: customer };
  const sent: Record<string, unknown>[] = [];
  const note = (call: string, answer: unknown) =>
    vi.fn(async (params: object) => {
      sent.push({ call, ...params });
      return answer;
    });
  const client = {
    customers: { create: note('customers', { id: 'cus_new' }) },
    checkout: { sessions: { create: note('checkout.sessions', { id: 'cs_1', url: 'https://stripe.test/cs_1' }) } },
    billingPortal: { sessions: { create: note('billing_portal.sessions', { url: 'https://stripe.test/portal' }) } },
  };
  const organization = {
    findUniqueOrThrow: vi.fn(async () => ({ ...workspace })),
    updateMany: vi.fn(async ({ where, data }: any) => {
      if (where.stripeCustomerId !== workspace.stripeCustomerId) return { count: 0 };
      Object.assign(workspace, data);
      return { count: 1 };
    }),
    update: vi.fn(async ({ data }: any) => data),
  };
  const connection = new StripeConnection();
  vi.spyOn(connection, 'client').mockImplementation(() => (process.env.STRIPE_SECRET_KEY ? (client as any) : null));
  return { workspace, sent, client, organization, service: new BillingService({ organization } as any, connection) };
}

function use(mode: string, prices: Record<string, string> = {}) {
  vi.stubEnv('CORS_ALLOWED_ORIGINS', 'http://localhost:3000,https://app.example.test/');
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('ALLOW_MOCK_BILLING', String(mode === 'mock'));
  vi.stubEnv('STRIPE_SECRET_KEY', mode === 'stripe' ? 'invented' : '');
  vi.stubEnv('STRIPE_PRICE_GROWTH', prices.growth ?? '');
  vi.stubEnv('STRIPE_PRICE_ENTERPRISE', prices.enterprise ?? '');
}
beforeEach(() => use('mock'));
afterEach(() => vi.unstubAllEnvs());

const REFUSED = {
  'not-absolute': 'Redirect URLs must be absolute http(s) URLs.',
  elsewhere: 'Redirect URLs must point to this application.',
};

/** Runs one call in the form of the data: the answer, what Stripe was asked, and the customer afterwards. */
async function recorded(customer: string | null, addresses: string[], call: (service: BillingService) => Promise<any>) {
  const { service, sent, workspace } = setup(customer);
  let answer: any;
  try {
    answer = await call(service);
    // The random part is fixed in the data.
    answer = JSON.parse(JSON.stringify(answer).replace(/cs_mock_[0-9a-f]{12}(?![0-9a-f])/g, 'cs_mock_0123456789ab'));
  } catch (error: any) {
    // The texts for a wrong address name the field, as the API always did; Django had its own.
    const problem = addresses.map(redirectProblem).find(Boolean);
    answer = { status: error.getStatus(), detail: problem ? REFUSED[problem] : error.message };
  }
  return { answer, sent, customer: workspace.stripeCustomerId };
}

checkFunctionData('stripe', {
  validate_redirect_url: (url: string) => {
    const problem = redirectProblem(url);
    return problem ? { status: 400, detail: REFUSED[problem] } : { allowed: url };
  },
  create_checkout_session: (
    mode: string,
    prices: Record<string, string>,
    customer: string | null,
    tier: string,
    success: string,
    cancel: string,
  ) => {
    use(mode, prices);
    return recorded(customer, [success, cancel], (service) =>
      service.createCheckoutSession(owner, tier, success, cancel),
    );
  },
  create_portal_session: (mode: string, customer: string | null, url: string) => {
    use(mode);
    return recorded(customer, [url], (service) => service.createPortalSession(owner, url));
  },
});

describe('buying a plan', () => {
  it('needs addresses inside the application', async () => {
    const { service } = setup();
    await expect(service.createCheckoutSession(owner, 'growth')).rejects.toThrow('success_url must be provided');
    await expect(service.createCheckoutSession(owner, 'growth', PAGE, '/x')).rejects.toThrow(
      'cancel_url must be an absolute http(s) URL',
    );
    await expect(service.createPortalSession(owner, 'https://evil.test/')).rejects.toThrow(
      'return_url origin is not allowed',
    );
  });

  it('allows no address at all when the application has none configured', () => {
    vi.stubEnv('CORS_ALLOWED_ORIGINS', '');
    vi.stubEnv('FRONTEND_URL', '');
    expect(redirectProblem(PAGE)).toBe('elsewhere');
  });

  it.each(['ultra', 'starter', 'constructor'])('does not sell "%s"', async (tier) => {
    await expect(setup().service.createCheckoutSession(owner, tier, PAGE, PAGE)).rejects.toThrow(
      'Invalid subscription tier',
    );
  });

  it('is for people who run a workspace', async () => {
    const { service } = setup();
    for (const user of [{ ...owner, role: 'member' }, { ...owner, organizationId: null }]) {
      await expect(service.createCheckoutSession(user, 'growth', PAGE, PAGE)).rejects.toThrow('privileged');
      await expect(service.createPortalSession(user, PAGE)).rejects.toThrow('privileged');
    }
  });

  it.each(['production', ''])('never simulates a payment when NODE_ENV is "%s"', async (environment) => {
    vi.stubEnv('NODE_ENV', environment);
    const { service, organization } = setup();
    await expect(service.createCheckoutSession(owner, 'growth', PAGE, PAGE)).rejects.toThrow('not configured');
    await expect(service.mockConfirm(owner, 'growth')).rejects.toThrow('mock billing is disabled');
    expect(organization.update).not.toHaveBeenCalled();
  });

  it('uses one customer when two people buy at the same moment', async () => {
    use('stripe', { growth: 'price_g' });
    const { service, sent, client, workspace } = setup();
    client.customers.create.mockResolvedValueOnce({ id: 'cus_first' }).mockResolvedValueOnce({ id: 'cus_second' });
    await Promise.all([1, 2].map(() => service.createCheckoutSession(owner, 'growth', PAGE, PAGE)));
    expect(sent.map(({ customer }) => customer)).toEqual(['cus_first', 'cus_first']);
    expect(workspace.stripeCustomerId).toBe('cus_first');
  });

  it('says so when Stripe refuses, without passing on its text', async () => {
    use('stripe', { growth: 'price_g' });
    const { service, client } = setup('cus_1');
    const refusal = new Stripe.errors.StripeInvalidRequestError({ type: 'invalid_request_error', message: 'No such price' });
    client.checkout.sessions.create.mockRejectedValue(refusal);
    await expect(service.createCheckoutSession(owner, 'growth', PAGE, PAGE)).rejects.toMatchObject({
      status: 503,
      message: 'The billing provider rejected the request',
    });
  });
});

it('lists the plans, and offers only those that can be bought', () => {
  vi.stubEnv('BILLING_PRICE_LABEL_GROWTH', '$49/mo');
  const offered = () => setup().service.getPlans().plans.map((plan) => plan.checkout_available);
  const { plans } = setup().service.getPlans();
  expect(plans.map((plan) => plan.price_label)).toEqual([null, '$49/mo', null]);
  expect(offered()).toEqual([false, true, true]);
  use('stripe', { growth: 'price_g' });
  expect(offered()).toEqual([false, true, false]);
  use('off');
  expect(offered()).toEqual([false, false, false]);
});

it('confirms a simulated purchase', async () => {
  const { service, organization } = setup();
  expect(await service.mockConfirm(owner, 'enterprise')).toMatchObject({ mock: true, tier: 'enterprise' });
  expect(organization.update.mock.calls[0][0]).toMatchObject({
    where: { id: 5 },
    data: { subscriptionTier: 'enterprise', subscriptionStatus: 'active' },
  });
});

it('keeps one Stripe client per key', () => {
  const connection = new StripeConnection();
  expect(connection.client()).toBeNull();
  vi.stubEnv('STRIPE_SECRET_KEY', 'invented');
  const first = connection.client();
  expect(connection.client()).toBe(first);
  vi.stubEnv('STRIPE_SECRET_KEY', 'another');
  expect(connection.client()).not.toBe(first);
});

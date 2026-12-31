import {
  Injectable,
  ForbiddenException,
  Logger,
  ServiceUnavailableException,
  BadRequestException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import Stripe from 'stripe';
import { PrismaService } from '../prisma/prisma.service.js';
import { PLANS } from './plans.js';
import { redirectProblem, withQuery } from './redirect-url.js';
import { isPaidTier, StripeConnection, type PaidTier } from './stripe-connection.js';

const PRIVILEGED_ROLES = ['ceo', 'tech_lead', 'admin'];

/** Customers made by mock-confirm do not exist in Stripe. */
const isRealCustomer = (id: string | null): id is string => !!id && !id.startsWith('cus_mock_');

/**
 * Stripe checkout and the customer portal. Without a Stripe key, payments are simulated,
 * only for local development with ALLOW_MOCK_BILLING=true.
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);

  constructor(
    private prisma: PrismaService,
    private stripe: StripeConnection,
  ) {}

  private mockBillingAllowed(): boolean {
    return (
      ['development', 'test'].includes(process.env.NODE_ENV || '') &&
      process.env.ALLOW_MOCK_BILLING === 'true'
    );
  }

  private requirePrivilegedWorkspace(user: any) {
    const privileged = user.isStaff || user.isSuperuser || PRIVILEGED_ROLES.includes(user.role);
    if (!privileged || !user.organizationId) {
      throw new ForbiddenException('A privileged workspace account is required');
    }
  }

  private requireMock() {
    if (!this.mockBillingAllowed()) throw new ServiceUnavailableException('Billing is not configured.');
  }

  private requireRedirectUrl(url: string | undefined, field: string): string {
    if (!url) throw new BadRequestException(`${field} must be provided by the client`);
    const problem = redirectProblem(url);
    if (problem === 'not-absolute') throw new BadRequestException(`${field} must be an absolute http(s) URL`);
    if (problem) throw new BadRequestException(`${field} origin is not allowed`);
    return url;
  }

  getPlans() {
    return {
      plans: PLANS.map(({ tier, name, limits }) => ({
        tier,
        name,
        limits,
        price_label: process.env[`BILLING_PRICE_LABEL_${tier.toUpperCase()}`] || null,
        checkout_available: isPaidTier(tier) && this.canBuy(tier),
      })),
    };
  }

  private canBuy(tier: PaidTier): boolean {
    return this.stripe.client() ? !!this.stripe.price(tier) : this.mockBillingAllowed();
  }

  async createCheckoutSession(user: any, tier: string = 'growth', successUrl?: string, cancelUrl?: string) {
    if (!isPaidTier(tier)) throw new BadRequestException('Invalid subscription tier');
    this.requirePrivilegedWorkspace(user);
    const success = this.requireRedirectUrl(successUrl, 'success_url');
    const cancel = this.requireRedirectUrl(cancelUrl, 'cancel_url');

    const stripe = this.stripe.client();
    if (!stripe) {
      this.requireMock();
      const id = `cs_mock_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
      return { id, url: withQuery(success, `session_id=${id}&tier=${tier}`), mock: true };
    }
    const price = this.stripe.price(tier);
    if (!price) throw new ServiceUnavailableException(`No Stripe price is configured for tier: ${tier}`);

    return this.askStripe(async () => {
      const metadata = { org_id: user.organizationId, tier };
      const session = await stripe.checkout.sessions.create({
        customer: await this.customerOf(user.organizationId, stripe),
        allowed_payment_method_types: ['card'],
        line_items: [{ price, quantity: 1 }],
        mode: 'subscription',
        success_url: withQuery(success, `session_id={CHECKOUT_SESSION_ID}&tier=${tier}`),
        cancel_url: cancel,
        metadata,
        subscription_data: { metadata },
      });
      return { id: session.id, url: session.url, mock: false };
    });
  }

  async createPortalSession(user: any, returnUrl?: string) {
    this.requirePrivilegedWorkspace(user);
    const return_url = this.requireRedirectUrl(returnUrl, 'return_url');

    const stripe = this.stripe.client();
    if (!stripe) {
      this.requireMock();
      return { url: withQuery(return_url, 'portal_mock=true'), mock: true };
    }
    const { stripeCustomerId: customer } = await this.workspace(user.organizationId);
    if (!isRealCustomer(customer)) {
      throw new ServiceUnavailableException('This workspace has no billing account yet.');
    }
    return this.askStripe(async () => {
      const session = await stripe.billingPortal.sessions.create({ customer, return_url });
      return { url: session.url, mock: false };
    });
  }

  private workspace(id: number) {
    return this.prisma.organization.findUniqueOrThrow({
      where: { id },
      select: { name: true, stripeCustomerId: true },
    });
  }

  /** The Stripe customer of a workspace, made at the first purchase. */
  private async customerOf(id: number, stripe: Stripe): Promise<string> {
    const { name, stripeCustomerId } = await this.workspace(id);
    if (isRealCustomer(stripeCustomerId)) return stripeCustomerId;
    const customer = await stripe.customers.create({ name, metadata: { org_id: id } });
    // Two clicks at once: the first one saved wins, so both purchases belong to one customer.
    const saved = await this.prisma.organization.updateMany({
      where: { id, stripeCustomerId },
      data: { stripeCustomerId: customer.id },
    });
    return saved.count ? customer.id : ((await this.workspace(id)).stripeCustomerId ?? customer.id);
  }

  private async askStripe<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof Stripe.errors.StripeError)) throw error;
      this.logger.warn(`Stripe refused: ${error.type} ${error.code ?? ''}`);
      throw new ServiceUnavailableException('The billing provider rejected the request');
    }
  }

  async mockConfirm(user: any, tier = 'growth') {
    if (!PLANS.some((plan) => plan.tier === tier)) throw new BadRequestException('Invalid subscription tier');
    this.requirePrivilegedWorkspace(user);
    if (!this.mockBillingAllowed()) {
      throw new ServiceUnavailableException('Billing provider is not configured; mock billing is disabled');
    }

    const org = await this.prisma.organization.update({
      where: { id: user.organizationId },
      data: {
        subscriptionTier: tier,
        subscriptionStatus: 'active',
        stripeCustomerId: `cus_mock_${user.organizationId}`,
        stripeSubscriptionId: `sub_mock_${user.organizationId}`,
      },
    });

    return {
      mock: true,
      status: 'success',
      tier: org.subscriptionTier,
      subscription_status: org.subscriptionStatus,
    };
  }
}

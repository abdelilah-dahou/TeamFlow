import { HttpException, Injectable } from '@nestjs/common';
import Stripe from 'stripe';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { isPaidTier, StripeConnection } from './stripe-connection.js';

const MAX_AGE_SECONDS = 300;
const MAX_ID = 2 ** 31 - 1;

/** Our word for a Stripe status. Statuses that are not here change nothing. */
const STATUS: Record<string, 'active' | 'past_due' | 'canceled' | undefined> = {
  active: 'active',
  trialing: 'active',
  past_due: 'past_due',
  unpaid: 'past_due',
  canceled: 'canceled',
  incomplete_expired: 'canceled',
};

/** The parts of a checkout or an invoice used here. */
interface Payment {
  metadata?: Record<string, unknown> | null;
  customer?: string | null;
  subscription?: string | null;
}

const refuse = (detail: string) => new HttpException({ detail }, 400);

/**
 * Keeps the plan of a workspace equal to its Stripe subscription.
 *
 * Stripe may send an event twice, and in any order. Received events are not stored, so every change
 * sets a state and never adds to one. A subscription that ended in Stripe never comes back, and
 * when a Stripe key is set, the state comes from Stripe itself and not from an event that may be old.
 */
@Injectable()
export class StripeWebhookService {
  constructor(
    private prisma: PrismaService,
    private stripe: StripeConnection,
  ) {}

  async receive(body: Buffer, signature?: string): Promise<void> {
    const event = this.verified(body, signature);
    switch (event.type) {
      case 'checkout.session.completed':
      case 'invoice.payment_succeeded':
        return this.paid(event.data.object as unknown as Payment);
      case 'customer.subscription.updated':
        return this.changed(event.data.object);
      case 'customer.subscription.deleted':
        return this.ended(event.data.object.id);
    }
  }

  private verified(body: Buffer, signature?: string): Stripe.Event {
    const secret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!signature || !secret) throw refuse('Stripe webhook signature not configured.');
    try {
      return Stripe.webhooks.constructEvent(body, signature, secret, MAX_AGE_SECONDS);
    } catch (error) {
      const forged = error instanceof Stripe.errors.StripeSignatureVerificationError;
      throw refuse(forged ? 'Invalid signature' : 'Invalid payload');
    }
  }

  /** The status in Stripe now, or the given one without a Stripe key. A failure makes Stripe send the event again. */
  private async currentStatus(subscriptionId: string | null, fallback: string): Promise<string> {
    const client = this.stripe.client();
    if (!client || !subscriptionId) return fallback;
    return (await client.subscriptions.retrieve(subscriptionId)).status;
  }

  private async paid({ metadata, customer = null, subscription = null }: Payment) {
    const workspace = String(metadata?.org_id ?? '');
    if (!/^\d+$/.test(workspace) || Number(workspace) > MAX_ID) return;
    const status = STATUS[await this.currentStatus(subscription, 'active')] ?? 'active';
    if (status === 'canceled') return;

    // An old payment message must not bring back a subscription that ended.
    const notEnded: Prisma.OrganizationWhereInput = {
      OR: [
        { subscriptionStatus: { not: 'canceled' } },
        { stripeSubscriptionId: null },
        { stripeSubscriptionId: { not: subscription } },
      ],
    };
    await this.prisma.organization.updateMany({
      where: { id: Number(workspace), ...(subscription ? notEnded : {}) },
      data: {
        stripeCustomerId: customer,
        stripeSubscriptionId: subscription,
        subscriptionTier: isPaidTier(metadata?.tier) ? metadata.tier : 'growth',
        subscriptionStatus: status,
      },
    });
  }

  private async changed({ id, status }: Stripe.Subscription) {
    const now = STATUS[await this.currentStatus(id, status)];
    if (!now) return;
    await this.prisma.organization.updateMany({
      where: { stripeSubscriptionId: id, subscriptionStatus: { not: 'canceled' } },
      data: { subscriptionStatus: now },
    });
  }

  private async ended(id: string) {
    await this.prisma.organization.updateMany({
      where: { stripeSubscriptionId: id },
      data: { subscriptionTier: 'starter', subscriptionStatus: 'canceled' },
    });
  }
}

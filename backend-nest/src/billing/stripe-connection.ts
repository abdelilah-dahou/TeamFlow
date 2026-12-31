import { Injectable } from '@nestjs/common';
import Stripe from 'stripe';

const PRICE_SETTINGS = { growth: 'STRIPE_PRICE_GROWTH', enterprise: 'STRIPE_PRICE_ENTERPRISE' } as const;

/** The plans people can buy. Starter is free. */
export type PaidTier = keyof typeof PRICE_SETTINGS;
export const isPaidTier = (tier: unknown): tier is PaidTier => typeof tier === 'string' && Object.hasOwn(PRICE_SETTINGS, tier);

/** The Stripe settings. Read at each use, so tests and the API see the same rules. */
@Injectable()
export class StripeConnection {
  private open?: { key: string; client: Stripe };

  /** Null when no key is set. */
  client(): Stripe | null {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) return null;
    if (this.open?.key !== key) this.open = { key, client: new Stripe(key, { timeout: 15_000 }) };
    return this.open.client;
  }

  price(tier: PaidTier): string | undefined {
    return process.env[PRICE_SETTINGS[tier]] || undefined;
  }
}

import { Module } from '@nestjs/common';
import { BillingService } from './billing.service.js';
import { BillingController } from './billing.controller.js';
import { StripeConnection } from './stripe-connection.js';
import { StripeWebhookController } from './stripe-webhook.controller.js';
import { StripeWebhookService } from './stripe-webhook.service.js';

@Module({
  controllers: [BillingController, StripeWebhookController],
  providers: [BillingService, StripeConnection, StripeWebhookService],
  exports: [BillingService],
})
export class BillingModule {}

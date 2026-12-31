import { Controller, Headers, HttpCode, Post, Req, type RawBodyRequest } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { StripeWebhookService } from './stripe-webhook.service.js';

/** Called by Stripe, not by people: the signature takes the place of a login. */
@ApiTags('billing')
@Controller('billing')
export class StripeWebhookController {
  constructor(private webhook: StripeWebhookService) {}

  @Post('webhook')
  @HttpCode(200)
  @ApiOperation({ summary: 'Receive a signed Stripe event' })
  async receive(@Req() req: RawBodyRequest<Request>, @Headers('stripe-signature') signature?: string) {
    await this.webhook.receive(req.rawBody ?? Buffer.alloc(0), signature);
    return { status: 'success' };
  }
}

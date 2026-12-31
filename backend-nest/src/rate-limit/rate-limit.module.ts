import { Module } from '@nestjs/common';

/** Limits on sign-in and relay calls, counted in `rate_limit_bucket`. Filled by its own step. */
@Module({})
export class RateLimitModule {}

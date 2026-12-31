import { Controller, Get, Headers, UnauthorizedException } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { engineDeps } from '../engine/deps.js';
import { sameText } from '../engine/crypto/signatures.js';
import { dailyCleanup } from './daily-cleanup.js';

const MIN_SECRET_LENGTH = 16;

/** Called once a day by the schedule in vercel.json. Vercel sends CRON_SECRET with every call. */
@ApiExcludeController()
@Controller('system/daily-cleanup')
export class DailyCleanupController {
  @Get()
  run(@Headers('authorization') authorization = '') {
    const secret = process.env.CRON_SECRET ?? '';
    if (secret.length < MIN_SECRET_LENGTH || !sameText(authorization, `Bearer ${secret}`)) {
      throw new UnauthorizedException();
    }
    return dailyCleanup(engineDeps());
  }
}

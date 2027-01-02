import { Module } from '@nestjs/common';
import { DailyCleanupController } from './daily-cleanup.controller.js';
import { SystemController } from './system.controller.js';

@Module({ controllers: [SystemController, DailyCleanupController] })
export class SystemModule {}

import { Module } from '@nestjs/common';
import { GitHubService } from './github.service.js';
import { IntegrationsController } from './integrations.controller.js';
import { SlackService } from './slack.service.js';

@Module({
  controllers: [IntegrationsController],
  providers: [GitHubService, SlackService],
})
export class IntegrationsModule {}

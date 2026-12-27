import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { AgentsService } from './agents.service.js';
import { AgentsController } from './agents.controller.js';
import { CustomAgentsController } from './custom-agents.controller.js';
import { GitHubHandoffController } from './github-handoff.controller.js';

@Module({
  imports: [HttpModule],
  controllers: [AgentsController, CustomAgentsController, GitHubHandoffController],
  providers: [AgentsService],
  exports: [AgentsService],
})
export class AgentsModule {}

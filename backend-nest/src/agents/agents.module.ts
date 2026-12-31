import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { AgentsController } from './agents.controller.js';
import { ApprovalsService } from './approvals.service.js';
import { BotHandoffController, BotRelayController } from './bot-relay.controller.js';
import { CustomAgentsController } from './custom-agents.controller.js';
import { AgentEventsService } from './events.service.js';
import { AgentRagService } from './rag.service.js';
import { AgentRunsService } from './runs.service.js';
import { AgentStatusService } from './status.service.js';

@Module({
  imports: [HttpModule],
  controllers: [AgentsController, CustomAgentsController, BotHandoffController, BotRelayController],
  providers: [
    AgentStatusService,
    AgentRunsService,
    ApprovalsService,
    AgentEventsService,
    AgentRagService,
  ],
})
export class AgentsModule {}

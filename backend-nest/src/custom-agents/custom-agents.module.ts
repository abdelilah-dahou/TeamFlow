import { Module } from '@nestjs/common';
import { CustomAgentsController } from './custom-agents.controller.js';
import { CustomAgentsService } from './custom-agents.service.js';

@Module({
  controllers: [CustomAgentsController],
  providers: [CustomAgentsService],
})
export class CustomAgentsModule {}

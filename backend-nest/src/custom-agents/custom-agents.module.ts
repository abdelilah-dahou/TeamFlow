import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { CustomAgentsController } from './custom-agents.controller.js';

@Module({
  imports: [HttpModule],
  controllers: [CustomAgentsController],
})
export class CustomAgentsModule {}

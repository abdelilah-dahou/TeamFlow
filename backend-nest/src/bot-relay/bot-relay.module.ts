import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { BotHandoffController, BotRelayController } from './bot-relay.controller.js';

@Module({
  imports: [HttpModule],
  controllers: [BotHandoffController, BotRelayController],
})
export class BotRelayModule {}

import { Module } from '@nestjs/common';
import { BotHandoffController, BotRelayController } from './bot-relay.controller.js';
import { BotRelayService } from './bot-relay.service.js';

@Module({
  controllers: [BotHandoffController, BotRelayController],
  providers: [BotRelayService],
})
export class BotRelayModule {}

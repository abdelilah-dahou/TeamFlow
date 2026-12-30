import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { QueuesController } from './queues.controller.js';

@Module({
  imports: [HttpModule],
  controllers: [QueuesController],
})
export class QueuesModule {}

import { Module } from '@nestjs/common';
import { TasksService } from './tasks.service.js';
import { TasksController } from './tasks.controller.js';
import { CommentAgentsService } from './comment-agents.service.js';
import { CommentsController } from './comments.controller.js';

@Module({
  controllers: [TasksController, CommentsController],
  providers: [TasksService, CommentAgentsService],
  exports: [TasksService],
})
export class TasksModule {}

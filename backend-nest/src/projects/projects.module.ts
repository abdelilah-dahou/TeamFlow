import { Module } from '@nestjs/common';
import { TasksModule } from '../tasks/tasks.module.js';
import { ProjectAgentsService } from './project-agents.service.js';
import { ProjectsService } from './projects.service.js';
import { ProjectsController } from './projects.controller.js';

@Module({
  imports: [TasksModule],
  controllers: [ProjectsController],
  providers: [ProjectsService, ProjectAgentsService],
  exports: [ProjectsService],
})
export class ProjectsModule {}

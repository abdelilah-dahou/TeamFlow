import {
  Controller,
  Get,
  Post,
  Body,
  Query,
  UseGuards,
  BadRequestException,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { CommentAgentsService } from './comment-agents.service.js';
import { TasksService } from './tasks.service.js';
import { CreateCommentDto } from './dto/create-comment.dto.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { LimitPerPerson } from '../rate-limit/limit-requests.js';
import { COMMENTS } from '../rate-limit/rate-limits.js';

@ApiTags('comments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('comments')
export class CommentsController {
  constructor(
    private tasksService: TasksService,
    private agents: CommentAgentsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List comments for a task' })
  @ApiQuery({ name: 'task', required: false, type: Number })
  async findAll(@CurrentUser() user: any, @Query('task') task?: string) {
    const taskId = task ? parseInt(task, 10) : undefined;
    return this.tasksService.getComments(user, taskId);
  }

  @LimitPerPerson(COMMENTS)
  @Post()
  @ApiOperation({ summary: 'Post a comment to a task' })
  async create(@Body() dto: CreateCommentDto, @CurrentUser() user: any) {
    if (!dto.task) {
      throw new BadRequestException('The task field is required');
    }
    const comment = await this.tasksService.addComment(dto.task, dto.body, user);
    await this.agents.start(dto.task, dto.body, user);
    return comment;
  }
}

import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { WorkspaceUser } from '../common/access.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import type { RawQuery } from './contributions-query.js';
import { ContributionsService } from './contributions.service.js';

@ApiTags('agents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@ApiQuery({ name: 'from', required: false, description: 'First day, such as 2026-01-01' })
@ApiQuery({ name: 'to', required: false, description: 'Last day; today when left out' })
@ApiQuery({ name: 'tz', required: false, description: 'Time zone of the days, such as Europe/Paris' })
@ApiQuery({ name: 'project', required: false })
@ApiQuery({ name: 'kind', required: false })
@Controller('agents')
export class ContributionsController {
  constructor(private contributions: ContributionsService) {}

  @Get(['contributions', 'contributions/'])
  @ApiOperation({ summary: 'What all AI agents finished, by day, kind and agent' })
  overview(@CurrentUser() user: WorkspaceUser, @Query() query: RawQuery) {
    return this.contributions.overview(user, query);
  }

  @Get([':agentKey/contributions', ':agentKey/contributions/'])
  @ApiOperation({ summary: 'What one AI agent finished: its calendar, and a list with pages' })
  @ApiQuery({ name: 'date', required: false, description: 'Only the list: work of this day' })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiQuery({ name: 'limit', required: false })
  ofAgent(@Param('agentKey') agentKey: string, @CurrentUser() user: WorkspaceUser, @Query() query: RawQuery) {
    return this.contributions.ofAgent(user, agentKey, query);
  }
}

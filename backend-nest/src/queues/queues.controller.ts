import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { WorkspaceUser } from '../common/access.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { PlatformStaffGuard } from '../common/guards/platform-staff.guard.js';
import { bridgeGet, bridgePost } from '../common/python-bridge.js';
import { ListDeadLettersDto, SimulateFailureDto } from './dto/queues.dto.js';

const PATH = '/api/queues/';

/**
 * Failed background tasks, for the people who run TeamFlow. The queue is shared by every
 * workspace, so a workspace role is not enough. Django owns the data and re-checks the caller.
 */
@ApiTags('queues')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PlatformStaffGuard)
@Controller('queues')
export class QueuesController {
  constructor(private readonly http: HttpService) {}

  @Get('metrics')
  @ApiOperation({ summary: 'Broker state, queue depths and failed task counts' })
  async metrics(@CurrentUser() user: WorkspaceUser) {
    return (await bridgeGet(this.http, user, `${PATH}metrics/`)).data;
  }

  @Get('dlq')
  @ApiOperation({ summary: 'List failed tasks, newest first' })
  async list(@Query() query: ListDeadLettersDto, @CurrentUser() user: WorkspaceUser) {
    const params = new URLSearchParams();
    if (query.status) params.set('status', query.status);
    if (query.limit) params.set('limit', String(query.limit));
    const suffix = params.size ? `?${params}` : '';
    return (await bridgeGet(this.http, user, `${PATH}dlq/${suffix}`)).data;
  }

  @Get('dlq/:id')
  @ApiOperation({ summary: 'Read one failed task' })
  async detail(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: WorkspaceUser) {
    return (await bridgeGet(this.http, user, `${PATH}dlq/${id}/`)).data;
  }

  @Post('dlq/replay-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run every pending failed task again' })
  async replayAll(@CurrentUser() user: WorkspaceUser) {
    return (await bridgePost(this.http, user, `${PATH}dlq/replay-all/`, {})).data;
  }

  @Post('dlq/purge-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Discard every pending failed task' })
  async purgeAll(@CurrentUser() user: WorkspaceUser) {
    return (await bridgePost(this.http, user, `${PATH}dlq/purge-all/`, {})).data;
  }

  @Post('dlq/:id/replay')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run one failed task again' })
  async replay(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: WorkspaceUser) {
    return (await bridgePost(this.http, user, `${PATH}dlq/${id}/replay/`, {})).data;
  }

  @Post('simulate-failure')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Queue a task that fails on purpose, to test this page' })
  async simulateFailure(@Body() dto: SimulateFailureDto, @CurrentUser() user: WorkspaceUser) {
    return (await bridgePost(this.http, user, `${PATH}simulate-failure/`, dto)).data;
  }
}

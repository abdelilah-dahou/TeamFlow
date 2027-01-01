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
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { PlatformStaffGuard } from '../common/guards/platform-staff.guard.js';
import { ListDeadLettersDto, SimulateFailureDto } from './dto/queues.dto.js';
import { QueuesService } from './queues.service.js';
import { LimitPerPerson } from '../rate-limit/limit-requests.js';
import { AGENT_STARTS } from '../rate-limit/rate-limits.js';

/**
 * Background runs that failed, for the people who run TeamFlow. The list covers every
 * workspace, so a workspace role is not enough.
 */
@ApiTags('queues')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PlatformStaffGuard)
@Controller('queues')
export class QueuesController {
  constructor(private readonly queues: QueuesService) {}

  @Get('metrics')
  @ApiOperation({ summary: 'Runs at work and failure counts' })
  metrics() {
    return this.queues.metrics();
  }

  @Get('dlq')
  @ApiOperation({ summary: 'List failures, newest first' })
  list(@Query() query: ListDeadLettersDto) {
    return this.queues.list(query);
  }

  @Get('dlq/:id')
  @ApiOperation({ summary: 'Read one failure' })
  detail(@Param('id', ParseIntPipe) id: number) {
    return this.queues.detail(id);
  }

  @LimitPerPerson(AGENT_STARTS)
  @Post('dlq/replay-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run every pending failure again' })
  replayAll() {
    return this.queues.replayAll();
  }

  @Post('dlq/purge-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Discard every pending failure' })
  purgeAll() {
    return this.queues.purgeAll();
  }

  @LimitPerPerson(AGENT_STARTS)
  @Post('dlq/:id/replay')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run one failure again' })
  replay(@Param('id', ParseIntPipe) id: number) {
    return this.queues.replay(id);
  }

  @LimitPerPerson(AGENT_STARTS)
  @Post('simulate-failure')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Start a background run that fails on purpose, to test this page' })
  simulateFailure(@Body() { message }: SimulateFailureDto) {
    return this.queues.simulateFailure(message);
  }
}

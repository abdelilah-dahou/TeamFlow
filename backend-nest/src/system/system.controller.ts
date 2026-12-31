import { Controller, Get, HttpCode, HttpStatus, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { getRun } from 'workflow/api';
import { WorkflowRunNotFoundError } from 'workflow/errors';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { PlatformStaffGuard } from '../common/guards/platform-staff.guard.js';
import { startOnce } from '../engine/run-launcher.js';
import { selfTestWorkflow } from '../engine/workflows/self-test.js';

/** For the people who run TeamFlow: does background work run on this installation? */
@ApiTags('system')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PlatformStaffGuard)
@Controller('system/self-test')
export class SystemController {
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Start a background run that only reads the database twice' })
  async start() {
    return { run_id: await startOnce(selfTestWorkflow, [], 'self-test') };
  }

  @Get(':runId')
  @ApiOperation({ summary: 'State of a background self-test' })
  async status(@Param('runId') runId: string) {
    try {
      const run = getRun(runId);
      const status = await run.status;
      return { status, result: status === 'completed' ? await run.returnValue : null };
    } catch (error) {
      if (WorkflowRunNotFoundError.is(error)) throw new NotFoundException('Self-test run not found');
      throw error;
    }
  }
}

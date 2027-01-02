import { Body, Controller, Get, Param, ParseIntPipe, Patch, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { PlatformStaffGuard } from '../common/guards/platform-staff.guard.js';
import { AiAccessDto } from './dto/ai-access.dto.js';
import { PlatformService } from './platform.service.js';

/** Every workspace, for the people who run TeamFlow. A workspace role is not enough. */
@ApiTags('platform')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PlatformStaffGuard)
@Controller('platform/workspaces')
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Get()
  @ApiOperation({ summary: 'The newest workspaces, and whether their agents may use the AI keys' })
  @ApiQuery({ name: 'search', required: false })
  list(@Query('search') search?: string) {
    return this.platform.list(typeof search === 'string' ? search.trim() : '');
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Allow or stop the AI agents of one workspace' })
  setAiAccess(@Param('id', ParseIntPipe) id: number, @Body() dto: AiAccessDto) {
    return this.platform.setAiAccess(id, dto.ai_allowed);
  }
}

import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { WorkspaceUser } from '../common/access.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { CustomAgentsService } from './custom-agents.service.js';
import { CreateCustomAgentDto, UpdateCustomAgentDto } from './dto/custom-agent.dto.js';

@ApiTags('agents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('agents/custom')
export class CustomAgentsController {
  constructor(private readonly agents: CustomAgentsService) {}

  @Get()
  @ApiOperation({ summary: "List the workspace's custom AI agents" })
  list(@CurrentUser() user: WorkspaceUser) {
    return this.agents.list(user);
  }

  @Post()
  @ApiOperation({ summary: 'Create a custom AI agent' })
  create(@Body() dto: CreateCustomAgentDto, @CurrentUser() user: WorkspaceUser) {
    return this.agents.create(dto, user);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a custom AI agent, or turn it on or off' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCustomAgentDto,
    @CurrentUser() user: WorkspaceUser,
  ) {
    return this.agents.update(id, dto, user);
  }
}

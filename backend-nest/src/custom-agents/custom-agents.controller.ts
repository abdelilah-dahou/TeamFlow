import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { requireOrganization, type WorkspaceUser } from '../common/access.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { bridgeGet, bridgePatch, bridgePost } from '../common/python-bridge.js';
import { MANAGER_ROLES, isPlatformStaff } from '../common/workspace.js';
import { CreateCustomAgentDto, UpdateCustomAgentDto } from './dto/custom-agent.dto.js';

const PATH = '/api/agents/custom/';

/** Django owns custom agents and re-checks the caller; this is the web app's way in. */
@ApiTags('agents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('agents/custom')
export class CustomAgentsController {
  constructor(private readonly http: HttpService) {}

  @Get()
  @ApiOperation({ summary: "List the workspace's custom AI agents" })
  async list(@CurrentUser() user: WorkspaceUser) {
    this.assertManager(user);
    return (await bridgeGet(this.http, user, PATH)).data;
  }

  @Post()
  @ApiOperation({ summary: 'Create a custom AI agent' })
  async create(@Body() dto: CreateCustomAgentDto, @CurrentUser() user: WorkspaceUser) {
    this.assertManager(user);
    return (await bridgePost(this.http, user, PATH, dto)).data;
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change a custom AI agent, or turn it on or off' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCustomAgentDto,
    @CurrentUser() user: WorkspaceUser,
  ) {
    this.assertManager(user);
    return (await bridgePatch(this.http, user, `${PATH}${id}/`, dto)).data;
  }

  private assertManager(user: WorkspaceUser) {
    requireOrganization(user);
    if (!isPlatformStaff(user) && !MANAGER_ROLES.includes(user.role)) {
      throw new ForbiddenException('Only a workspace owner or admin can manage AI agents');
    }
  }
}

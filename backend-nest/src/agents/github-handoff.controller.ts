import { Controller, Get, Param, ParseIntPipe, Post, UseGuards } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { requireOrganization, type WorkspaceUser } from '../common/access.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { bridgeGet, bridgePost } from '../common/python-bridge.js';

/** Django makes several GitHub calls to open one issue. */
const SEND_TIMEOUT_MS = 45_000;

/** Sending a ticket to its bot on GitHub. Django decides who may; it holds the memberships and settings. */
@ApiTags('agents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('agents/github/:taskId')
export class GitHubHandoffController {
  constructor(private readonly http: HttpService) {}

  @Get()
  @ApiOperation({ summary: "A ticket's latest GitHub handoff, and whether you can send it" })
  async show(@Param('taskId', ParseIntPipe) taskId: number, @CurrentUser() user: WorkspaceUser) {
    requireOrganization(user);
    return (await bridgeGet(this.http, user, `/api/agents/github/${taskId}/`)).data;
  }

  @Post()
  @ApiOperation({ summary: 'Open a GitHub issue for the bot the ticket is assigned to' })
  async send(@Param('taskId', ParseIntPipe) taskId: number, @CurrentUser() user: WorkspaceUser) {
    requireOrganization(user);
    return (await bridgePost(this.http, user, `/api/agents/github/${taskId}/`, {}, SEND_TIMEOUT_MS)).data;
  }

  @Post('check')
  @ApiOperation({ summary: "Look for the bot's answer now" })
  async check(@Param('taskId', ParseIntPipe) taskId: number, @CurrentUser() user: WorkspaceUser) {
    requireOrganization(user);
    return (await bridgePost(this.http, user, `/api/agents/github/${taskId}/check/`, {}, SEND_TIMEOUT_MS)).data;
  }
}

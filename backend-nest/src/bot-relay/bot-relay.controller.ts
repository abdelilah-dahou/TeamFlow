import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { requireOrganization, type WorkspaceUser } from '../common/access.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { bridgeGet, bridgePost, bridgePostAs } from '../common/python-bridge.js';

/** Sending a ticket to its bot. Django decides who may; it holds the memberships and settings. */
@ApiTags('agents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('agents/bots/:taskId')
export class BotHandoffController {
  constructor(private readonly http: HttpService) {}

  @Get()
  @ApiOperation({ summary: "A ticket's latest handoff to a bot, and whether you can send it" })
  async show(@Param('taskId', ParseIntPipe) taskId: number, @CurrentUser() user: WorkspaceUser) {
    requireOrganization(user);
    return (await bridgeGet(this.http, user, `/api/agents/bots/${taskId}/`)).data;
  }

  @Post()
  @ApiOperation({ summary: 'Queue the ticket for the bot it is assigned to' })
  async send(
    @Param('taskId', ParseIntPipe) taskId: number,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user: WorkspaceUser,
  ) {
    requireOrganization(user);
    return (await bridgePost(this.http, user, `/api/agents/bots/${taskId}/`, body ?? {})).data;
  }
}

/**
 * For the relay on the bots' computer, which has no user session. Django checks the relay's own
 * secret on every call and validates the body, so both pass through untouched.
 */
@ApiTags('agents')
@Controller('agents/bot-relay')
export class BotRelayController {
  constructor(private readonly http: HttpService) {}

  @Post('claim')
  @HttpCode(200)
  @ApiOperation({ summary: 'Take the next ticket for a bot (relay secret required)' })
  async claim(@Body() body: Record<string, unknown>, @Headers('authorization') authorization = '') {
    return (await bridgePostAs(this.http, authorization, '/api/agents/bot-relay/claim/', body)).data;
  }

  @Post(':key')
  @HttpCode(200)
  @ApiOperation({ summary: 'Report a delivery, a failure or an answer (relay secret required)' })
  async report(
    @Param('key', ParseUUIDPipe) key: string,
    @Body() body: Record<string, unknown>,
    @Headers('authorization') authorization = '',
  ) {
    return (await bridgePostAs(this.http, authorization, `/api/agents/bot-relay/${key}/`, body)).data;
  }
}

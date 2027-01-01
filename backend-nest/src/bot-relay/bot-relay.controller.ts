import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { WorkspaceUser } from '../common/access.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { LimitRequests } from '../rate-limit/limit-requests.js';
import { BotRelayService } from './bot-relay.service.js';
import { RelayGuard, RelayWorkspace } from './relay.guard.js';

/** Sending a ticket to its bot. */
@ApiTags('agents')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('agents/bots/:taskId')
export class BotHandoffController {
  constructor(private readonly relay: BotRelayService) {}

  @Get()
  @ApiOperation({ summary: "A ticket's latest handoff to a bot, and whether you can send it" })
  show(@Param('taskId', ParseIntPipe) taskId: number, @CurrentUser() user: WorkspaceUser) {
    return this.relay.show(taskId, user);
  }

  @Post()
  @ApiOperation({ summary: 'Queue the ticket for the bot it is assigned to' })
  send(
    @Param('taskId', ParseIntPipe) taskId: number,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user: WorkspaceUser,
  ) {
    return this.relay.send(taskId, body, user);
  }
}

/** Counted before the secret is compared, so guessing it is slow. The relay asks four times a minute. */
const RELAY_LIMIT = { perAddress: { name: 'bot-relay', hits: 60, seconds: 60 } };

/** For the relay on the bots' computer, which has no user session. */
@ApiTags('agents')
@Controller('agents/bot-relay')
export class BotRelayController {
  constructor(private readonly relay: BotRelayService) {}

  @Post('claim')
  @HttpCode(200)
  @UseGuards(RelayGuard)
  @LimitRequests(RELAY_LIMIT)
  @ApiOperation({ summary: 'Take the next ticket for a bot (relay secret required)' })
  claim(@RelayWorkspace() organizationId: number, @Body() body: Record<string, unknown>) {
    return this.relay.claim(organizationId, body);
  }

  @Post(':key')
  @HttpCode(200)
  @UseGuards(RelayGuard)
  @LimitRequests(RELAY_LIMIT)
  @ApiOperation({ summary: 'Report a delivery, a failure or an answer (relay secret required)' })
  report(
    @RelayWorkspace() organizationId: number,
    @Param('key', ParseUUIDPipe) key: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.relay.report(organizationId, key, body);
  }
}

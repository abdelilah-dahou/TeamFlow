import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { isPrivileged, requireOrganization } from '../common/access.js';
import { GitHubService } from './github.service.js';
import { SlackService } from './slack.service.js';

/** The GitHub and Slack settings of a workspace. */
@ApiTags('integrations')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('integrations')
export class IntegrationsController {
  constructor(
    private readonly github: GitHubService,
    private readonly slack: SlackService,
  ) {}

  /** The workspace, once this person may manage its integrations. */
  private authorize(user: any, provider: string): number {
    const organizationId = requireOrganization(user);
    if (provider !== 'github' && provider !== 'slack') {
      throw new ForbiddenException('Unknown integration');
    }
    if (!isPrivileged(user)) {
      throw new ForbiddenException(
        'Only Tech Lead, CEO or Admin can manage workspace integrations.',
      );
    }
    return organizationId;
  }

  @Get([':provider', ':provider/'])
  @ApiOperation({ summary: 'Read a workspace integration (secrets are never returned)' })
  async read(@Param('provider') provider: string, @CurrentUser() user: any) {
    const organizationId = this.authorize(user, provider);
    return provider === 'github' ? this.github.read(organizationId) : this.slack.read(organizationId);
  }

  @Post([':provider/connect', ':provider/connect/'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Save workspace integration settings' })
  async connect(
    @Param('provider') provider: string,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user: any,
  ) {
    const organizationId = this.authorize(user, provider);
    return provider === 'github' ? this.github.connect(organizationId, body) : this.slack.connect(organizationId, body);
  }

  @Post([':provider/test', ':provider/test/'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Test workspace integration credentials' })
  async test(
    @Param('provider') provider: string,
    @Body() body: Record<string, unknown>,
    @CurrentUser() user: any,
  ) {
    const organizationId = this.authorize(user, provider);
    return provider === 'github' ? this.github.test(organizationId, body) : this.slack.test(organizationId, user);
  }
}

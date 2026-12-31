import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Headers,
  Req,
  Query,
  UseGuards,
  ParseIntPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth, ApiQuery } from '@nestjs/swagger';
import type { Request } from 'express';
import { DeploymentsService } from './deployments.service.js';
import { CreateDeploymentDto } from './dto/create-deployment.dto.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { Public } from '../common/decorators/public.decorator.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';

@ApiTags('deployments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('deployments')
export class DeploymentsController {
  constructor(private deploymentsService: DeploymentsService) {}

  @Get()
  @ApiOperation({ summary: 'List deployments in workspace' })
  @ApiQuery({ name: 'project', required: false, type: Number })
  @ApiQuery({ name: 'environment', required: false })
  @ApiQuery({ name: 'status', required: false })
  async findAll(
    @CurrentUser() user: any,
    @Query('project') project?: string,
    @Query('environment') environment?: string,
    @Query('status') status?: string,
  ) {
    return this.deploymentsService.findAll(user, {
      project: project ? parseInt(project, 10) : undefined,
      environment,
      status,
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get deployment details and logs' })
  async findOne(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: any) {
    return this.deploymentsService.findOne(id, user);
  }

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Request a deployment from the configured provider' })
  async create(@Body() dto: CreateDeploymentDto, @CurrentUser() user: any) {
    return this.deploymentsService.create(dto, user);
  }

  @Post(':id/rollback')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Request a redeploy of a previous successful release' })
  async rollback(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: any) {
    return this.deploymentsService.rollback(id, user);
  }

  @Public()
  @Post(':id/provider_callback')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Status report from the deployment provider, signed with X-TeamFlow-Signature' })
  async providerCallback(
    @Param('id', ParseIntPipe) id: number,
    // Not @Body: the signature covers the exact bytes, which configure-app keeps.
    @Req() request: Request & { rawBody?: Buffer },
    @Headers('x-teamflow-signature') signature = '',
  ) {
    return this.deploymentsService.providerCallback(id, request.rawBody ?? Buffer.alloc(0), signature);
  }
}

import { Controller, Get, Res, HttpStatus } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import type { Response } from 'express';
import { PrismaService } from './prisma/prisma.service.js';

/** The commit that is running: RELEASE_VERSION from the deploy command, or what Vercel knows from Git. */
function releaseVersion(): string {
  return (process.env.RELEASE_VERSION || process.env.VERCEL_GIT_COMMIT_SHA || 'unknown').slice(0, 12);
}

@ApiTags('system')
@Controller()
export class AppController {
  constructor(private prisma: PrismaService) {}

  @Get('health')
  @ApiOperation({ summary: 'System and database health check' })
  async health(@Res() res: Response) {
    let dbOk = true;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      dbOk = false;
    }

    // Not in the body: the outside check compares it with the web's X-Web-Version.
    res.setHeader('X-Api-Version', releaseVersion());
    const statusCode = dbOk ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE;
    return res.status(statusCode).json({
      status: dbOk ? 'ok' : 'unhealthy',
      service: 'teamflow-api-nest',
      database: dbOk ? 'connected' : 'disconnected',
      framework: 'NestJS 12',
      timestamp: new Date().toISOString(),
    });
  }

  @Get()
  @ApiOperation({ summary: 'API Root Information' })
  getRoot() {
    return {
      name: 'TeamFlow NestJS Core API',
      version: '1.0.0',
      docs: '/api/docs',
      health: '/api/health',
    };
  }
}

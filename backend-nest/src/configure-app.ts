import type { IncomingMessage } from 'node:http';
import { ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import { UnexpectedErrorFilter } from './common/unexpected-error.filter.js';

/** Signed by the sender over the exact bytes, so these two keep them in `req.rawBody`. */
const SIGNED_ROUTES = /^\/api\/(billing\/webhook|deployments\/\d+\/provider_callback)\/?(\?|$)/;

function keepSignedBody(req: IncomingMessage & { rawBody?: Buffer }, _res: unknown, body: Buffer) {
  if (SIGNED_ROUTES.test(req.url ?? '')) req.rawBody = body;
}

function corsOrigins(): string[] {
  const origins = (process.env.CORS_ALLOWED_ORIGINS || process.env.FRONTEND_URL || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (origins.length === 0) {
    throw new Error('CORS_ALLOWED_ORIGINS or FRONTEND_URL must be configured');
  }
  return origins;
}

/** Everything the API needs besides a port. Used by main.ts and by the Vercel entry file. */
export function configureApp(app: NestExpressApplication): NestExpressApplication {
  const isProduction = process.env.NODE_ENV === 'production';
  app.use(json({ limit: '1mb', verify: keepSignedBody }));
  app.use(urlencoded({ extended: true, limit: '1mb' }));
  // Production runs behind one proxy (nginx or Vercel), which sets X-Forwarded-* headers.
  if (process.env.MCP_ENABLED === 'true' || (isProduction && process.env.TRUST_PROXY !== 'false')) {
    app.set('trust proxy', 1);
  }
  app.disable('x-powered-by');

  app.setGlobalPrefix('api');
  app.enableCors({
    origin: corsOrigins(),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });
  app.useGlobalFilters(new UnexpectedErrorFilter(app.getHttpAdapter()));
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
  );

  // OpenAPI / Swagger documentation is public only outside production unless enabled.
  if (!isProduction || process.env.ENABLE_API_DOCS === 'true') {
    const config = new DocumentBuilder()
      .setTitle('TeamFlow API (NestJS)')
      .setDescription('Virtual Tech Company Autonomous Swarm Management API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, config));
  }
  return app;
}

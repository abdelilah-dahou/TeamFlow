import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';

/** A long-running server: local, Docker or CI. On Vercel, `_vercel/entry.ts` is used instead. */
async function bootstrap() {
  const app = configureApp(await NestFactory.create<NestExpressApplication>(AppModule));
  const port = Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a valid TCP port number');
  }
  // Lets the background worker and the database connections finish on "docker stop".
  app.enableShutdownHooks();
  await app.listen(port);
  console.log(`TeamFlow NestJS Backend is listening on port ${port}`);
}

await bootstrap();

// A throwaway line for a test of the pipelines.

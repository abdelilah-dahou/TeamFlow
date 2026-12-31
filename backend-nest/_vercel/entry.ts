// The Vercel function. "workflow-nest build --vercel" bundles this file after "nest build",
// so it imports the compiled app and is left out of the type check.
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { AppModule } from '../dist/app.module.js';
import { configureApp } from '../dist/configure-app.js';

type Handler = (req: Request, res: Response) => unknown;
let ready: Promise<Handler> | undefined;

async function createHandler(): Promise<Handler> {
  // By default Nest ends the process when it cannot start; here the request must get an error.
  const app = configureApp(
    await NestFactory.create<NestExpressApplication>(AppModule, { abortOnError: false }),
  );
  await app.init();
  return app.getHttpAdapter().getInstance() as Handler;
}

export default async function handler(req: Request, res: Response) {
  ready ??= createHandler();
  try {
    return (await ready)(req, res);
  } catch (error) {
    ready = undefined; // A failed start is tried again by the next request.
    throw error;
  }
}

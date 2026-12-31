import { databaseClient } from '../prisma/database.js';
import type { PrismaClient } from '../generated/prisma/client.js';

/**
 * What engine code may touch. Workflow steps run outside Nest, so nothing is injected there:
 * engine functions are plain functions that receive this object first, and tests pass fakes.
 * Clients for GitHub and the language models are built from `fetch` and `env` by their own folders.
 */
export interface EngineDeps {
  db: PrismaClient;
  fetch: typeof fetch;
  env: Record<string, string | undefined>;
  now(): Date;
}

export function engineDeps(): EngineDeps {
  return { db: databaseClient(), fetch, env: process.env, now: () => new Date() };
}

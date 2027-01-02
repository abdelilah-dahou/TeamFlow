import { attachDatabasePool } from '@vercel/functions';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { errorText } from '../engine/safety/log-error.js';
import { PrismaClient } from '../generated/prisma/client.js';

type Env = Record<string, string | undefined>;

/** This computer, or a Docker service name. Anything else is reached over a network. */
export function isLocalHost(host: string): boolean {
  return ['localhost', '127.0.0.1', '[::1]', 'host.docker.internal'].includes(host) || !/[.:]/.test(host);
}

/**
 * Pool settings from the environment. Refuses to start rather than talk to an online
 * database whose certificate cannot be checked: encryption alone does not say who answers.
 */
export function databaseConfig(env: Env = process.env): pg.PoolConfig {
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL must be configured');
  const url = new URL(env.DATABASE_URL);
  const online = Boolean(env.VERCEL) || !isLocalHost(url.hostname);
  // .env files and dashboards often store the line breaks as "\n".
  const ca = env.DATABASE_CA_CERT?.replace(/\\n/g, '\n');
  if (online && !ca?.includes('BEGIN CERTIFICATE')) {
    throw new Error(
      'DATABASE_CA_CERT must hold the database certificate (PEM text) when the database is online',
    );
  }
  if (online && [...url.searchParams.keys()].some((name) => name.startsWith('ssl'))) {
    // pg lets these override the certificate check below.
    throw new Error('Remove the ssl options from DATABASE_URL; DATABASE_CA_CERT sets them');
  }
  return {
    connectionString: env.DATABASE_URL,
    // One per function instance online, because instances multiply. With one, code inside a
    // transaction must use its "tx" client: the outer client would wait for itself.
    max: Number(env.DATABASE_POOL_MAX) || (env.VERCEL ? 1 : 5),
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 10000,
    ...(ca ? { ssl: { ca, rejectUnauthorized: true } } : {}),
  };
}

let pool: pg.Pool | undefined;

function databasePool(): pg.Pool {
  if (!pool) {
    pool = new pg.Pool(databaseConfig());
    // Without a listener, a connection dropped while idle would end the process.
    pool.on('error', (error) => console.warn('Idle database connection lost:', errorText(error)));
    if (process.env.VERCEL) attachDatabasePool(pool);
  }
  return pool;
}

/**
 * For PrismaService too. Every client of the process shares one pool. Errors say what was wrong
 * without the data of the query: they reach logs and the record of a run.
 */
export const clientOptions = () => ({ adapter: new PrismaPg(databasePool()), errorFormat: 'minimal' as const });

export async function closeDatabasePool(): Promise<void> {
  const closing = pool;
  pool = undefined;
  await closing?.end();
}

let client: PrismaClient | undefined;

/** For code outside Nest's injection, such as workflow steps. Connects at first use. */
export function databaseClient(): PrismaClient {
  client ??= new PrismaClient(clientOptions());
  return client;
}

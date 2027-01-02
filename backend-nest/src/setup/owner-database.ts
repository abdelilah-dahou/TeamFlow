import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { databaseConfig } from '../prisma/database.js';
import { SetupError } from './terminal.js';

type Env = Record<string, string | undefined>;

/** Why the address in `name` cannot be used, without its value; null when it can. */
export function addressProblem(env: Env, name: 'DATABASE_URL' | 'DIRECT_URL'): string | null {
  if (!URL.canParse(env[name] ?? '')) return `${name} is not set to the address of a database`;
  try {
    databaseConfig({ ...env, DATABASE_URL: env[name] });
    return null;
  } catch (error) {
    // Our own texts, which only name settings.
    return (error as Error).message;
  }
}

/** These commands run on a home computer, far from the database. The usual 2 and 5 seconds are too short for that. */
const PATIENCE = { maxWait: 30_000, timeout: 60_000 };
const TOO_SLOW = 'The database answered too slowly, so the command stopped. Nothing was changed. Check the internet connection and start the same command again.';

/**
 * Runs `work` on the address the owner uses for migrations, with the app's certificate check. What `work` changes,
 * it changes in one transaction: when that stops halfway, for whatever reason, the database keeps nothing of it.
 */
export async function withOwnerDatabase<T>(env: Env, work: (db: PrismaClient) => Promise<T>): Promise<T> {
  const problem = addressProblem(env, 'DIRECT_URL');
  if (problem) throw new SetupError(`${problem}.`);
  const config = { ...databaseConfig({ ...env, DATABASE_URL: env.DIRECT_URL }), connectionTimeoutMillis: PATIENCE.maxWait };
  const db = new PrismaClient({ adapter: new PrismaPg(config), errorFormat: 'minimal', transactionOptions: PATIENCE });
  try {
    return await work(db);
  } catch (error) {
    // Prisma's code for a transaction that could not begin in time, or took too long and was taken back.
    if ((error as { code?: string }).code === 'P2028') throw new SetupError(TOO_SLOW);
    throw error;
  } finally {
    await db.$disconnect();
  }
}

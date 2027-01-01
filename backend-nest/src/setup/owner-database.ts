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

/** Runs `work` on the address the owner uses for migrations, with the app's certificate check. */
export async function withOwnerDatabase<T>(env: Env, work: (db: PrismaClient) => Promise<T>): Promise<T> {
  const problem = addressProblem(env, 'DIRECT_URL');
  if (problem) throw new SetupError(`${problem}.`);
  const adapter = new PrismaPg(databaseConfig({ ...env, DATABASE_URL: env.DIRECT_URL }));
  const db = new PrismaClient({ adapter, errorFormat: 'minimal' });
  try {
    return await work(db);
  } finally {
    await db.$disconnect();
  }
}

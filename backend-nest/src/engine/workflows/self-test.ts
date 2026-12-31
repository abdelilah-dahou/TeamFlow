import { sleep } from 'workflow';
import { engineDeps } from '../deps.js';

async function readDatabase() {
  'use step';
  const { db, now } = engineDeps();
  await db.$queryRaw`SELECT 1`;
  return now().toISOString();
}

/** Two database steps with a pause between them: proves that background runs work here. */
export async function selfTestWorkflow() {
  'use workflow';
  const started = await readDatabase();
  await sleep('2s');
  return { started, finished: await readDatabase() };
}

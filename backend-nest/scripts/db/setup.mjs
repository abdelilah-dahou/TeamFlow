// Creates the two database roles and their default rights (prisma/setup/roles.sql).
// Run once per database, before the first migration. Safe to run twice.
//   ADMIN_DATABASE_URL       address of the "postgres" user
//   TEAMFLOW_OWNER_PASSWORD  for migrations (DIRECT_URL)
//   TEAMFLOW_APP_PASSWORD    for the running app (DATABASE_URL)
//   WORKFLOW_DATABASE        optional, local only: also create this database for Workflow
import { createHash, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { connect, required } from './connect.mjs';

function scramVerifier(password) {
  if (password.length < 16) throw new Error('Database passwords need at least 16 characters');
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password, salt, 4096, 32, 'sha256');
  const key = (label) => createHmac('sha256', salted).update(label).digest();
  const stored = createHash('sha256').update(key('Client Key')).digest('base64');
  return `SCRAM-SHA-256$4096:${salt.toString('base64')}$${stored}:${key('Server Key').toString('base64')}`;
}

const owner = scramVerifier(required('TEAMFLOW_OWNER_PASSWORD'));
const app = scramVerifier(required('TEAMFLOW_APP_PASSWORD'));
const sql = readFileSync(new URL('../../prisma/setup/roles.sql', import.meta.url), 'utf8')
  .replaceAll('__TEAMFLOW_OWNER_PASSWORD__', () => owner)
  .replaceAll('__TEAMFLOW_APP_PASSWORD__', () => app);

const db = await connect('ADMIN_DATABASE_URL');
try {
  await db.query(sql);
  const workflow = process.env.WORKFLOW_DATABASE;
  if (workflow) {
    const { rowCount } = await db.query('SELECT 1 FROM pg_database WHERE datname = $1', [workflow]);
    if (!rowCount) await db.query(`CREATE DATABASE ${db.escapeIdentifier(workflow)}`);
  }
  console.log('Database roles are ready.');
} catch (error) {
  // The message only: the failed statement would hold the verifiers.
  console.error('Database setup failed:', error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}

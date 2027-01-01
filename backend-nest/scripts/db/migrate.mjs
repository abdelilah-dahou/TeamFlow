// Applies the migrations as the owner role. The app never gets DIRECT_URL.
//   DIRECT_URL        address of teamflow_owner (online: the session pooler, port 5432)
//   DATABASE_CA_CERT  the database's certificate; required for an online database
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { certificateFor, required } from './connect.mjs';

function migrate(address) {
  const prisma = createRequire(import.meta.url).resolve('prisma/build/index.js');
  const { status } = spawnSync(process.execPath, [prisma, 'migrate', 'deploy'], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: address },
  });
  return status ?? 1;
}

/** Prisma's command reads the certificate from a file. Without these options it accepts any server. */
function migrateWithCertificate(address, ca) {
  const folder = mkdtempSync(join(tmpdir(), 'teamflow-ca-'));
  const file = join(folder, 'database-ca.crt');
  try {
    writeFileSync(file, ca);
    const url = new URL(address);
    url.searchParams.set('sslmode', 'require');
    url.searchParams.set('sslaccept', 'strict');
    url.searchParams.set('sslcert', file);
    return migrate(url.href);
  } finally {
    unlinkSync(file);
    rmdirSync(folder);
  }
}

const address = required('DIRECT_URL');
const ca = certificateFor(address);
process.exitCode = ca ? migrateWithCertificate(address, ca) : migrate(address);

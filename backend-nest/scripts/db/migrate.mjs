// Applies the migrations as the owner role. The app never gets DIRECT_URL.
//   DIRECT_URL  address of teamflow_owner (online: the session pooler, port 5432)
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { required } from './connect.mjs';

const prisma = createRequire(import.meta.url).resolve('prisma/build/index.js');
const { status } = spawnSync(process.execPath, [prisma, 'migrate', 'deploy'], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: required('DIRECT_URL') },
});
process.exit(status ?? 1);

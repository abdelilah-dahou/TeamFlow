// Makes .env.next, with new random secrets, for docker-compose.next.yml. Never overwrites it.
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const names = ['POSTGRES_PASSWORD', 'TEAMFLOW_OWNER_PASSWORD', 'TEAMFLOW_APP_PASSWORD', 'JWT_SECRET', 'JWT_REFRESH_SECRET'];
const lines = names.map((name) => `${name}=${randomBytes(32).toString('hex')}`);
const file = fileURLToPath(new URL('../.env.next', import.meta.url));
try {
  writeFileSync(file, `# Local secrets of the new TeamFlow. Never commit this file.\n${lines.join('\n')}\n`, { flag: 'wx', mode: 0o600 });
  console.log('.env.next created.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('.env.next already exists; left as it is.');
}

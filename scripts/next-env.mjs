// Makes .env.next, with new random secrets, for docker-compose.next.yml.
// Run again after an update: it adds the secrets that are missing and never changes one that is there.
import { randomBytes } from 'node:crypto';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const names = [
  'POSTGRES_PASSWORD', 'TEAMFLOW_OWNER_PASSWORD', 'TEAMFLOW_APP_PASSWORD',
  'JWT_SECRET', 'JWT_REFRESH_SECRET', 'INTEGRATION_ENCRYPTION_KEY',
];
const file = fileURLToPath(new URL('../.env.next', import.meta.url));

try {
  writeFileSync(file, '# Local secrets of the new TeamFlow. Never commit this file.\n', { flag: 'wx', mode: 0o600 });
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
}
const present = readFileSync(file, 'utf8');
const missing = names.filter((name) => !new RegExp(`^${name}=.`, 'm').test(present));
if (missing.length) {
  const start = present.endsWith('\n') ? '' : '\n';
  appendFileSync(file, start + missing.map((name) => `${name}=${randomBytes(32).toString('hex')}\n`).join(''));
}
console.log(missing.length ? `.env.next: added ${missing.join(', ')}.` : '.env.next is complete; left as it is.');

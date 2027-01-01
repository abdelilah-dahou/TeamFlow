// Makes the settings files for going online, outside the repository, with new random secrets.
//
//   node scripts/online/settings.mjs <folder> <certificate file>
//
//   api.env    goes into the Vercel project of the API
//   web.env    goes into the Vercel project of the web app
//   owner.env  stays on this computer: for migrations, the first admin, deploying and the outside check
//
// A file that exists is never changed. Lines without a value are filled in by hand; docs/GOING_ONLINE.md
// says where each value comes from.
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const secret = () => randomBytes(32).toString('hex');

/** The certificate on one line, as .env files and Vercel take it. */
function oneLine(file) {
  const text = readFileSync(file, 'utf8').trim();
  if (!text.includes('BEGIN CERTIFICATE') || text.includes('PRIVATE KEY')) throw new Error('This file is not a certificate.');
  return text.split(/\r?\n/).join('\\n');
}

function insideRepository(folder) {
  for (let at = folder; ; at = dirname(at)) {
    if (existsSync(join(at, '.git'))) return true;
    if (at === dirname(at)) return false;
  }
}

const files = (certificate) => ({
  'api.env': {
    DATABASE_URL: '',
    DATABASE_CA_CERT: certificate,
    JWT_SECRET: secret(),
    JWT_REFRESH_SECRET: secret(),
    INTEGRATION_ENCRYPTION_KEY: secret(),
    CRON_SECRET: secret(),
    CORS_ALLOWED_ORIGINS: '',
    AGENT_EMAIL_DOMAIN: '',
    AGENT_RUNS_ENABLED: 'false',
    GEMINI_API_KEY: '',
  },
  'web.env': { INTERNAL_API_URL: '', NEXT_PUBLIC_API_URL: '/api', NEXT_PUBLIC_APP_URL: '' },
  'owner.env': {
    DIRECT_URL: '',
    DATABASE_CA_CERT: certificate,
    REQUIRE_API_ROLES: '1',
    WEB_URL: '',
    API_URL: '',
    SUPABASE_URL: '',
    SUPABASE_PUBLISHABLE_KEY: '',
    DATABASE_HOST: '',
    VERCEL_ORG_ID: '',
    VERCEL_API_PROJECT_ID: '',
    VERCEL_WEB_PROJECT_ID: '',
  },
});

try {
  const [folder, certificateFile] = process.argv.slice(2);
  if (!folder || !certificateFile) throw new Error('Use: node scripts/online/settings.mjs <folder> <certificate file>');
  const target = resolve(folder);
  if (insideRepository(target)) throw new Error('Choose a folder outside the repository: these files hold secrets.');
  const wanted = files(oneLine(certificateFile));
  mkdirSync(target, { recursive: true });
  for (const [name, values] of Object.entries(wanted)) {
    const file = join(target, name);
    if (existsSync(file)) {
      console.log(`${name}: left as it is`);
      continue;
    }
    writeFileSync(file, Object.entries(values).map(([key, value]) => `${key}=${value}\n`).join(''), { flag: 'wx', mode: 0o600 });
    const empty = Object.keys(values).filter((key) => !values[key]);
    console.log(`${name}: made. Still to fill in: ${empty.join(', ')}`);
  }
} catch (error) {
  console.error(error.code ? `A file could not be used (${error.code}).` : error.message);
  process.exitCode = 1;
}

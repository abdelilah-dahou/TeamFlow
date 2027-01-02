// Checks a finished online TeamFlow from outside, without signing in and without changing anything.
//
//   node scripts/online/with.mjs <settings file> node scripts/online/check.mjs
//
//   WEB_URL, API_URL           the two addresses, for example https://teamflow.example
//   SUPABASE_URL               https://<project>.supabase.co
//   SUPABASE_PUBLISHABLE_KEY   the public key of that project; not a secret
//   DATABASE_HOST              the pooler's host; ports 5432 and 6543 are both tried. "host:port" tries one
//   CLERK_PUBLISHABLE_KEY      the public key of the Clerk application, the only way to sign in; not a secret
//   EXPECTED_VERSION           optional: the commit that should be online
//   --partial                  a check that cannot run is no failure (for a local stack)
//   --private-try-out          a Supabase switch that is still open is a warning, as long as no data can be
//                              read and no table listed; so are development keys of Clerk. Never use it once
//                              real users come
import { checkFromOutside } from './lib/outside.mjs';

const { env } = process;

function address(name) {
  const value = env[name] ?? '';
  if (!URL.canParse(value)) throw new Error(`${name} must be an address, for example https://teamflow.example`);
  const { protocol, origin, hostname } = new URL(value);
  if (protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(hostname)) throw new Error(`${name} must start with https://`);
  return origin;
}

function databases(value) {
  if (!value) return [];
  const [host, port] = value.split(':');
  return (port ? [Number(port)] : [5432, 6543]).map((number) => ({ host, port: number }));
}

function target() {
  const supabase = env.SUPABASE_URL ? address('SUPABASE_URL') : undefined;
  const project = supabase && new URL(supabase).hostname.split('.')[0];
  return {
    web: address('WEB_URL'),
    api: address('API_URL'),
    supabase,
    supabaseKey: env.SUPABASE_PUBLISHABLE_KEY,
    clerkKey: env.CLERK_PUBLISHABLE_KEY,
    databases: databases(env.DATABASE_HOST),
    // Supabase's pooler finds the project by the name after the dot.
    databaseUser: supabase ? `teamflow_app.${project}` : 'teamflow_app',
    version: env.EXPECTED_VERSION,
    tryOut: process.argv.includes('--private-try-out'),
  };
}

try {
  const results = await checkFromOutside(target());
  for (const { name, status, detail } of results) console.log(`${status.padEnd(4)}  ${name}${detail && `: ${detail}`}`);
  const failed = results.filter(({ status }) => status === 'FAIL').length;
  const skipped = results.filter(({ status }) => status === 'SKIP').length;
  const warnings = results.filter(({ status }) => status === 'WARN').length;
  const complete = process.argv.includes('--partial') || !skipped;
  if (warnings) console.log('\nWARNING: change what is marked WARN above before real users come.');
  console.log(`\n${results.length - failed - skipped - warnings} passed, ${warnings ? `${warnings} warning${warnings > 1 ? 's' : ''}, ` : ''}${failed} failed, ${skipped} not checked.`);
  process.exitCode = failed || !complete ? 1 : 0;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

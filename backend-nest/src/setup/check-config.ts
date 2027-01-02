import { readdirSync } from 'node:fs';
import { addresses, clerkProblems, NO_SECRET_KEY, sessionClaimsAreOn } from '../auth/clerk-settings.js';
import { aiIsForAll, passwordsAreOn, registrationIsOpen } from '../common/modes.js';
import { hookWorkspace } from '../deployments/provider.js';
import { configuredProviders } from '../engine/model/providers.js';
import type { PrismaClient } from '../generated/prisma/client.js';
import { addressProblem, withOwnerDatabase } from './owner-database.js';

type Env = Record<string, string | undefined>;

/** Texts hold names of settings, never their values. */
export interface Finding {
  name: string;
  status: 'OK' | 'WARN' | 'FAIL';
  detail: string;
}

const MIN_SECRET = 32;
const has = (env: Env, name: string) => Boolean(env[name]?.trim());
const isOnline = (env: Env) => Boolean(env.VERCEL);

function finding(name: string, problems: string[], ok: string): Finding {
  return problems.length ? { name, status: 'FAIL', detail: problems.join('; ') } : { name, status: 'OK', detail: ok };
}

function secrets(env: Env): Finding {
  const names = ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'INTEGRATION_ENCRYPTION_KEY'];
  const problems = names
    .filter((name) => (env[name] ?? '').length < MIN_SECRET)
    .map((name) => `${name} needs at least ${MIN_SECRET} characters`);
  const values = names.map((name) => env[name]).filter(Boolean);
  if (new Set(values).size < values.length) problems.push('each of these secrets needs a value of its own');
  if (isOnline(env) && (env.CRON_SECRET ?? '').length < 16) problems.push('CRON_SECRET needs at least 16 characters');
  return finding('Secrets', problems, `set: ${names.join(', ')}`);
}

function webAddress(env: Env): Finding {
  const known = has(env, 'CORS_ALLOWED_ORIGINS') || has(env, 'FRONTEND_URL');
  return finding('Web address', known ? [] : ['CORS_ALLOWED_ORIGINS or FRONTEND_URL is not set'], 'set');
}

/** Online, only tokens that were made for exactly the web app may count. */
function clerkParties(env: Env): string[] {
  const web = addresses(env.CORS_ALLOWED_ORIGINS || env.FRONTEND_URL);
  const same = addresses(env.CLERK_AUTHORIZED_PARTIES).join() === web.join();
  return isOnline(env) && !same ? ['CLERK_AUTHORIZED_PARTIES must be exactly the address of the web app'] : [];
}

const CLERK_KEYS = ['CLERK_SECRET_KEY', 'CLERK_PUBLISHABLE_KEY', 'NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'CLERK_KEY_ON_VERCEL'];

const KEYCLOAK = ['KEYCLOAK_CLIENT_ID', 'KEYCLOAK_URL', 'KEYCLOAK_ISSUER_URL'];

/** What nobody can check here, however TeamFlow learns who signs in. */
function clerkNote(env: Env, hidden: boolean): string {
  if (hidden) return '. The secret key is on Vercel; its value cannot be checked here';
  if (has(env, 'CLERK_SECRET_KEY') || !sessionClaimsAreOn(env)) return '';
  return ". Without the secret key; whether Clerk's session token carries the claims shows only when somebody signs in";
}

/**
 * CLERK_KEY_ON_VERCEL: the command that goes online saw the secret key there, where nobody can read it.
 * Clerk and Keycloak may stay off while passwords are on, but not half on.
 */
function signIn(env: Env): Finding {
  const passwords = passwordsAreOn(env);
  const clerk = CLERK_KEYS.some((name) => has(env, name)) || sessionClaimsAreOn(env);
  const hidden = has(env, 'CLERK_KEY_ON_VERCEL') && !has(env, 'CLERK_SECRET_KEY');
  const problems = clerk || !passwords ? [...clerkProblems(env), ...clerkParties(env)] : [];
  const open = problems.filter((problem) => !(hidden && problem === NO_SECRET_KEY));
  if (!['', 'on', 'off'].includes(env.PASSWORD_SIGN_IN?.trim().toLowerCase() ?? '')) open.push('PASSWORD_SIGN_IN must be "on" or "off"');
  if (!passwords && KEYCLOAK.some((name) => has(env, name))) open.push('PASSWORD_SIGN_IN is off, so only Clerk counts: remove the KEYCLOAK settings');
  const services = [
    { label: 'Keycloak', set: has(env, 'KEYCLOAK_CLIENT_ID'), other: has(env, 'KEYCLOAK_URL') || has(env, 'KEYCLOAK_ISSUER_URL'), needs: 'KEYCLOAK_CLIENT_ID and KEYCLOAK_URL' },
  ];
  const half = services.filter(({ set, other }) => set !== other);
  const states = [{ label: 'Clerk', set: clerk }, ...services].map(({ label, set }) => `${label}: ${set ? 'on' : 'off'}`).join(', ');
  open.push(...half.map(({ label, needs }) => `${label} is half set: it needs ${needs}, or neither`));
  return finding('Sign-in', open, `${passwords ? 'e-mail and password' : 'no passwords'}; ${states}${clerkNote(env, hidden)}`);
}

/** MODEL_KEY_ON_VERCEL: the command that goes online saw a key there, where nobody can read it. */
function modelProvider(env: Env): Finding {
  const names = configuredProviders({ env, fetch, now: () => new Date() }).map(({ label }) => label);
  if (!names.length && has(env, 'MODEL_KEY_ON_VERCEL')) return finding('Model provider', [], 'the key is on Vercel already; its value cannot be checked here');
  if (!names.length && env.AGENT_RUNS_ENABLED === 'false') {
    return finding('Model provider', [], 'none, and none is needed: the built-in agents are off');
  }
  return finding('Model provider', names.length ? [] : ['GEMINI_API_KEY, OPENAI_API_KEY and OLLAMA_BASE_URL are all unset; agents cannot work'], `set: ${names.join(', ')}`);
}

function deployments(env: Env): Finding {
  const hooks = ['DEV', 'STAGING', 'PRODUCTION'].map((name) => `DEPLOY_HOOK_URL_${name}`).filter((name) => has(env, name));
  const problems = [];
  if (hooks.length && !has(env, 'DEPLOY_HOOK_SECRET')) problems.push('a deploy hook is set but DEPLOY_HOOK_SECRET is not; its reports would be refused');
  if (hooks.length && !hookWorkspace(env)) problems.push('a deploy hook is set but DEPLOY_HOOK_WORKSPACE_ID does not name a workspace; none may use it');
  return finding('Deployments', problems, hooks.length ? `set: ${hooks.join(', ')}` : 'off');
}

function payments(env: Env): Finding {
  const on = has(env, 'STRIPE_SECRET_KEY');
  const deaf = on && !has(env, 'STRIPE_WEBHOOK_SECRET');
  return finding('Payments', deaf ? ['STRIPE_SECRET_KEY is set but STRIPE_WEBHOOK_SECRET is not; paid plans would never start'] : [], on ? 'on' : 'off');
}

function botRelay(env: Env): Finding {
  const secret = env.BOT_RELAY_SECRET?.trim() ?? '';
  const workspace = has(env, 'BOT_RELAY_WORKSPACE_ID');
  // "0" is how the command that goes online switches it off; the secret may stay.
  if (env.BOT_RELAY_WORKSPACE_ID?.trim() === '0' || (!secret && !workspace)) return finding('Bot relay', [], 'off');
  const problems = [];
  if (secret.length < MIN_SECRET) problems.push(`BOT_RELAY_SECRET needs at least ${MIN_SECRET} characters`);
  if (!(Number(env.BOT_RELAY_WORKSPACE_ID) > 0)) problems.push('BOT_RELAY_WORKSPACE_ID needs the number of the workspace');
  return finding('Bot relay', problems, 'on');
}

/** Who may make an account and who may use the AI keys. A mistyped value falls back to the strict one. */
function access(env: Env): Finding {
  const modes = { REGISTRATION_MODE: ['invited', 'open'], AI_ACCESS_MODE: ['approved', 'all'] };
  const wrong = Object.entries(modes).filter(([name, words]) => has(env, name) && !words.includes(env[name]!.trim().toLowerCase()));
  const problems = wrong.map(([name, words]) => `${name} must be "${words[0]}" or "${words[1]}"; "${words[0]}" counts now`);
  const registration = registrationIsOpen(env) ? 'anybody may make an account' : 'accounts need an invitation link';
  const agents = aiIsForAll(env) ? 'the agents of every workspace may use the AI keys' : 'the AI keys are for the workspaces platform staff allow';
  return finding('Access', problems, `${registration}; ${agents}`);
}

/** Helpful on a developer's computer, dangerous on the internet. */
function safety(env: Env): Finding {
  const onlyLocal = ['ALLOW_MOCK_BILLING', 'OUTBOUND_ALLOW_PRIVATE_HOSTS', 'AGENT_ALLOW_PLATFORM_GITHUB_TOKEN', 'ENABLE_API_DOCS'];
  const problems = onlyLocal.filter((name) => env[name]?.trim().toLowerCase() === 'true').map((name) => `${name} is true`);
  problems.push(...['LLM_FIXTURE_DIR', 'SEO_LOCAL_TARGET_REWRITES', 'CLERK_ISSUER', 'CLERK_API_URL'].filter((name) => has(env, name)).map((name) => `${name} is set`));
  if (env.TRUST_PROXY === 'false') problems.push('TRUST_PROXY is false, so all visitors would share one sign-in limit');
  if (!isOnline(env)) return finding('Safety', [], 'not checked: these are not online settings (VERCEL is not set)');
  return finding('Safety', problems, 'no local-only setting is on');
}

/** Someone who set it to false expects releases without a person. That is over. */
function releases(env: Env): Finding {
  const old = 'AGENT_REQUIRE_RELEASE_APPROVAL';
  if (env[old]?.trim().toLowerCase() !== 'false') return finding('Releases', [], 'every release needs a person');
  return { name: 'Releases', status: 'WARN', detail: `${old} is false, but no longer has an effect: every release needs a person. Remove it` };
}

export function checkSettings(env: Env): Finding[] {
  return [secrets, webAddress, signIn, modelProvider, deployments, payments, botRelay, access, releases, safety].map((check) => check(env));
}

/** The driver's text can hold the address, so only its code is shown. */
function unreadable(name: string, error: unknown): Finding {
  const { code, meta } = error as { code?: string; meta?: { driverAdapterError?: { cause?: { originalCode?: string } } } };
  return finding(name, [`could not be read (${meta?.driverAdapterError?.cause?.originalCode ?? code ?? 'no code'})`], '');
}

/** What the running app needs: its address, the certificate and the vector extension. */
export async function checkDatabase(env: Env, open: () => PrismaClient): Promise<Finding> {
  const problem = addressProblem(env, 'DATABASE_URL');
  if (problem) return finding('Database', [problem], '');
  const db = open();
  try {
    const [{ vector }] = await db.$queryRaw<{ vector: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') AS vector`;
    return finding('Database', vector ? [] : ['the vector extension is not installed'], 'connected, vector extension installed');
  } catch (error) {
    return unreadable('Database', error);
  } finally {
    await db.$disconnect();
  }
}

/** Only the owner role may see the list of migrations, so this needs DIRECT_URL. */
export async function checkMigrations(env: Env, open = withOwnerDatabase): Promise<Finding> {
  const name = 'Migrations';
  if (!has(env, 'DIRECT_URL')) return { name, status: 'WARN', detail: 'not checked: DIRECT_URL is not set. Never set it on Vercel' };
  const problem = addressProblem(env, 'DIRECT_URL');
  if (problem) return finding(name, [problem], '');
  try {
    const applied = await open(env, (db) => db.$queryRaw<{ name: string }[]>`
      SELECT migration_name AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`);
    const missing = migrationNames().filter((wanted) => !applied.some((migration) => migration.name === wanted));
    return finding(name, missing.length ? [`not applied: ${missing.join(', ')}`] : [], 'up to date');
  } catch (error) {
    return unreadable(name, error);
  }
}

function migrationNames(): string[] {
  return readdirSync(new URL('../../prisma/migrations', import.meta.url), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
}

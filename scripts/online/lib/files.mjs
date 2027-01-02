// The settings files outside the repository. None of their values is ever shown.
//   random.env   secrets made here, once
//   gemini.env   the key the owner typed here; missing when they add it on vercel.com
//   relay.env    the settings of the bot relay on this computer, with its secret; made by relay-on
//   public.env   Supabase's publishable key: no secret, but secret scanners take it for one
//   clerk.env    Clerk's publishable key: no secret either. The secret one is only on Vercel, or not needed when
//                CLERK_SESSION_CLAIMS=on says that Clerk's session token carries the claims
//   made.json    what was made on Vercel, and which parts passed; no secrets
//   api.env, web.env   sent to Vercel     owner.env   stays on this computer
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { TARGET } from './target.mjs';

/** A reason to stop, in words the owner can read. */
export class Stop extends Error {}

const file = (name) => join(TARGET.folder, name);
export const exists = (name) => existsSync(file(name));

export function readSettings(name, folder = TARGET.folder) {
  try {
    return { ...parseEnv(readFileSync(join(folder, name), 'utf8')) };
  } catch (error) {
    throw new Stop(`The settings file ${name} could not be read (${error.code ?? 'not readable'}).`);
  }
}

export function save(name, text) {
  mkdirSync(TARGET.folder, { recursive: true, mode: 0o700 });
  writeFileSync(file(name), text, { mode: 0o600 });
}
export const saveSettings = (name, values) => save(name, Object.entries(values).map(([key, value]) => `${key}=${value}\n`).join(''));

export function readMade() {
  const empty = { projects: {}, passed: {}, agentRuns: false };
  return exists('made.json') ? { ...empty, ...JSON.parse(readFileSync(file('made.json'), 'utf8')) } : empty;
}
export const saveMade = (made) => save('made.json', `${JSON.stringify(made, null, 2)}\n`);

/** The certificate on one line, as .env files and Vercel take it. */
function certificate() {
  const source = join(TARGET.secretsFolder, 'supabase-ca.crt');
  if (!existsSync(source)) throw new Stop('The certificate supabase-ca.crt is missing.');
  const text = readFileSync(source, 'utf8').trim();
  if (!text.includes('BEGIN CERTIFICATE') || text.includes('PRIVATE KEY')) throw new Stop('supabase-ca.crt is not a certificate.');
  return text.split(/\r?\n/).join('\\n');
}

function password(name) {
  const value = readSettings('teamflow-db.env', TARGET.secretsFolder)[name];
  if (!value) throw new Stop(`${name} is missing in teamflow-db.env.`);
  return encodeURIComponent(value);
}

/** Lets the check ask the Data API what a stranger would get. */
export function publishableKey() {
  const key = exists('public.env') && readSettings('public.env').SUPABASE_PUBLISHABLE_KEY;
  if (!key) throw new Stop(`public.env in ${TARGET.folder} needs SUPABASE_PUBLISHABLE_KEY, the publishable key at ${TARGET.supabase.dashboard}/settings/api-keys`);
  return key;
}

/** One sentence, then what the owner does. The address comes last, so that it can be clicked. */
export const keyMissing = (so = '') => `The Gemini key is missing${so}. The owner types it once here with owner-gemini-key.cmd, or adds it on Vercel: https://vercel.com/${TARGET.team}/${TARGET.projects.api.name}/settings/environment-variables?create=1&key=GEMINI_API_KEY&envs=production&type=secret`;

/** What others put on this computer before we start. */
export function requireInputs() {
  for (const name of ['TEAMFLOW_APP_PASSWORD', 'TEAMFLOW_OWNER_PASSWORD']) password(name);
  certificate();
}

const RANDOM = ['JWT_SECRET', 'JWT_REFRESH_SECRET', 'INTEGRATION_ENCRYPTION_KEY', 'CRON_SECRET'];

/** Made once. A new INTEGRATION_ENCRYPTION_KEY would make every saved GitHub connection unreadable. */
function randomSecrets() {
  if (!exists('random.env')) saveSettings('random.env', Object.fromEntries(RANDOM.map((name) => [name, randomBytes(32).toString('hex')])));
  const values = readSettings('random.env');
  const missing = RANDOM.filter((name) => !values[name]);
  if (missing.length) throw new Stop(`random.env is damaged: ${missing.join(', ')} missing. Do not make a new one; ask for help.`);
  return values;
}

/** Long enough for the API and the relay, which both refuse a shorter one. */
const MIN_RELAY_SECRET = 32;

/**
 * The settings of the relay on this computer, in the file the relay itself reads. The secret is made once;
 * without the file the next relay-on makes a new one. `enabled: false` also keeps the relay from starting.
 */
export function saveRelaySettings(made, { enabled }) {
  const kept = exists('relay.env') ? readSettings('relay.env').BOT_RELAY_SECRET ?? '' : '';
  const secret = kept.length >= MIN_RELAY_SECRET ? kept : randomBytes(32).toString('hex');
  saveSettings('relay.env', { BOT_RELAY_ENABLED: enabled, TEAMFLOW_URL: made.projects.api.address, BOT_RELAY_SECRET: secret });
}

/** What the API gets to know of the relay, or nothing while it was never switched on. "0" is off. */
function relayOf(made) {
  if (made.relayWorkspace === undefined) return undefined;
  const off = made.relayWorkspace === 0;
  if (off && !exists('relay.env')) return undefined; // Vercel keeps the "0" it has.
  if (!exists('relay.env')) throw new Stop('relay.env is missing, so the secret of the bot relay is lost. Run relay-on, which makes a new one, or relay-off.');
  return { secret: readSettings('relay.env').BOT_RELAY_SECRET, workspace: String(made.relayWorkspace) };
}

/** The settings of the relay, as the API gets them. */
export const RELAY_SETTINGS = ['BOT_RELAY_SECRET', 'BOT_RELAY_WORKSPACE_ID'];

/**
 * Every setting of the two Vercel projects. Secrets are stored as "sensitive": Vercel never shows them
 * again. A new setting of the app is one line here. `byOwner`: only the owner adds it, on vercel.com.
 */
export const SETTINGS = {
  api: {
    DATABASE_URL: { secret: true, value: ({ appAddress }) => appAddress },
    DATABASE_CA_CERT: { value: (known) => known.certificate },
    JWT_SECRET: { secret: true, value: ({ random }) => random.JWT_SECRET },
    JWT_REFRESH_SECRET: { secret: true, value: ({ random }) => random.JWT_REFRESH_SECRET },
    INTEGRATION_ENCRYPTION_KEY: { secret: true, value: ({ random }) => random.INTEGRATION_ENCRYPTION_KEY },
    CRON_SECRET: { secret: true, value: ({ random }) => random.CRON_SECRET },
    GEMINI_API_KEY: { secret: true, value: ({ gemini }) => gemini },
    CORS_ALLOWED_ORIGINS: { value: ({ made }) => made.projects.web.address },
    AGENT_EMAIL_DOMAIN: { value: () => TARGET.agentEmailDomain },
    AGENT_PROTECTED_REPOS: { value: () => TARGET.protectedRepositories },
    AGENT_RUNS_ENABLED: { value: ({ made }) => String(made.agentRuns) },
    // Decided by the owner: anybody may register, only workspaces they allowed may use the AI keys.
    REGISTRATION_MODE: { value: () => 'open' },
    AI_ACCESS_MODE: { value: () => 'approved' },
    AGENT_MAX_RUNS_PER_DAY: { value: () => '50' },
    // Decided by the owner on 2 January 2027: Clerk is the only way to sign in.
    PASSWORD_SIGN_IN: { value: () => 'off' },
    CLERK_PUBLISHABLE_KEY: { value: ({ clerkKey }) => clerkKey },
    // Only tokens that Clerk made for exactly this web address count.
    CLERK_AUTHORIZED_PARTIES: { value: ({ made }) => made.projects.web.address },
    // "on": the session token says who signs in. The API uses the secret key instead when it is there.
    CLERK_SESSION_CLAIMS: { value: ({ clerkClaims }) => (clerkClaims ? 'on' : 'off') },
    CLERK_SECRET_KEY: { secret: true, byOwner: true },
    // Not sent before the first relay-on.
    BOT_RELAY_SECRET: { secret: true, value: ({ relay }) => relay.secret },
    BOT_RELAY_WORKSPACE_ID: { value: ({ relay }) => relay.workspace },
  },
  web: {
    INTERNAL_API_URL: { value: ({ made }) => made.projects.api.address },
    NEXT_PUBLIC_API_URL: { value: () => '/api' },
    NEXT_PUBLIC_APP_URL: { value: ({ made }) => made.projects.web.address },
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: { value: ({ clerkKey }) => clerkKey },
    // Read when the web app is built: with "false" no page offers the built-in agents.
    NEXT_PUBLIC_AGENT_RUNS_ENABLED: { value: ({ made }) => String(made.agentRuns) },
  },
};

/** Anybody may register, so without these two a stranger's agents would spend the owner's money. */
export const LIMITS = ['AI_ACCESS_MODE', 'AGENT_MAX_RUNS_PER_DAY'];

const databaseAddress = (role, secret, port, options = '') => {
  const { host, name, userSuffix } = TARGET.database;
  return `postgresql://${role}${userSuffix}:${secret}@${host}:${port}/${name}${options}`;
};

/** Writes api.env, web.env and owner.env from what this computer has. Without `sendKey` the model key is left out. */
export function buildSettings(made, { sendKey, clerkKey, clerkClaims }) {
  if (!made.projects.api?.address || !made.projects.web?.address) throw new Stop('The two Vercel projects are not made yet. Run the part "projects" first.');
  requireInputs();
  const known = {
    made,
    relay: relayOf(made),
    clerkKey,
    clerkClaims,
    random: randomSecrets(),
    certificate: certificate(),
    gemini: sendKey && readSettings('gemini.env').GEMINI_API_KEY,
    appAddress: databaseAddress('teamflow_app', password('TEAMFLOW_APP_PASSWORD'), TARGET.database.appPort, '?pgbouncer=true'),
  };
  for (const part of ['api', 'web']) {
    const left = [...(sendKey ? [] : ['GEMINI_API_KEY']), ...(known.relay ? [] : RELAY_SETTINGS)];
    const sent = Object.entries(SETTINGS[part]).filter(([name, { byOwner }]) => !byOwner && !left.includes(name));
    const values = sent.map(([name, { value }]) => [name, value(known)]);
    const empty = values.filter(([, value]) => !value).map(([name]) => name);
    if (empty.length) throw new Stop(`No value for ${empty.join(', ')}.`);
    saveSettings(`${part}.env`, Object.fromEntries(values));
  }
  saveSettings('owner.env', {
    DIRECT_URL: databaseAddress('teamflow_owner', password('TEAMFLOW_OWNER_PASSWORD'), TARGET.database.ownerPort),
    DATABASE_CA_CERT: known.certificate,
    REQUIRE_API_ROLES: '1',
    WEB_URL: made.projects.web.address,
    API_URL: made.projects.api.address,
    SUPABASE_URL: TARGET.supabase.url,
    SUPABASE_PUBLISHABLE_KEY: publishableKey(),
    DATABASE_HOST: TARGET.database.host,
    CLERK_PUBLISHABLE_KEY: clerkKey,
  });
}

/** Stops when a settings file points anywhere else than the one database, whoever changed it. */
export function requireRightDatabase(settings) {
  for (const [name, role] of [['DATABASE_URL', 'teamflow_app'], ['DIRECT_URL', 'teamflow_owner']]) {
    if (!(name in settings)) continue;
    const { host, userSuffix } = TARGET.database;
    const address = URL.canParse(settings[name]) ? new URL(settings[name]) : {};
    if (address.hostname !== host || decodeURIComponent(address.username) !== role + userSuffix) {
      throw new Stop(`${name} does not point to the Supabase project ${TARGET.supabase.project}. Nothing was done.`);
    }
  }
  return settings;
}

/** Everything that must never be seen, also in the form it has inside an address. */
export function secretValues() {
  const values = [];
  const add = (name, folder, wanted) => {
    if (!existsSync(join(folder, name))) return;
    for (const [key, value] of Object.entries(readSettings(name, folder))) if (value && wanted(key)) values.push(value, encodeURIComponent(value));
  };
  add('teamflow-db.env', TARGET.secretsFolder, () => true);
  add('random.env', TARGET.folder, () => true);
  add('gemini.env', TARGET.folder, () => true);
  add('clerk.env', TARGET.folder, (key) => !key.endsWith('PUBLISHABLE_KEY') && key !== 'CLERK_SESSION_CLAIMS');
  add('relay.env', TARGET.folder, (key) => key === 'BOT_RELAY_SECRET');
  add('api.env', TARGET.folder, (key) => !(key in SETTINGS.api) || Boolean(SETTINGS.api[key].secret));
  add('owner.env', TARGET.folder, (key) => key === 'DIRECT_URL');
  return [...new Set(values)].sort((a, b) => b.length - a.length);
}

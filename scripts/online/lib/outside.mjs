// The checks of scripts/online/check.mjs. Each one returns null when all is well, or says what is wrong.
import { readFileSync } from 'node:fs';
import { clerkHost, isForDevelopment } from './clerk.mjs';
import { PLAIN_ACCEPTED, plainConnectionProblem } from './postgres.mjs';

const TIMEOUT_MS = 20000;
const REFUSED = [401, 403];
const WRONG_SECRET = 'Bearer outside-check-wrong-secret';

/** One address per part of the API that holds people's data. All need a sign-in. */
const PRIVATE_PATHS = [
  'auth/me', 'users', 'organizations', 'organizations/current', 'projects', 'tasks', 'tasks/my_tasks', 'comments',
  'agents/status', 'agents/traces', 'agents/approvals', 'agents/events', 'agents/events/stream', 'agents/custom',
  'deployments', 'integrations/github', 'notifications', 'pulse/dashboard', 'queues/metrics', 'seo/audits',
  'system/self-test/outside-check',
];
/** Only Vercel's own queue may call these. */
const BACKGROUND_PATHS = ['/.well-known/workflow/v1/flow', '/__workflow_nest_flow', '/api/.well-known/workflow/v1/flow'];

const HEADERS = {
  'strict-transport-security': /max-age=(?!0\b)\d{7,}/,
  'x-frame-options': /^DENY$/i,
  'x-content-type-options': /^nosniff$/i,
  'referrer-policy': /./,
  'permissions-policy': /camera=\(\)/,
  'content-security-policy': /default-src 'self'.*frame-ancestors 'none'.*object-src 'none'/,
};

async function request(url, options = {}) {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const response = await fetch(url, { redirect: 'manual', ...options, signal });
  // A live stream never ends by itself, so a body is only read when a check needs it.
  const body = options.readBody ? await response.text() : '';
  if (!options.readBody) await response.body?.cancel();
  return { status: response.status, headers: response.headers, body };
}

/** Runs `check` for each item at once and joins what is wrong. */
async function each(items, check) {
  const problems = await Promise.all(items.map(check));
  return problems.flat().filter(Boolean).join('; ') || null;
}

const pages = ({ web }) => each(['/', '/login', '/dashboard', '/projects'], async (path) => {
  const { status, body } = await request(web + path, { readBody: true });
  if (status !== 200) return `${path} answered ${status}`;
  return body.includes('TeamFlow') ? null : `${path} does not look like TeamFlow`;
});

const securityHeaders = ({ web }) => each(['/', '/login'], async (path) => {
  const { headers } = await request(web + path);
  return Object.entries(HEADERS)
    .filter(([name, wanted]) => !wanted.test(headers.get(name) ?? ''))
    .map(([name]) => `${path}: ${name} is missing or weak`);
});

const encryptedOnly = ({ web, api }) => each([web, api], async (base) => {
  const { status, headers } = await request(base.replace('https:', 'http:'));
  const moved = status >= 300 && status < 400 && headers.get('location')?.startsWith('https://');
  return moved ? null : `http:// of ${new URL(base).host} does not move on to https://`;
});

async function askHealth(base) {
  const { status, body } = await request(`${base}/api/health`, { readBody: true });
  return { status, healthy: status === 200 && body.includes('"database":"connected"') };
}

const health = ({ web, api }) => each([web, api], async (base) => {
  const { status, healthy } = await askHealth(base);
  return healthy ? null : `${base}/api/health answered ${status}${status === 503 ? ', the database is not reachable' : ''}`;
});

const closedWithoutSignIn = ({ web, api }) => each([web, api], async (base) => {
  const wrong = await each(PRIVATE_PATHS, async (path) => {
    const { status } = await request(`${base}/api/${path}`);
    return REFUSED.includes(status) ? null : `/api/${path} answered ${status}`;
  });
  const { status } = await request(`${base}/api/auth/me`, { headers: { authorization: 'Bearer not-a-session' } });
  const forged = REFUSED.includes(status) ? null : `an invented session got ${status}`;
  return [wrong, forged].filter(Boolean).map((problem) => `${base}: ${problem}`);
});

const docsClosed = ({ web, api }) => each([web, api], async (base) => {
  const { status } = await request(`${base}/api/docs`);
  return status === 404 || REFUSED.includes(status) ? null : `${base}/api/docs answered ${status}`;
});

const backgroundWork = ({ api }) => each(BACKGROUND_PATHS, async (path) => {
  const { status } = await request(api + path, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
  return status >= 400 ? null : `${path} accepted a stranger's call (${status})`;
});

const unsignedCalls = ({ web, api }) => each([web, api], (base) => each(
  ['/api/billing/webhook', '/api/deployments/1/provider_callback'],
  (path) => each([{}, { 'stripe-signature': 't=1,v1=00', 'x-teamflow-signature': 'sha256=00' }], async (signature) => {
    const headers = { 'content-type': 'application/json', ...signature };
    const { status } = await request(base + path, { method: 'POST', headers, body: '{"type":"outside.check"}' });
    // 503: payments or deploy callbacks are switched off, so nothing is accepted either.
    return [400, 401, 403, 404, 503].includes(status) ? null : `${base}${path} answered ${status}`;
  }),
));

const cleanUp = ({ web, api }) => each([web, api], (base) => each([{}, { authorization: WRONG_SECRET }], async (headers) => {
  const { status } = await request(`${base}/api/system/daily-cleanup`, { headers });
  return REFUSED.includes(status) ? null : `${base} answered ${status} ${headers.authorization ? 'to a wrong' : 'without a'} secret`;
}));

/** Open or closed, the way to the bots takes no wrong secret, and the web app does not pass it on. */
const botRelay = ({ web, api }) => each([web, api], (base) => each([{}, { authorization: WRONG_SECRET }], async (headers) => {
  const { status } = await request(`${base}/api/agents/bot-relay/claim`, { method: 'POST', body: '{"relay_id":"outside-check"}', headers: { ...headers, 'content-type': 'application/json' } });
  return REFUSED.includes(status) ? null : `${base} answered ${status} ${headers.authorization ? 'to a wrong' : 'without a'} secret`;
}));

async function versions({ web, api, version }) {
  const [page, direct, forwarded] = await Promise.all([request(web), request(`${api}/api/health`), request(`${web}/api/health`)]);
  const webVersion = page.headers.get('x-web-version');
  const apiVersion = direct.headers.get('x-api-version');
  if (!webVersion || !apiVersion || [webVersion, apiVersion].includes('unknown')) return 'the web app or the API does not say which version it is';
  if (webVersion !== apiVersion) return `the web app is ${webVersion}, the API is ${apiVersion}`;
  if (forwarded.headers.get('x-api-version') !== apiVersion) return 'the web app forwards to another API than the one given';
  return version && !version.startsWith(webVersion) ? `${webVersion} is online, not ${version.slice(0, 12)}` : null;
}

/** A switch the owner has not changed yet. Our own locks still hold, so a private try-out may go on. */
class OpenSwitch {
  constructor(text) {
    this.text = text;
  }
}

/** All is well, but not in the usual way, so the words say what was seen. */
class Seen {
  constructor(text) {
    this.text = text;
  }
}

/** Empty requests, so that even a broken version makes no account. */
const passwordsRefused = ({ web, api }) => each([web, api], async (base) => {
  const open = await each(['login', 'register', 'change-password', 'keycloak'], async (path) => {
    const { status } = await request(`${base}/api/auth/${path}`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } });
    return status === 403 ? null : `/api/auth/${path} answered ${status}, not 403`;
  });
  const { body } = await request(`${base}/api/auth/registration`, { readBody: true });
  const says = /"password_sign_in"\s*:\s*false/.test(body) ? null : 'the API does not say that passwords are off';
  return [open, says].filter(Boolean).map((problem) => `${base}: ${problem}`);
});

async function clerkOnLogin({ web, clerkKey }) {
  const { body, headers } = await request(`${web}/login`, { readBody: true });
  if (!body.includes(clerkKey)) return '/login does not carry the publishable key, so nobody can sign in';
  const allowed = new RegExp(`script-src [^;]*https://${clerkHost(clerkKey)?.replaceAll('.', '\\.')}[ ;]`);
  if (!allowed.test(headers.get('content-security-policy') ?? '')) return "the content rules of /login do not let Clerk's own address in";
  return isForDevelopment(clerkKey) ? new OpenSwitch('Clerk runs with development keys. Real users need production keys and a domain of your own') : null;
}
const withoutClerk = ({ clerkKey }) => !clerkKey && 'give CLERK_PUBLISHABLE_KEY';

/** Every table of the app, so that one forgotten table is found too. */
function tableNames() {
  const schema = readFileSync(new URL('../../../backend-nest/prisma/schema.prisma', import.meta.url), 'utf8');
  return [...schema.matchAll(/@@map\("(\w+)"\)/g)].map(([, name]) => name);
}

/** What the Data API gives a stranger: a table's rows, even none, or a list of tables. */
async function givenAway(supabase, headers) {
  const tables = await each(tableNames(), async (name) => {
    const { status } = await request(`${supabase}/rest/v1/${name}?limit=1`, { headers });
    return status < 300 ? `the table ${name} can be READ by anyone` : null;
  });
  const list = await request(`${supabase}/rest/v1/`, { headers, readBody: true });
  const names = list.status < 300 && /"\/\w+"/.test(list.body) ? 'anyone can see the LIST of tables' : null;
  const query = '{"query":"{__schema{queryType{fields{name}}}}"}';
  const graph = await request(`${supabase}/graphql/v1`, { method: 'POST', body: query, headers: { ...headers, 'content-type': 'application/json' }, readBody: true });
  return [tables, names, /"\w+Collection"/.test(graph.body) ? 'GraphQL shows anyone the LIST of tables' : null].filter(Boolean).join('; ');
}

const NO_CATALOGUE = 'PGRST002';
const ROUNDS = 6;
const PAUSE_MS = 2000;

/**
 * Supabase can also answer 503 PGRST002 for as long as the Data API is off: it cannot read the database.
 * A fault that passes says the same. So it counts only when the same answer comes every time, while
 * TeamFlow's own API reaches that database every time.
 */
async function steadilyOff(ask, { api, pauseMs = PAUSE_MS }) {
  const unproven = (why) => `nothing is proven: it answered 503 (${NO_CATALOGUE}), ${why}`;
  if (!api) return unproven('and no API of TeamFlow is online yet that could show whether the database is reachable');
  for (let round = 1; round <= ROUNDS; round += 1) {
    if (round > 1) await new Promise((resolve) => setTimeout(resolve, pauseMs));
    const [{ status, code }, { healthy }] = await Promise.all([ask(), askHealth(api)]);
    if (status !== 503 || code !== NO_CATALOGUE) return unproven(`and then ${status} (${code}). Try again`);
    if (!healthy) return unproven("and TeamFlow's own API does not reach the database either");
  }
  return new Seen(`it answered 503 (${NO_CATALOGUE}) ${ROUNDS} times in ${((ROUNDS - 1) * pauseMs) / 1000} seconds and gave no data, while TeamFlow's own API reached the database each time. So Supabase answers when the Data API is switched off`);
}

/**
 * With the Data API off, Supabase keeps the service running but shows it an empty schema, so asking
 * for "public" gives PGRST106, or it lets the service read nothing at all (see above). Any other answer
 * means it is on, or that nothing is proven.
 */
async function dataApi(target) {
  const { supabase, supabaseKey } = target;
  const headers = { apikey: supabaseKey, 'accept-profile': 'public' };
  const given = await givenAway(supabase, headers);
  if (given) return given;
  const ask = async () => {
    const { status, body } = await request(`${supabase}/rest/v1/accounts_user?select=id&limit=1`, { headers, readBody: true });
    return { status, code: /"code"\s*:\s*"(\w+)"/.exec(body)?.[1] ?? 'no code' };
  };
  const { status, code } = await ask();
  if (code === 'PGRST106') return null;
  if (status === 503 && code === NO_CATALOGUE) return steadilyOff(ask, target);
  if (code === '42501' || code.startsWith('PGRST2')) return new OpenSwitch('the Data API is on; it gives no data and lists no table, but switch it off');
  return `nothing is proven: it answered ${status} (${code}). Is the publishable key right?`;
}

async function databases({ databases: list, databaseUser }) {
  const found = await Promise.all(list.map(async ({ host, port }) => {
    const problem = await plainConnectionProblem({ host, port, user: databaseUser, timeoutMs: TIMEOUT_MS });
    return problem && { port, problem };
  }));
  const problems = found.filter(Boolean);
  const text = problems.map(({ port, problem }) => `port ${port}: ${problem}`).join('; ');
  return problems.length && problems.every(({ problem }) => problem === PLAIN_ACCEPTED) ? new OpenSwitch(text) : text || null;
}

const isOnline = ({ web, api }) => [web, api].every((url) => url.startsWith('https:'));

/** `needs` says what is missing when a check cannot run. */
export const CHECKS = [
  { name: 'Pages answer', run: pages },
  { name: 'Security headers', run: securityHeaders },
  { name: 'Only https', run: encryptedOnly, needs: (target) => !isOnline(target) && 'these are not https:// addresses' },
  { name: 'API and database healthy', run: health },
  { name: 'API closed without a sign-in', run: closedWithoutSignIn },
  { name: 'API description closed', run: docsClosed },
  { name: 'Background work closed', run: backgroundWork },
  { name: 'Unsigned calls refused', run: unsignedCalls },
  { name: 'Clean-up needs its secret', run: cleanUp },
  { name: 'Bot relay needs its secret', run: botRelay },
  { name: 'Web and API are the same version', run: versions },
  { name: 'Passwords refused', run: passwordsRefused, needs: withoutClerk },
  { name: 'Login page carries Clerk', run: clerkOnLogin, needs: withoutClerk },
  { name: 'Supabase Data API off', run: dataApi, needs: ({ supabase, supabaseKey }) => !(supabase && supabaseKey) && 'give SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY' },
  { name: 'Database refuses unencrypted connections', run: databases, needs: ({ databases: list }) => !list.length && 'give DATABASE_HOST' },
];

/** One check. One that breaks has not passed. Only in a private try-out is an open switch a warning. */
export async function runCheck({ name, run, needs }, target) {
  const missing = needs?.(target);
  if (missing) return { name, status: 'SKIP', detail: missing };
  const problem = await run(target).catch((error) => `could not be checked (${error.cause?.code ?? error.message})`);
  if (problem instanceof OpenSwitch) return { name, status: target.tryOut ? 'WARN' : 'FAIL', detail: problem.text };
  if (problem instanceof Seen) return { name, status: 'OK', detail: problem.text };
  return { name, status: problem ? 'FAIL' : 'OK', detail: problem ?? '' };
}

/** All checks, in order. */
export async function checkFromOutside(target) {
  const results = [];
  for (const check of CHECKS) results.push(await runCheck(check, target));
  return results;
}

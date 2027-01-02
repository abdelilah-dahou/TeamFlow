// Plants one problem at a time in a small copy of an online TeamFlow: the check must find each one.
//   node --test "scripts/online/*.test.mjs"
import assert from 'node:assert/strict';
import { createServer as createHttp } from 'node:http';
import { createServer as createTcp } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { CHECKS, checkFromOutside, runCheck } from './lib/outside.mjs';

const CLERK_KEY = `pk_live_${Buffer.from('clerk.example.com$').toString('base64')}`;
const CLERK_TEST_KEY = CLERK_KEY.replace('live', 'test');
const GOOD_HEADERS = {
  'strict-transport-security': 'max-age=63072000; includeSubDomains',
  'x-frame-options': 'DENY',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=()',
  'content-security-policy': "default-src 'self'; script-src 'self' https://clerk.example.com https://x.example.com; frame-ancestors 'none'; object-src 'none'",
  'x-web-version': 'abc123',
};
const PAGES = ['/', '/login', '/dashboard', '/projects'];
const SEALED = { code: 'PGRST106', message: 'Invalid schema: public' };

/** What the healthy copy answers: [status, body, headers]. */
function healthy({ method, url }) {
  const path = url.split('?')[0];
  if (path.startsWith('/rest/v1/')) return [406, JSON.stringify(SEALED)];
  if (path === '/login') return [200, `<title>TeamFlow</title><script data-clerk-publishable-key="${CLERK_KEY}"></script>`, GOOD_HEADERS];
  if (PAGES.includes(path)) return [200, '<title>TeamFlow</title>', GOOD_HEADERS];
  if (path === '/api/auth/registration') return [200, '{"registration":"open","password_sign_in":false}'];
  if (method === 'POST' && /^\/api\/auth\/(login|register|change-password|keycloak)$/.test(path)) return [403, ''];
  if (path === '/api/health') return [200, '{"status":"ok","database":"connected"}', { 'x-api-version': 'abc123' }];
  if (path === '/api/agents/bot-relay/claim') return [403, '{"detail":"The bot relay is not open to you."}'];
  if (path === '/api/docs') return [404, ''];
  if (path === '/graphql/v1') return [200, '{"errors":[{"message":"pg_graphql extension is not enabled."}]}'];
  if (method === 'POST') return [400, ''];
  return [401, ''];
}

const servers = {};
/** Path -> answer, for the planted problem of one test. */
let planted = {};
let target;
let postgres;

const refusal = (code, text) => {
  const fields = Buffer.from(`SFATAL\0C${code}\0M${text}\0\0`);
  const head = Buffer.from([0x45, 0, 0, 0, 0]);
  head.writeInt32BE(fields.length + 4, 1);
  return Buffer.concat([head, fields]);
};
const ASKS_FOR_PASSWORD = Buffer.from([0x52, 0, 0, 0, 8, 0, 0, 0, 10]);

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

before(async () => {
  servers.http = createHttp((req, res) => {
    const [status, body, headers] = planted[req.url.split('?')[0]]?.(req) ?? healthy(req);
    res.writeHead(status, headers).end(body);
  });
  servers.postgres = createTcp((socket) => {
    socket.on('error', () => {});
    socket.once('data', (data) => socket.write(data.readInt32BE(4) === 80877103 ? postgres.offer : postgres.answer));
  });
  const [http, tcp] = [await listen(servers.http), await listen(servers.postgres)];
  const base = `http://127.0.0.1:${http}`;
  target = { web: base, api: base, supabase: base, supabaseKey: 'public-key', clerkKey: CLERK_KEY, databases: [{ host: '127.0.0.1', port: tcp }], databaseUser: 'teamflow_app.invented', pauseMs: 5 };
});
beforeEach(() => {
  planted = {};
  postgres = { offer: 'S', answer: refusal('ESSLREQUIRED', 'SSL connection is required for user: teamflow_app') };
});
after(() => {
  servers.http.close();
  servers.postgres.close();
});

const problems = async (changes = {}) =>
  (await checkFromOutside({ ...target, ...changes })).filter(({ status }) => status === 'FAIL').map(({ name, detail }) => `${name}: ${detail}`);

test('a healthy version passes every check that can run', async () => {
  const results = await checkFromOutside(target);
  assert.deepEqual(results.filter(({ status }) => status !== 'OK').map(({ name }) => name), ['Only https']);
});

const without = (name) => () => [200, `TeamFlow ${CLERK_KEY}`, Object.fromEntries(Object.entries(GOOD_HEADERS).filter(([key]) => key !== name))];
const withHeader = (name, value) => () => [200, 'TeamFlow', { ...GOOD_HEADERS, [name]: value }];
const ok = () => [200, '[]'];
const PLANTS = {
  'a page is broken': ['/projects', () => [500, ''], /^Pages answer: \/projects answered 500/],
  'a page belongs to something else': ['/', () => [200, 'Parked domain', GOOD_HEADERS], /^Pages answer: \/ does not look/],
  'framing is allowed': ['/login', without('x-frame-options'), /^Security headers: \/login: x-frame-options/],
  'https may be dropped': ['/', withHeader('strict-transport-security', 'max-age=0'), /^Security headers: .*strict-transport/],
  'the content rules are gone': ['/', without('content-security-policy'), /^Security headers: .*content-security/],
  'the database is down': ['/api/health', () => [503, '{"database":"disconnected"}', { 'x-api-version': 'abc123' }], /^API and database healthy: .*not reachable/],
  'projects are open': ['/api/projects', ok, /^API closed without a sign-in: .*\/api\/projects answered 200/],
  'the event stream is open': ['/api/agents/events/stream', ok, /^API closed .*events\/stream answered 200/],
  'an invented session is accepted': ['/api/auth/me', ({ headers }) => [headers.authorization ? 200 : 401, '{}'], /^API closed .*invented session got 200/],
  'the way to the bots needs no secret': ['/api/agents/bot-relay/claim', ok, /^Bot relay needs its secret: .*without a secret/],
  'the way to the bots takes any secret': ['/api/agents/bot-relay/claim', ({ headers }) => [headers.authorization ? 200 : 403, '{}'], /^Bot relay needs its secret: .*to a wrong secret/],
  'the API description is public': ['/api/docs', ok, /^API description closed/],
  'anyone can start background work': ['/__workflow_nest_flow', ok, /^Background work closed: \/__workflow_nest_flow/],
  'an unsigned payment event is accepted': ['/api/billing/webhook', ok, /^Unsigned calls refused/],
  'a wrongly signed payment event is accepted': ['/api/billing/webhook', ({ headers }) => [headers['stripe-signature'] ? 200 : 400, ''], /^Unsigned calls refused/],
  'the clean-up needs no secret': ['/api/system/daily-cleanup', ok, /^Clean-up needs its secret: .*without a secret/],
  'the clean-up accepts any secret': ['/api/system/daily-cleanup', ({ headers }) => [headers.authorization ? 200 : 401, ''], /^Clean-up .*to a wrong secret/],
  'the web app is older than the API': ['/', withHeader('x-web-version', 'old999'), /^Web and API .*web app is old999, the API is abc123/],
  'the version is not known': ['/', withHeader('x-web-version', 'unknown'), /^Web and API .*does not say/],
  'somebody can sign in with a password': ['/api/auth/login', () => [400, ''], /^Passwords refused: .*\/api\/auth\/login answered 400, not 403/],
  'somebody can register with a password': ['/api/auth/register', () => [400, ''], /^Passwords refused: .*register answered 400/],
  'a password can be changed': ['/api/auth/change-password', () => [401, ''], /^Passwords refused: .*change-password answered 401/],
  'Keycloak is another way in': ['/api/auth/keycloak', () => [400, ''], /^Passwords refused: .*keycloak answered 400/],
  'the API still offers passwords': ['/api/auth/registration', () => [200, '{"registration":"open","password_sign_in":true}'], /^Passwords refused: .*does not say that passwords are off/],
  'the login page has no Clerk': ['/login', () => [200, 'TeamFlow', GOOD_HEADERS], /^Login page carries Clerk: .*does not carry/],
  'the content rules stop Clerk': ['/login', () => [200, `TeamFlow ${CLERK_KEY}`, { ...GOOD_HEADERS, 'content-security-policy': GOOD_HEADERS['content-security-policy'].replace('https://clerk.example.com ', '') }], /^Login page carries Clerk: the content rules/],
  'the Data API shows a table': ['/rest/v1/accounts_user', ok, /^Supabase Data API off: the table accounts_user can be READ/],
  'the Data API shows one forgotten table': ['/rest/v1/projects_project', ok, /^Supabase Data API off: the table projects_project can be READ/],
  'the Data API lists the tables': ['/rest/v1/', () => [200, '{"paths":{"/accounts_user":{}}}'], /^Supabase Data API off: .*LIST of tables/],
  'GraphQL lists the tables': ['/graphql/v1', () => [200, '{"data":{"__schema":{"queryType":{"fields":[{"name":"accountsUserCollection"}]}}}}'], /^Supabase Data API off: GraphQL shows/],
  'the Data API is on but closed': ['/rest/v1/accounts_user', () => [401, '{"code":"42501"}'], /^Supabase Data API off: .*switch it off/],
  'the Supabase key is wrong': ['/rest/v1/accounts_user', () => [401, '{"message":"Invalid API key"}'], /^Supabase Data API off: nothing is proven/],
};
for (const [name, [path, answer, expected]] of Object.entries(PLANTS)) {
  test(`found: ${name}`, async () => {
    planted = { [path]: answer };
    const found = await problems();
    assert.equal(found.length, 1, found.join('\n'));
    assert.match(found[0], expected);
  });
}

test('the Data API that reads nothing counts as off only when it stays so and the database is well', async () => {
  const nothing = () => [503, '{"code":"PGRST002","message":"Could not query the database for the schema cache. Retrying."}'];
  const dataApi = async (changes = {}) => {
    const check = CHECKS.find(({ name }) => name === 'Supabase Data API off');
    const { status, detail } = await runCheck(check, { ...target, tryOut: true, ...changes });
    return `${status} ${detail}`;
  };
  let asked = 0;
  /** `later` answers from the given request on. */
  const until = (number, later) => () => ((asked += 1) < number ? nothing() : later());
  planted = { '/rest/v1/': nothing, '/rest/v1/accounts_user': until(Infinity) };
  assert.match(await dataApi(), /^OK it answered 503 \(PGRST002\) 6 times .* reached the database each time/);
  assert.equal(asked, 8); // For its rows, once to learn the answer, and six times to see that it stays.

  for (const [later, says] of [[() => [401, '{"code":"42501"}'], /^FAIL nothing is proven: .* and then 401 \(42501\)/], [ok, /^FAIL nothing is proven: .* and then 200/]]) {
    asked = 0;
    planted['/rest/v1/accounts_user'] = until(8, later);
    assert.match(await dataApi(), says);
  }
  asked = 0;
  planted = { '/rest/v1/accounts_user': nothing, '/api/health': until(4, () => [200, '{"database":"connected"}']) };
  assert.match(await dataApi(), /^FAIL nothing is proven: .*own API does not reach the database either/);
  planted = { '/rest/v1/accounts_user': nothing };
  assert.match(await dataApi({ api: undefined }), /^FAIL nothing is proven: .*no API of TeamFlow is online yet/);
  // A table that can be read counts more than any steady answer.
  planted['/rest/v1/projects_project'] = ok;
  assert.match(await dataApi(), /^FAIL the table projects_project can be READ/);
});

const DATABASE_PLANTS = {
  'accepts a connection without encryption': [{ offer: 'S', answer: ASKS_FOR_PASSWORD }, /without encryption is accepted/],
  'offers no encryption': [{ offer: 'N', answer: ASKS_FOR_PASSWORD }, /not offered/],
  'refuses for another reason': [{ offer: 'S', answer: refusal('XX000', 'Tenant or user not found') }, /nothing is proven/],
};
for (const [name, [answers, expected]] of Object.entries(DATABASE_PLANTS)) {
  test(`found: the database ${name}`, async () => {
    postgres = answers;
    const found = await problems();
    assert.equal(found.length, 1, found.join('\n'));
    assert.match(found[0], expected);
  });
}

test('a private try-out: open switches are warnings, but data, a list of tables or no encryption still fail', async () => {
  const closed = [401, '{"code":"42501"}'];
  const supabase = async (changes) => (await checkFromOutside({ ...target, tryOut: true, ...changes })).slice(-2).map(({ status }) => status);
  planted = { '/rest/v1/accounts_user': () => closed };
  postgres = { offer: 'S', answer: ASKS_FOR_PASSWORD };
  assert.deepEqual(await supabase(), ['WARN', 'WARN']);
  assert.deepEqual(await supabase({ tryOut: false }), ['FAIL', 'FAIL']);
  for (const leak of ['/rest/v1/projects_project', '/rest/v1/accounts_user']) {
    planted = { '/rest/v1/accounts_user': () => closed, [leak]: ok };
    assert.deepEqual(await supabase(), ['FAIL', 'WARN']);
  }
  planted = { '/rest/v1/accounts_user': () => closed, '/rest/v1/': () => [200, '{"paths":{"/accounts_user":{}}}'] };
  postgres = { offer: 'N', answer: ASKS_FOR_PASSWORD };
  assert.deepEqual(await supabase(), ['FAIL', 'FAIL']);
});

test('development keys of Clerk are a warning in a private try-out, and a failure otherwise', async () => {
  planted = { '/login': () => [200, `TeamFlow ${CLERK_TEST_KEY}`, GOOD_HEADERS] };
  const status = async (tryOut) => (await checkFromOutside({ ...target, clerkKey: CLERK_TEST_KEY, tryOut })).find(({ name }) => name === 'Login page carries Clerk').status;
  assert.deepEqual([await status(true), await status(false)], ['WARN', 'FAIL']);
});

test('the check never sends anything that could make an account', async () => {
  const sent = [];
  planted = Object.fromEntries(['login', 'register', 'change-password', 'keycloak'].map((path) => [`/api/auth/${path}`, (req) => {
    req.on('data', (data) => sent.push(String(data)));
    return [403, ''];
  }]));
  await problems();
  assert.ok(sent.length && sent.every((body) => body === '{}'), sent.join());
});

test('found: another version than expected is online', async () => {
  assert.deepEqual(await problems({ version: 'abc123def456' }), []);
  assert.match((await problems({ version: 'fff' }))[0], /abc123 is online, not fff/);
});

test('found: the web app uses another API', async () => {
  const other = createHttp((req, res) => res.writeHead(200, { 'x-web-version': 'abc123', 'x-api-version': 'old999' }).end());
  const versions = CHECKS.find(({ name }) => name.startsWith('Web and API'));
  assert.match(await versions.run({ ...target, web: `http://127.0.0.1:${await listen(other)}` }), /forwards to another API/);
  other.close();
});

test('found: http:// stays unencrypted', async () => {
  const onlyHttps = CHECKS.find(({ name }) => name === 'Only https');
  const online = { web: target.web.replace('http:', 'https:'), api: target.api.replace('http:', 'https:') };
  assert.match(await onlyHttps.run(online), /does not move on/);
  planted = { '/': () => [308, '', { location: 'https://teamflow.example/' }] };
  assert.equal(await onlyHttps.run(online), null);
});

test('an address that does not answer fails; a check without its settings is only skipped', async () => {
  const results = await checkFromOutside({ ...target, web: 'http://127.0.0.1:1', supabaseKey: undefined, clerkKey: undefined, databases: [] });
  assert.equal(results.find(({ name }) => name === 'Pages answer').status, 'FAIL');
  assert.equal(results.filter(({ status }) => status === 'SKIP').length, 5);
});

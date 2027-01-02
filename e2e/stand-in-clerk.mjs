// A Clerk of our own on this computer, for the journeys where Clerk is the only way to sign in. It has invented
// keys and people, and signs session tokens as Clerk does. The API checks those as it checks real ones; the
// browser gets a small script in the place of Clerk's. What only the real Clerk can show is listed in README.md.
import { createSign, generateKeyPairSync, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

/** The address in the invented publishable key. The tests answer for it, so nothing leaves the computer. */
const HOST = 'clerk.example.test';
const SECRET_KEY = 'sk_test_invented-for-the-journeys';
const PUBLISHABLE_KEY = `pk_test_${Buffer.from(`${HOST}$`).toString('base64')}`;

/** Runs in the page, in the place of Clerk's own script. */
function inBrowser(host) {
  const KEPT = 'stand-in-clerk';
  const listeners = new Set();
  let options = {};
  let person = null;
  const ask = (path, body) => fetch(`https://${host}${path}`, { method: 'POST', body: JSON.stringify(body) }).then((answer) => answer.json());
  const session = () => person && {
    id: person.session, status: 'active', user: person, factorVerificationAge: null,
    lastActiveToken: { jwt: { claims: { sub: person.id, sid: person.session } } },
    getToken: async () => (await ask('/token', { id: person.id })).token,
  };
  const everything = () => ({ client: { sessions: person ? [session()] : [] }, user: person, session: session(), organization: null });
  const change = (next) => {
    person = next;
    if (next) localStorage.setItem(KEPT, JSON.stringify(next));
    else localStorage.removeItem(KEPT);
    // Clerk's own library reads the last state from this name.
    const now = (clerk.__internal_lastEmittedResources = everything());
    Object.assign(clerk, now);
    listeners.forEach((listener) => listener(now));
  };
  const form = (title, path) => (node, { fallbackRedirectUrl, initialValues } = {}) => {
    if (person) return options.routerPush(fallbackRedirectUrl);
    node.innerHTML = `<form><h1>${title}</h1><label>Email address <input name="email" type="email"></label><button>Continue</button><p role="alert"></p></form>`;
    const email = node.querySelector('input');
    email.value = initialValues?.emailAddress ?? '';
    node.querySelector('form').addEventListener('submit', async (event) => {
      event.preventDefault();
      const known = await ask(path, { email: email.value });
      if (!known.id) return (node.querySelector('[role=alert]').textContent = 'No such account');
      change(known);
      options.routerPush(fallbackRedirectUrl);
    });
  };
  const empty = (node) => (node.innerHTML = '');
  const clerk = {
    loaded: false, version: 'stand-in', instanceType: 'development', frontendApi: host, isStandardBrowser: true,
    async load(given) {
      options = given;
      change(JSON.parse(localStorage.getItem(KEPT)));
      clerk.loaded = true;
    },
    addListener(listener, { skipInitialEmit } = {}) {
      listeners.add(listener);
      if (!skipInitialEmit) listener(clerk.__internal_lastEmittedResources);
      return () => listeners.delete(listener);
    },
    status: 'ready',
    on: (name, handler, { notify } = {}) => void (name === 'status' && notify && handler('ready')),
    off() {}, async __internal_updateProps() {},
    async signOut({ redirectUrl } = {}) {
      change(null);
      options.routerPush(redirectUrl ?? '/');
    },
    mountSignIn: form('Stand-in: sign in', '/sign-in'), unmountSignIn: empty,
    mountSignUp: form('Stand-in: sign up', '/sign-up'), unmountSignUp: empty,
    openUserProfile() {
      document.body.insertAdjacentHTML('beforeend', '<div role="dialog" aria-label="Stand-in: profile">Your profile at Clerk</div>');
    },
  };
  window.Clerk = clerk;
  window.__internal_ClerkUICtor = class {};
}

/** `claims`: without the secret key. The session token says the address, as set under "Customize session token" in Clerk. */
export async function startStandInClerk(webAddress, { claims = false } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const people = new Map();
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const claimsOf = ({ email, banned }) => ({ email, email_verified: !banned, name: 'Nora Invented' });
  const token = (sub) => {
    const now = Math.floor(Date.now() / 1000);
    const text = `${part({ alg: 'RS256', typ: 'JWT', kid: 'stand-in' })}.${part({ iss: address, sub, azp: webAddress, iat: now, nbf: now - 10, exp: now + 60, ...(claims && claimsOf(people.get(sub))) })}`;
    return `${text}.${createSign('sha256').update(text).sign(privateKey).toString('base64url')}`;
  };
  const known = (person) => (person ? { id: person.id, email: person.email, session: `sess_${randomUUID()}` } : {});
  const byEmail = (email) => [...people.values()].find((person) => person.email === email.toLowerCase());
  /** What the script in the page asks. "blocked" in an address: Clerk blocked that person; in claims,
   *  which cannot say that, the address is not verified. */
  const fromPage = {
    '/sign-up': ({ email }) => {
      const person = byEmail(email) ?? { id: `user_${randomUUID()}`, email: email.toLowerCase(), banned: email.includes('blocked') };
      people.set(person.id, person);
      return known(person);
    },
    '/sign-in': ({ email }) => known(byEmail(email)),
    '/token': ({ id }) => ({ token: token(id) }),
  };
  /** What the API asks with the secret key. */
  const fromApi = (url, secret) => {
    const person = secret === `Bearer ${SECRET_KEY}` ? people.get(decodeURIComponent(url.replace('/v1/users/', ''))) : undefined;
    return person && {
      primary_email_address_id: 'idn_1', first_name: 'Nora', last_name: 'Invented', banned: Boolean(person.banned),
      email_addresses: [{ id: 'idn_1', email_address: person.email, verification: { status: 'verified' } }],
    };
  };
  const server = createServer(async (req, res) => {
    let text = '';
    for await (const piece of req) text += piece;
    const answer = (body, type = 'application/json') => res.writeHead(body ? 200 : 404, { 'content-type': type, 'access-control-allow-origin': '*' }).end(body || '{}');
    if (req.url.startsWith('/npm/')) return answer(`(${inBrowser})(${JSON.stringify(HOST)})`, 'text/javascript');
    if (req.url === '/.well-known/jwks.json') return answer(JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'stand-in', alg: 'RS256' }] }));
    if (req.method === 'POST' && fromPage[req.url]) return answer(JSON.stringify(fromPage[req.url](JSON.parse(text))));
    return answer(JSON.stringify(fromApi(req.url, req.headers.authorization)));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const address = `http://127.0.0.1:${server.address().port}`;
  return {
    address,
    web: { NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: PUBLISHABLE_KEY },
    api: {
      PASSWORD_SIGN_IN: 'off', ...(claims ? { CLERK_SECRET_KEY: '', CLERK_SESSION_CLAIMS: 'on' } : { CLERK_SECRET_KEY: SECRET_KEY }), CLERK_PUBLISHABLE_KEY: PUBLISHABLE_KEY, CLERK_AUTHORIZED_PARTIES: webAddress,
      CLERK_ISSUER: address, CLERK_API_URL: `${address}/v1`,
    },
    stop: () => server.close(),
  };
}

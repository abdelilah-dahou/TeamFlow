import { createHmac } from 'node:crypto';

export const loginOf = (name) => ({ email: `${name}@example.test`, password: 'ci-secret-Parity-2026' });

/** Not moved to NestJS yet: the clear 503, or no such route at all. */
export const notAvailable = ({ status, body }) =>
  (status === 503 && body?.message === 'This feature is not available in this version of TeamFlow yet.')
  || (status === 404 && /^Cannot [A-Z]+ /.test(body?.message ?? ''));

/** One HTTP client per person. `base` is the gateway; `django` is only set for the reference. */
export class Client {
  constructor(stack) {
    this.stack = stack;
    this.tokens = {};
    this.djangoTokens = {};
    this.logins = {};
    this.requests = 0;
  }

  /**
   * Every request comes from a visitor of its own, as behind a proxy: the new version limits
   * sign-ins per address, and a comparison sends more of them than one visitor may.
   */
  #visitor() {
    this.requests += 1;
    return this.stack.django ? {} : { 'x-forwarded-for': `198.18.${this.requests >> 8}.${this.requests & 255}` };
  }

  /** `via: 'django'`: the gateway never had this route; nginx sent it to Django. The new version serves it itself. */
  async send({ method = 'GET', path, body, raw, headers = {}, as, via }) {
    const django = via === 'django' && this.stack.django;
    const auth = as ? { authorization: `Bearer ${django ? await this.#djangoToken(as) : this.tokens[as]}` } : {};
    const payload = raw ?? (body === undefined ? undefined : JSON.stringify(body));
    const response = await fetch(`${django ? this.stack.django : this.stack.base}${path}`, {
      method,
      headers: { ...(payload === undefined ? {} : { 'content-type': 'application/json' }), ...auth, ...this.#visitor(), connection: 'close', ...headers },
      body: payload,
      redirect: 'manual',
    });
    const text = await response.text();
    let parsed = text;
    try { parsed = JSON.parse(text); } catch { /* not JSON: compare the text */ }
    return { status: response.status, body: parsed };
  }

  async #djangoToken(name) {
    if (!this.djangoTokens[name]) {
      const response = await fetch(`${this.stack.django}/api/auth/login/`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(this.logins[name]),
      });
      if (!response.ok) throw new Error(`Django refused ${name}'s sign-in: ${response.status}`);
      this.djangoTokens[name] = (await response.json()).access;
    }
    return this.djangoTokens[name];
  }

  /** Keeps the token of a sign-in or registration under `name`. */
  remember(name, login, answer) {
    if (login) this.logins[name] = login;
    if (answer.body?.access) this.tokens[name] = answer.body.access;
    delete this.djangoTokens[name];
  }

  /** Creates an account with its own workspace. */
  async register(name) {
    const login = loginOf(name);
    const answer = await this.send({ method: 'POST', path: '/api/auth/register', body: { ...login, name } });
    if (answer.status !== 201) throw new Error(`Could not register ${name}: ${answer.status} ${JSON.stringify(answer.body)}`);
    this.remember(name, login, answer);
    return answer;
  }
}

const hmac = (secret, data) => createHmac('sha256', secret).update(data).digest('hex');
const now = () => Math.floor(Date.now() / 1000);

/** The three signatures TeamFlow checks on calls from outside. */
export const SIGNATURES = {
  stripe: (body, secret, at = now()) => ({ 'stripe-signature': `t=${at},v1=${hmac(secret, `${at}.${body}`)}` }),
  deployment: (body, secret) => ({ 'x-teamflow-signature': `sha256=${hmac(secret, body)}` }),
  slack: (body, secret, at = now()) => ({
    'x-slack-request-timestamp': String(at),
    'x-slack-signature': `v0=${hmac(secret, `v0:${at}:${body}`)}`,
  }),
};

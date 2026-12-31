import { SetupError, type Terminal } from './terminal.js';

/** An agent as the API gives it: the same fields from the Python version and from this one. */
export interface ApiAgent {
  id: number;
  name: string;
  title: string;
  instructions: string;
  can_write_code: boolean;
  is_active: boolean;
}

export interface TeamFlowApi {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: object): Promise<T>;
  patch<T>(path: string, body: object): Promise<T>;
}

function apiBase(address: string): string {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    throw new SetupError('Give the address of TeamFlow, for example http://localhost:3100');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
    throw new SetupError('Use https:// for an online TeamFlow: your password goes to this address.');
  }
  return `${url.origin}/api`;
}

/** Texts of a refusal, whichever shape the API gave them. */
function reasons(body: unknown): string {
  if (typeof body === 'string') return body.slice(0, 200);
  if (Array.isArray(body)) return body.map(reasons).join(' ');
  if (!body || typeof body !== 'object') return '';
  const { message, detail, ...fields } = body as Record<string, unknown>;
  if (message ?? detail) return reasons(message ?? detail);
  return Object.entries(fields).map(([name, value]) => `${name}: ${reasons(value)}`).join(' ');
}

/** Signs in as the person at the keyboard. The password and the session stay in memory. */
export async function signIn(terminal: Terminal, address: string, send: typeof fetch = fetch): Promise<TeamFlowApi> {
  const base = apiBase(address);
  let token = '';
  const call = async <T>(method: string, path: string, body?: object): Promise<T> => {
    const headers = { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) };
    let response: Response;
    try {
      response = await send(`${base}${path}`, { method, headers, redirect: 'error', body: body && JSON.stringify(body) });
    } catch {
      throw new SetupError(`${new URL(base).origin} does not answer.`);
    }
    const answer: unknown = await response.json().catch(() => null);
    if (!response.ok) throw new SetupError(`TeamFlow answered ${response.status}. ${reasons(answer)}`.trim());
    return answer as T;
  };
  const email = await terminal.ask(`E-mail of an owner or admin on ${new URL(base).origin}: `);
  const password = await terminal.askHidden('Password (not shown): ');
  token = (await call<{ access: string }>('POST', '/auth/login/', { email, password })).access;
  return {
    get: (path) => call('GET', path),
    post: (path, body) => call('POST', path, body),
    patch: (path, body) => call('PATCH', path, body),
  };
}

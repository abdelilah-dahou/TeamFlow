// Everything TeamFlow talks to outside itself, in one small server:
//   /github-api   GitHub's REST API          /<owner>/<name>.git   the same repositories over Git
//   /ollama       the language model         /hook                 a deployment provider
//   /slack        a Slack webhook            /site                 a page for the SEO audit
import { createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import { FakeGitHub } from './fake-github.mjs';
import { GitStore } from './git-store.mjs';
import { SECRETS } from './settings.mjs';

const SITE = '<!doctype html><html><head><title>Parity shop</title></head><body><h1>Shop</h1><h1>Again</h1><img src="a.png"></body></html>';

async function read(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

const parse = (text) => { try { return JSON.parse(text); } catch { return text; } };

export class Fakes {
  /** `model(system, prompt)` returns a text, or null for "no answer". */
  constructor({ model = () => null } = {}) {
    this.store = new GitStore();
    this.github = new FakeGitHub(this.store);
    this.model = model;
    this.received = [];
    this.hookAnswer = [202, 'queued'];
  }

  async start() {
    this.server = createServer((request, response) => {
      this.#route(request, response).catch((error) => {
        console.error('Fake server:', error);
        if (!response.headersSent) response.writeHead(500);
        response.end();
      });
    });
    // Git work here can stop everything for some seconds; that must not close a connection someone is about to use.
    this.server.keepAliveTimeout = 0;
    // Docker Desktop reaches 127.0.0.1 of this computer; on Linux a container only reaches its other addresses.
    const host = process.platform === 'linux' ? '0.0.0.0' : '127.0.0.1';
    await new Promise((done, failed) => this.server.on('error', failed).listen(0, host, done));
    const { port } = this.server.address();
    this.local = `http://127.0.0.1:${port}`;
    this.docker = `http://host.docker.internal:${port}`;
    return this;
  }

  stop() {
    this.server?.closeAllConnections();
    this.server?.close();
    this.store.close();
  }

  /** What arrived at the hook and Slack since the last call. */
  takeReceived() {
    return this.received.splice(0);
  }

  /** Exact texts that differ on every run, and what to call them. */
  aliases(repo) {
    const commits = this.store.commits(repo);
    const names = commits.map((sha, i) => [sha, `<commit ${i + 1}>`]);
    return [[this.local, '<outside>'], [this.docker, '<outside>'], ...names, ...names.map(([sha, label]) => [sha.slice(0, 7), label])];
  }

  async #route(request, response) {
    const url = new URL(request.url, 'http://fake');
    const send = (status, body, type = 'application/json') => {
      response.writeHead(status, { 'content-type': type });
      response.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    if (/^\/[^/]+\/[^/]+\.git\//.test(url.pathname)) return this.store.serve(request, response, url);
    const body = await read(request);
    if (url.pathname.startsWith('/github-api/')) {
      const [status, answer] = this.github.handle(request.method, url.pathname.slice('/github-api'.length), url.searchParams, body ? parse(body) : {}, request.headers);
      return send(status, answer, typeof answer === 'string' ? 'text/plain' : undefined);
    }
    if (url.pathname === '/ollama/api/tags') return send(200, { models: [{ name: 'parity' }] });
    if (url.pathname === '/ollama/api/generate') {
      const { system = '', prompt = '' } = parse(body);
      const text = this.model(system, prompt);
      return text === null ? send(500, { error: 'no saved answer' }) : send(200, { response: text });
    }
    if (url.pathname === '/hook') {
      const right = `sha256=${createHmac('sha256', SECRETS.deployment).update(body).digest('hex')}`;
      this.received.push({ to: 'deployment provider', body: parse(body), signature: request.headers['x-teamflow-signature'] === right ? 'right' : 'wrong' });
      return send(...this.hookAnswer, 'text/plain');
    }
    if (url.pathname === '/slack') {
      this.received.push({ to: 'slack', body: parse(body) });
      return send(200, 'ok', 'text/plain');
    }
    if (url.pathname === '/site') return send(200, SITE, 'text/html');
    return send(404, { message: `Nothing at ${url.pathname}` });
  }
}

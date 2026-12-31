import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { generateTextDetailed } from './generate-text.js';
import type { ModelDeps } from './types.js';

/**
 * The real SDKs against a server on this computer that fails in every way a provider can.
 * Nothing leaves the computer: the fetch below sends every address there.
 */
type Reply = (response: ServerResponse) => void;
interface Received {
  url: string;
  headers: IncomingMessage['headers'];
  body: any;
}

const PROMPT = { system: 'You are a tester.', user: 'Say hello é🚀' };
const KEY = 'ci-secret-model-key';
let server: Server;
let base: string;
let replies: Reply[];
let received: Received[];
let warn: ReturnType<typeof vi.spyOn>;

const json = (status: number, body: unknown): Reply => (response) => {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(JSON.stringify(body));
};
/** Promises 500 bytes, sends a few and cuts the connection. */
const broken: Reply = (response) => {
  response.writeHead(200, { 'content-type': 'application/json', 'content-length': '500' });
  response.write('{"candidates":[{"con');
  setTimeout(() => response.destroy(), 20);
};
const cut: Reply = (response) => void response.destroy();
const silent: Reply = () => {};
/** Starts to answer and never finishes. */
const stuck: Reply = (response) => {
  response.writeHead(200, { 'content-type': 'application/json' });
  response.write('{');
};

beforeAll(async () => {
  server = createServer((request, response) => {
    let text = '';
    request.on('data', (chunk) => (text += chunk)).on('end', () => {
      received.push({ url: request.url!, headers: request.headers, body: text && JSON.parse(text) });
      replies.shift()!(response);
    });
  });
  await new Promise<void>((done) => void server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  replies = [];
  received = [];
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

const providers = {
  gemini: {
    label: 'Gemini (test-model)',
    env: { GEMINI_API_KEY: KEY, GEMINI_MODEL: 'test-model' },
    ok: json(200, {
      candidates: [{ content: { role: 'model', parts: [{ text: 'thinking', thought: true }, { text: 'hel' }, { text: 'lo' }] } }],
      usageMetadata: { promptTokenCount: 11, candidatesTokenCount: 22, totalTokenCount: 33 },
    }),
    empty: json(200, { candidates: [{ finishReason: 'SAFETY' }] }),
    refused: json(400, { error: { code: 400, message: `API key not valid: ${KEY}`, status: 'INVALID_ARGUMENT' } }),
    refusal: '400 INVALID_ARGUMENT: API key not valid: ***',
    limited: json(429, { error: { code: 429, message: 'Quota exceeded', status: 'RESOURCE_EXHAUSTED' } }),
  },
  openai: {
    label: 'OpenAI (test-model)',
    env: { OPENAI_API_KEY: KEY, OPENAI_MODEL: 'test-model' },
    ok: json(200, {
      choices: [{ message: { role: 'assistant', content: 'hello' } }],
      usage: { prompt_tokens: 11, completion_tokens: 22, total_tokens: 33 },
    }),
    empty: json(200, { choices: [{ message: { role: 'assistant', content: null } }] }),
    refused: json(401, { error: { message: `Incorrect API key provided: ${KEY}`, code: 'invalid_api_key' } }),
    refusal: '401 Incorrect API key provided: ***',
    limited: json(429, { error: { message: 'Rate limit reached', code: 'rate_limit_exceeded' } }),
  },
};

function ask(env: Record<string, string>, timeoutS = 120) {
  const waits: number[] = [];
  const deps: ModelDeps = {
    env,
    fetch: ((input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      return fetch(`${base}${url.pathname}`, init);
    }) as typeof fetch,
    now: () => new Date(),
    random: () => 0,
    sleep: async (ms) => waits.push(ms),
  };
  return generateTextDetailed(deps, PROMPT, { timeoutS }).then((result) => ({ ...result, waits }));
}

describe.each(Object.entries(providers))('%s', (name, { label, env, ok, empty, refused, refusal, limited }) => {
  it('answers, with token counts', async () => {
    replies = [ok];
    expect(await ask(env)).toMatchObject({
      text: 'hello', provider: name, model: 'test-model', attempts: 1, error: null, promptTokens: 11, outputTokens: 22, totalTokens: 33,
    });
  });

  it('rate limit: tries three times in all, never more', async () => {
    replies = [limited, limited, ok];
    expect(await ask(env)).toMatchObject({ text: 'hello', attempts: 3, waits: [500, 1000] });
    replies = [limited, limited, limited, ok];
    received = [];
    const failed = await ask(env);
    expect(failed).toMatchObject({ text: null, attempts: 3 });
    expect(failed.error).toMatch(/^\w+ \(test-model\) failed: 429 /);
    expect(received).toHaveLength(3);
  });

  it('refused key: no second try, and the key is hidden in the answer and in the log', async () => {
    replies = [refused, ok];
    expect(await ask(env)).toMatchObject({ text: null, attempts: 1, error: `${label} failed: ${refusal}`, waits: [] });
    expect(received).toHaveLength(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain(KEY);
  });

  it('empty answer: no text and no second try', async () => {
    replies = [empty, ok];
    expect(await ask(env)).toMatchObject({ text: '', attempts: 1, error: null });
    expect(received).toHaveLength(1);
  });

  it.each([['cut in the middle of the answer', broken], ['cut before the answer', cut]])('connection %s: tried again', async (_, reply) => {
    replies = [reply, ok];
    expect(await ask(env)).toMatchObject({ text: 'hello', attempts: 2 });
    replies = [reply, reply, reply, ok];
    const failed = await ask(env);
    expect(failed).toMatchObject({ text: null, attempts: 3 });
    expect(failed.error).toContain(`${label} failed: `);
  });

  it.each([['says nothing', silent], ['stops in the middle', stuck]])('timeout when the server %s', async (_, reply) => {
    replies = [reply, ok];
    const failed = await ask(env, 0.3);
    expect(failed).toMatchObject({ text: null, attempts: 1, error: `${label} failed: no answer within 0.3 seconds` });
    expect(failed.durationS).toBeLessThan(2);
  });

  it('an answer that is not JSON is a failure, not a crash', async () => {
    replies = [(response) => response.writeHead(200, { 'content-type': 'application/json' }).end('<html>'), ok];
    expect(await ask(env)).toMatchObject({ text: null, attempts: 1, error: expect.stringContaining(`${label} failed: `) });
  });
});

it('sends Gemini the system text, the question and no tools', async () => {
  replies = [providers.gemini.ok];
  await ask(providers.gemini.env);
  const [{ url, headers, body }] = received;
  expect(url).toBe('/v1/models/test-model:generateContent');
  expect(headers['x-goog-api-key']).toBe(KEY);
  expect(body.systemInstruction.parts).toEqual([{ text: PROMPT.system }]);
  expect(body.contents).toEqual([{ role: 'user', parts: [{ text: PROMPT.user }] }]);
  expect(body.tools).toBeUndefined();
});

it('sends OpenAI the same two texts, with the temperature of before', async () => {
  replies = [providers.openai.ok];
  await ask(providers.openai.env);
  expect(received[0].headers.authorization).toBe(`Bearer ${KEY}`);
  expect(received[0].body).toEqual({
    model: 'test-model',
    temperature: 0.2,
    messages: [{ role: 'system', content: PROMPT.system }, { role: 'user', content: PROMPT.user }],
  });
});

describe('ollama', () => {
  const env = { OLLAMA_BASE_URL: 'http://ollama.test/', OLLAMA_MODEL: 'local' };
  const up = json(200, { models: [] });

  it('sends the same options as before and trims the answer', async () => {
    replies = [up, json(200, { response: ' hello \n' })];
    expect(await ask(env)).toMatchObject({ text: 'hello', provider: 'ollama', attempts: 1 });
    expect(received[1]).toMatchObject({
      url: '/api/generate',
      body: { model: 'local', prompt: PROMPT.user, system: PROMPT.system, stream: false, options: { temperature: 0.2, num_predict: 1024 } },
    });
  });

  it.each([
    ['a server error', json(500, {})],
    ['an empty answer', json(200, { response: '' })],
    ['a broken answer', broken],
    ['a timeout', silent],
  ])('%s: OpenAI is asked next, at once', async (_, reply) => {
    replies = [up, reply, providers.openai.ok];
    expect(await ask({ ...env, ...providers.openai.env }, 0.5)).toMatchObject({ text: 'hello', provider: 'openai', attempts: 2, waits: [] });
  });
});

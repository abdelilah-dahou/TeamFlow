import { inspect } from 'node:util';
import { describeError } from '../model/errors.js';
import { errorText, logError } from './log-error.js';

// Built from parts, so secret scanners do not flag this file.
const PASSWORD = 'p@ss' + ' word/1';
const OLLAMA = `http://someone:${encodeURIComponent(PASSWORD)}@ollama.test`;

it.each([
  ['the address of Ollama', { OLLAMA_BASE_URL: OLLAMA }, `Request cannot be constructed from ${OLLAMA}/api/generate`],
  ['its password as it is', { OLLAMA_BASE_URL: OLLAMA }, `refused ${PASSWORD}`],
  ['its login in a header', { OLLAMA_BASE_URL: OLLAMA }, `Basic ${Buffer.from(`someone:${PASSWORD}`).toString('base64')}`],
  ['a key as it is', { GEMINI_API_KEY: PASSWORD }, `refused ${PASSWORD}`],
  ['a key inside an address', { OPENAI_API_KEY: PASSWORD }, `/v1?key=${encodeURIComponent(PASSWORD)}`],
  ['a key inside a form', { OPENAI_API_KEY: PASSWORD }, `${new URLSearchParams({ key: PASSWORD })}`],
])('hides %s', (_name, env, message) => {
  const text = describeError(new Error(message), env);
  for (const form of [PASSWORD, encodeURIComponent(PASSWORD), 'p%40ss', Buffer.from(`someone:${PASSWORD}`).toString('base64')]) {
    expect(text).not.toContain(form);
  }
});

it('describes an error when the address of Ollama is not one', () => {
  expect(describeError(new Error('fetch failed'), { OLLAMA_BASE_URL: 'not an address' })).toBe('fetch failed');
});

describe('an unexpected error in the log', () => {
  const logged = (error: unknown, env = {}) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    logError('Run 7 stopped:', error, env);
    return log.mock.calls.at(-1)!.map((part) => (typeof part === 'string' ? part : inspect(part, { depth: 9 }))).join(' ');
  };

  it('says what failed and where, without the request or the cause', () => {
    const request = { headers: { authorization: 'token odd-value' } };
    const text = logged(Object.assign(new TypeError('It broke', { cause: new Error('odd-value') }), { request }));
    expect(text).toContain('Run 7 stopped: TypeError: It broke');
    expect(text).toContain('log-error.spec.ts');
    expect(text).not.toContain('odd-value');
  });

  it('hides tokens in the message', () => {
    const address = 'postgres://' + 'app:hunter2@db/prod';
    const text = logged(new Error(`odd value at ${address}`), { GH_TOKEN: 'odd value' });
    expect(text).not.toMatch(/odd value|hunter2/);
  });

  it('keeps only the reason of a database error, not the data of the query', () => {
    const error = Object.assign(new Error('\nInvalid `create()` invocation:\n{ data: { githubToken: "odd-value" } }\n\nUnique constraint failed'), {
      name: 'PrismaClientKnownRequestError', code: 'P2002',
    });
    const text = logged(error);
    expect(text).toContain('PrismaClientKnownRequestError: Unique constraint failed (P2002)');
    expect(text).not.toContain('odd-value');
  });

  it('gives one clean line for a log line of your own', () => {
    const request = { headers: { authorization: 'token odd-value' } };
    const error = Object.assign(new Error('refused odd-key'), { request });
    expect(errorText(error, { GEMINI_API_KEY: 'odd-key' })).toBe('refused ***');
  });

  it('accepts anything that is thrown', () => {
    expect(logged(null)).toBe('Run 7 stopped: null');
    expect(logged('odd')).toBe('Run 7 stopped: odd');
  });
});

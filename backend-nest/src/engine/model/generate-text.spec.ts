import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkFunctionData } from '../../../test/function-data.js';
import { isTransientError, ModelCallFailedError, ModelResponseInvalidError, ModelUnavailableError } from './errors.js';
import { attemptModel, firstAttempt, generateTextDetailed, requireText, textOrError } from './generate-text.js';
import { configuredProviders } from './providers.js';
import { savedAnswerDigest } from './saved-answers.js';
import type { ModelDeps, ModelProvider } from './types.js';

const PROMPT = { system: 'system', user: 'user' };
const timeout = (message: string) => Object.assign(new Error(message), { name: 'TimeoutError' });

/** Every provider follows a script, as in parity/functions/python/model.py. Ollama is the real one with a fake fetch. */
function scripted(input: any) {
  const script = structuredClone(input);
  const calls: string[] = [];
  const waits: number[] = [];
  const next = (name: string) => {
    calls.push(name);
    const step = script[name].shift();
    if ('timeout' in step) throw timeout(step.timeout);
    if ('error' in step) throw new Error(step.error);
    return step;
  };
  const deps: ModelDeps = {
    env: {
      GEMINI_API_KEY: script.gemini && 'gemini-key-for-parity',
      GEMINI_MODEL: 'gemini-test',
      OPENAI_API_KEY: script.openai && 'openai-key-for-parity',
      OPENAI_MODEL: 'openai-test',
      OLLAMA_BASE_URL: script.ollama && 'http://ollama.test',
      OLLAMA_MODEL: 'ollama-test',
    },
    fetch: (async (url: string) => {
      if (url.endsWith('/api/tags')) {
        if (script.ollama_up === false) throw new TypeError('fetch failed');
        return { status: 200 };
      }
      const step = next('ollama');
      return { status: step.status ?? 200, json: async () => ({ response: step.text ?? '' }) };
    }) as any,
    now: () => new Date(0),
    random: () => 0,
    sleep: async (ms) => waits.push(ms / 1000),
  };
  const providers = configuredProviders(deps).map((provider): ModelProvider => {
    if (provider.name === 'ollama') return provider;
    return {
      ...provider,
      ask: async () => {
        const { text, usage = [] } = next(provider.name);
        return { text, promptTokens: usage[0], outputTokens: usage[1], totalTokens: usage[2] };
      },
    };
  });
  return { deps, calls, waits, options: { providers, timeoutS: script.timeout_s } };
}

beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
afterEach(() => vi.restoreAllMocks());

describe('the same answers as Python', () => {
  checkFunctionData('model', {
    generate_text: async (script) => {
      const { deps, calls, waits, options } = scripted(script);
      const result = await generateTextDetailed(deps, PROMPT, options);
      let httpError = null;
      let text = null;
      try {
        text = textOrError(result);
      } catch (error) {
        const { status, message } = error as ModelCallFailedError;
        httpError = { status, detail: message };
      }
      return {
        text,
        provider: result.provider,
        model: result.model,
        attempts: result.attempts,
        error: result.error,
        tokens: [result.promptTokens, result.outputTokens, result.totalTokens],
        calls,
        waits,
        http_error: httpError,
      };
    },
    is_transient_error: (text: string, kind: string) => isTransientError(text, kind === 'error' ? new Error(text) : timeout(text)),
    saved_answer_digest: (system: string, user: string) => savedAnswerDigest({ system, user }),
  });
});

describe('attempts as separate workflow steps', () => {
  it('makes one request per step and keeps nothing secret between them', async () => {
    const { deps, calls, options } = scripted({
      gemini: [{ error: '503 gemini-key-for-parity' }, { error: 'refused' }],
      openai: [{ text: 'hello' }],
    });
    let progress = firstAttempt(deps);
    const seen: number[] = [];
    for (;;) {
      const step = await attemptModel(deps, PROMPT, progress, options);
      seen.push(calls.length);
      if ('result' in step) {
        expect(step.result).toMatchObject({ text: 'hello', provider: 'openai', attempts: 3 });
        break;
      }
      // What a workflow does: store it, and read it back in another process.
      const stored = JSON.stringify(step.next);
      expect(stored).not.toContain('key-for-parity');
      expect(stored).not.toContain(PROMPT.user);
      progress = JSON.parse(stored);
    }
    expect(seen).toEqual([1, 2, 3]);
  });

  it('counts the time already spent, also with earlier providers', async () => {
    const { deps, options } = scripted({ gemini: [{ error: '503' }] });
    const progress = { ...firstAttempt(deps), startedAt: -119_600 };
    expect(await attemptModel(deps, PROMPT, progress, options)).toMatchObject({ waitMs: 0, next: { provider: 1 } });
    expect(await attemptModel(scripted({ gemini: [{ error: '503' }] }).deps, PROMPT, { ...progress, startedAt: 0 }, {
      ...scripted({ gemini: [{ error: '503' }] }).options,
    })).toMatchObject({ waitMs: 500, next: { provider: 0, tries: 1 } });
  });
});

describe('errors for routes', () => {
  it('503 without a provider, 502 when one failed', async () => {
    await expect(requireText(scripted({}).deps, PROMPT)).rejects.toBeInstanceOf(ModelUnavailableError);
    const { deps, options } = scripted({ gemini: [{ error: 'A Gemini API key is required.' }] });
    const failure = requireText(deps, PROMPT, options);
    await expect(failure).rejects.toBeInstanceOf(ModelCallFailedError);
    await expect(failure).rejects.toMatchObject({ status: 502, message: 'Gemini (gemini-test) failed: A Gemini API key is required.' });
    expect(new ModelResponseInvalidError()).toMatchObject({ status: 502, message: 'The language model returned an unusable plan.' });
  });

  it('does not take a number inside another number for a status', () => {
    expect(isTransientError('context length 8502 exceeded')).toBe(false);
  });
});

describe('saved answers', () => {
  let folder: string;
  beforeEach(async () => void (folder = await mkdtemp(join(tmpdir(), 'teamflow-model-'))));
  afterEach(() => rm(folder, { recursive: true, force: true }));

  it('answers from the folder and never asks a provider', async () => {
    const { deps, calls, options } = scripted({ gemini: [{ text: 'live' }], ollama: [], openai: [] });
    deps.env.LLM_FIXTURE_DIR = folder;
    const missing = await generateTextDetailed(deps, PROMPT, options);
    expect(missing).toMatchObject({ text: null, attempts: 1, error: `Fixture digest ${savedAnswerDigest(PROMPT)} not found in ${folder}` });
    expect(() => textOrError(missing)).toThrow(ModelCallFailedError);

    await writeFile(join(folder, `${savedAnswerDigest(PROMPT)}.txt`), 'Réponse\r\n🚀\n');
    expect(await generateTextDetailed(deps, PROMPT, options)).toMatchObject({
      text: 'Réponse\n🚀\n', provider: 'fixture', model: 'fixture', attempts: 1,
    });
    expect(calls).toEqual([]);
  });

  it('records a live answer, which can then be replayed', async () => {
    const live = scripted({ gemini: [{ text: 'Réponse 🚀' }] });
    live.deps.env.LLM_RECORD_DIR = join(folder, 'new');
    await generateTextDetailed(live.deps, PROMPT, live.options);
    expect(await readFile(join(folder, 'new', `${savedAnswerDigest(PROMPT)}.txt`), 'utf8')).toBe('Réponse 🚀');
    const replay = scripted({});
    replay.deps.env.LLM_FIXTURE_DIR = join(folder, 'new');
    expect((await generateTextDetailed(replay.deps, PROMPT)).text).toBe('Réponse 🚀');
  });

  it('keeps the answer, and does not pay for another, when it cannot be recorded', async () => {
    await writeFile(join(folder, 'file'), '');
    const live = scripted({ gemini: [{ text: 'hello' }] });
    live.deps.env.LLM_RECORD_DIR = join(folder, 'file');
    expect(await generateTextDetailed(live.deps, PROMPT, live.options)).toMatchObject({ text: 'hello', attempts: 1 });
    expect(live.calls).toEqual(['gemini']);
  });
});

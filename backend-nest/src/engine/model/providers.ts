import { GoogleGenAI } from '@google/genai';
import OpenAI from 'openai';
import { describeError } from './errors.js';
import { inTime } from './in-time.js';
import { modelSettings } from './settings.js';
import type { ModelDeps, ModelProvider } from './types.js';

/** Text only: the model never gets tools or files. One request per call; retries are ours alone. */
function gemini(deps: ModelDeps, apiKey: string, model: string): ModelProvider {
  return {
    name: 'gemini',
    label: 'Gemini',
    model,
    ask: ({ system, user }, timeoutMs) =>
      inTime(timeoutMs, async (abortSignal) => {
        const client = new GoogleGenAI({ apiKey, vertexai: false, httpOptions: { fetch: deps.fetch } });
        const config = { abortSignal, ...(system && { systemInstruction: system }) };
        const answer = await client.models.generateContent({ model, contents: user, config });
        const usage = answer.usageMetadata;
        return {
          text: answer.text ?? '',
          promptTokens: usage?.promptTokenCount,
          outputTokens: usage?.candidatesTokenCount,
          totalTokens: usage?.totalTokenCount,
        };
      }),
  };
}

function openai(deps: ModelDeps, apiKey: string, model: string): ModelProvider {
  return {
    name: 'openai',
    label: 'OpenAI',
    model,
    ask: ({ system, user }, timeoutMs) =>
      inTime(timeoutMs, async (signal) => {
        const client = new OpenAI({ apiKey, fetch: deps.fetch, maxRetries: 0, timeout: timeoutMs });
        const answer = await client.chat.completions.create(
          {
            model,
            temperature: 0.2,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
          },
          { signal },
        );
        return {
          text: answer.choices?.[0]?.message?.content ?? '',
          promptTokens: answer.usage?.prompt_tokens,
          outputTokens: answer.usage?.completion_tokens,
          totalTokens: answer.usage?.total_tokens,
        };
      }),
  };
}

/** A model on the same computer. When it fails, the next provider is asked at once. */
function ollama(deps: ModelDeps, url: string, model: string): ModelProvider {
  const warn = (reason: string) => console.warn(`Ollama (${model}) gave no answer: ${reason}`);
  return {
    name: 'ollama',
    label: 'Ollama',
    model,
    async isUp() {
      try {
        return (await inTime(2000, (signal) => deps.fetch(`${url}/api/tags`, { signal }))).status === 200;
      } catch {
        return false;
      }
    },
    async ask({ system, user }, timeoutMs) {
      const options = { temperature: 0.2, num_predict: 1024 };
      const body = JSON.stringify({ model, prompt: user, system, stream: false, options });
      try {
        return await inTime(timeoutMs, async (signal) => {
          const headers = { 'content-type': 'application/json' };
          const response = await deps.fetch(`${url}/api/generate`, { method: 'POST', headers, body, signal });
          if (response.status !== 200) {
            warn(`HTTP ${response.status}`);
            return null;
          }
          const text = ((await response.json()) as { response?: string }).response?.trim();
          return text ? { text } : null;
        });
      } catch (error) {
        warn(describeError(error, deps.env));
        return null;
      }
    },
  };
}

/** In the order they are asked. */
export function configuredProviders(deps: ModelDeps): ModelProvider[] {
  const settings = modelSettings(deps.env);
  return [
    settings.geminiKey ? gemini(deps, settings.geminiKey, settings.geminiModel) : null,
    settings.ollamaUrl ? ollama(deps, settings.ollamaUrl, settings.ollamaModel) : null,
    settings.openaiKey ? openai(deps, settings.openaiKey, settings.openaiModel) : null,
  ].filter((provider) => provider !== null);
}

/** Which model answers next, in words for the status page; null when none can. */
export async function activeModel(deps: ModelDeps): Promise<string | null> {
  if (modelSettings(deps.env).savedAnswersDir) return 'Saved answers';
  for (const { label, model, isUp } of configuredProviders(deps)) {
    if (!isUp || (await isUp())) return `${label} (${model})`;
  }
  return null;
}

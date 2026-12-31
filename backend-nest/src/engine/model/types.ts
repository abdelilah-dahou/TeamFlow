import type { EngineDeps } from '../deps.js';

/** The parts of the engine's tools a model call needs. Tests replace the pause and the random part. */
export type ModelDeps = Pick<EngineDeps, 'env' | 'fetch' | 'now'> & {
  sleep?(ms: number): Promise<unknown>;
  random?(): number;
};

export interface ModelPrompt {
  system: string;
  user: string;
}

export interface ModelAnswer {
  text: string;
  promptTokens?: number | null;
  outputTokens?: number | null;
  totalTokens?: number | null;
}

export interface ModelProvider {
  name: 'gemini' | 'ollama' | 'openai';
  label: string;
  model: string;
  /** Only for a server that can be switched off. */
  isUp?(): Promise<boolean>;
  /** One request, never repeated here. Null means "no answer, ask the next provider". */
  ask(prompt: ModelPrompt, timeoutMs: number): Promise<ModelAnswer | null>;
}

export interface ModelResult {
  text: string | null;
  provider: ModelProvider['name'] | 'fixture' | null;
  model: string | null;
  durationS: number;
  attempts: number;
  /** The last provider's reason, without keys. */
  error: string | null;
  promptTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
}

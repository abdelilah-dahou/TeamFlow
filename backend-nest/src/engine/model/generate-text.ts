import { setTimeout as pause } from 'node:timers/promises';
import { describeError, isTransientError, ModelCallFailedError, ModelUnavailableError } from './errors.js';
import { configuredProviders } from './providers.js';
import { readSavedAnswer, recordAnswer, savedAnswerDigest } from './saved-answers.js';
import { modelSettings } from './settings.js';
import type { ModelAnswer, ModelDeps, ModelPrompt, ModelProvider, ModelResult } from './types.js';

const MAX_TRIES = 3;

export interface ModelOptions {
  /** Limit of one request, and the time after which nothing is tried a second time. */
  timeoutS?: number;
  providers?: ModelProvider[];
}

/** Where a question stands between two attempts. Plain data without prompts or keys, so a workflow may store it. */
export interface ModelProgress {
  startedAt: number;
  provider: number;
  /** Requests to the present provider. */
  tries: number;
  /** Requests to all providers. */
  attempts: number;
  failure: ModelResult | null;
}

export type ModelStep = { result: ModelResult } | { next: ModelProgress; waitMs: number };

export function firstAttempt(deps: ModelDeps): ModelProgress {
  return { startedAt: deps.now().getTime(), provider: 0, tries: 0, attempts: 0, failure: null };
}

function result(deps: ModelDeps, progress: ModelProgress, values: Partial<ModelResult>): ModelResult {
  return {
    text: null,
    provider: null,
    model: null,
    error: null,
    promptTokens: null,
    outputTokens: null,
    totalTokens: null,
    attempts: progress.attempts,
    durationS: (deps.now().getTime() - progress.startedAt) / 1000,
    ...values,
  };
}

async function savedAnswer(deps: ModelDeps, prompt: ModelPrompt, progress: ModelProgress, folder: string) {
  const digest = savedAnswerDigest(prompt);
  const text = await readSavedAnswer(folder, digest);
  const outcome =
    text === null
      ? { error: `Fixture digest ${digest} not found in ${folder}` }
      : { text, provider: 'fixture' as const, model: 'fixture' };
  return result(deps, progress, { ...outcome, attempts: 1 });
}

const nextProvider = (progress: ModelProgress): ModelStep => ({
  next: { ...progress, provider: progress.provider + 1, tries: 0 },
  waitMs: 0,
});

function afterFailure(
  deps: ModelDeps,
  { name, label, model }: ModelProvider,
  progress: ModelProgress,
  error: unknown,
  timeoutMs: number,
): ModelStep {
  const reason = describeError(error, deps.env);
  if (progress.tries < MAX_TRIES && isTransientError(reason, error)) {
    const waitMs = 500 * 2 ** (progress.tries - 1) + (deps.random ?? Math.random)() * 300;
    const elapsed = deps.now().getTime() - progress.startedAt;
    if (elapsed + waitMs < timeoutMs) return { next: progress, waitMs };
  }
  const message = `${label} (${model}) failed: ${reason}`;
  console.warn(message);
  return nextProvider({ ...progress, failure: result(deps, progress, { error: message, provider: name, model }) });
}

/**
 * Makes at most one request, so a workflow can run each attempt as its own step and sleep in
 * between: three attempts of two minutes would not fit in one function call.
 */
export async function attemptModel(
  deps: ModelDeps,
  prompt: ModelPrompt,
  progress: ModelProgress,
  { timeoutS = 120, providers = configuredProviders(deps) }: ModelOptions = {},
): Promise<ModelStep> {
  const { savedAnswersDir, recordDir } = modelSettings(deps.env);
  // Never contacts a provider, whatever else is configured.
  if (savedAnswersDir) return { result: await savedAnswer(deps, prompt, progress, savedAnswersDir) };

  const provider = providers[progress.provider];
  if (!provider) {
    const nothing = result(deps, progress, { error: 'No model provider configured or available.', attempts: 0 });
    return { result: progress.failure ?? nothing };
  }
  if (progress.tries === 0 && provider.isUp && !(await provider.isUp())) return nextProvider(progress);

  const asked = { ...progress, tries: progress.tries + 1, attempts: progress.attempts + 1 };
  let answer: ModelAnswer | null;
  try {
    answer = await provider.ask(prompt, timeoutS * 1000);
  } catch (error) {
    return afterFailure(deps, provider, asked, error, timeoutS * 1000);
  }
  if (!answer) return nextProvider(asked);
  if (recordDir) await recordAnswer(recordDir, prompt, answer.text);
  return { result: result(deps, asked, { ...answer, provider: provider.name, model: provider.model }) };
}

/** All attempts in one go, for a request that waits for the answer. Workflows use `attemptModel`. */
export async function generateTextDetailed(deps: ModelDeps, prompt: ModelPrompt, options: ModelOptions = {}): Promise<ModelResult> {
  const sleep = deps.sleep ?? ((ms: number) => pause(ms));
  let progress = firstAttempt(deps);
  for (;;) {
    const step = await attemptModel(deps, prompt, progress, options);
    if ('result' in step) return step.result;
    if (step.waitMs) await sleep(step.waitMs);
    progress = step.next;
  }
}

/** The text, or the error a route answers with. */
export function textOrError({ text, attempts, error }: ModelResult): string {
  if (text?.trim()) return text;
  if (attempts === 0) throw new ModelUnavailableError();
  throw new ModelCallFailedError(error);
}

export async function requireText(deps: ModelDeps, prompt: ModelPrompt, options?: ModelOptions): Promise<string> {
  return textOrError(await generateTextDetailed(deps, prompt, options));
}

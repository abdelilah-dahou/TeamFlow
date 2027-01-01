import type { EngineDeps } from '../deps.js';
import { ModelError } from '../model/errors.js';
import { attemptModel, firstAttempt, textOrError, type ModelProgress } from '../model/generate-text.js';
import type { ModelPrompt, ModelResult } from '../model/types.js';
import { newMarkers, type Markers } from '../safety/quote.js';
import { neutralizeUntrustedMarkdown } from '../safety/text-safety.js';
import { saveState, type GraphRun, type Turn } from './graph-state.js';
import { whyRejected } from './rejection.js';
import { loadTurn } from './turns.js';

/**
 * Makes at most one request to the model. Null when the answer is in the run's row; otherwise
 * when and with what to try again.
 */
export async function askForTurn(
  deps: EngineDeps,
  traceId: number,
  turn: Turn,
  progress: ModelProgress | null,
  promptFor: (run: GraphRun, rejection: string | null, markers: Markers) => ModelPrompt,
): Promise<{ next: ModelProgress; waitMs: number } | null> {
  const run = await loadTurn(deps, traceId, turn);
  if (!run || run.state.answer) return null;
  const prompt = promptFor(run, await whyRejected(deps, run), newMarkers());
  const step = await attemptModel(deps, prompt, progress ?? firstAttempt(deps));
  if ('next' in step) return step;
  const { text, error, attempts, totalTokens } = step.result;
  await saveState(deps, run, { answer: { text, error, attempts, tokens: totalTokens ?? 0 } });
  return null;
}

/** Null when there is an answer to work with. */
export function whyNoAnswer({ state }: GraphRun): string | null {
  try {
    textOrError({ text: null, attempts: 0, error: null, ...state.answer } as ModelResult);
    return null;
  } catch (error) {
    if (!(error instanceof ModelError)) throw error;
    if (!state.answer?.attempts) return 'No language model is configured, so no code was generated.';
    return `The language model gave no answer, so no code was generated: ${neutralizeUntrustedMarkdown(error.message)}`;
  }
}

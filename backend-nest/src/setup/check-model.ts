import type { ModelDeps } from '../engine/model/types.js';
import { generateTextDetailed } from '../engine/model/generate-text.js';
import { SetupError, type Terminal } from './terminal.js';

/** Asks the configured model one short question. With a paid provider this costs money, so nothing calls it by itself. */
export async function checkModel(deps: ModelDeps, { say }: Pick<Terminal, 'say'>): Promise<void> {
  say('Asking the model for one word. This is one real request to your provider.');
  const prompt = { system: 'You reply with exactly what is asked, nothing else.', user: 'Reply with the single word OK.' };
  const { text, error, provider, model, attempts, durationS, totalTokens } = await generateTextDetailed(deps, prompt, { timeoutS: 60 });
  say(`Provider: ${provider ?? 'none'}\nModel: ${model ?? 'none'}\nAttempts: ${attempts}\nSeconds: ${durationS.toFixed(1)}\nTokens: ${totalTokens ?? 'unknown'}`);
  if (text === null) throw new SetupError(`The model did not answer. ${error ?? ''}`.trim());
  say(`Answer: ${JSON.stringify(text.slice(0, 200))}`);
}

// Runs some of the scenarios on one stack. Started by run.mjs as its own process, because a stack whose
// fake servers have to wait for another stack's commands answers too late.
import { Client } from '../lib/client.mjs';
import { Fakes } from '../lib/fakes.mjs';
import { normalise } from '../lib/normalise.mjs';
import { newStack, referenceStack, withStack } from '../lib/stacks.mjs';
import { Kit, NotAvailable } from './kit.mjs';
import { SavedModel } from './model.mjs';
import { scenarios } from './scenarios.mjs';

async function runOne(scenario, { client, fakes, model }) {
  const kit = new Kit({ client, fakes });
  model.begin(scenario.name, scenario.write, () => fakes.aliases(kit.repo));
  fakes.takeReceived();
  try {
    await kit.connectGitHub();
    await scenario.act(kit);
    const result = await kit.result();
    return normalise({ ...result, model: model.asked }, fakes.aliases(kit.repo));
  } catch (error) {
    if (error instanceof NotAvailable) return { not_available: error.message };
    const state = await kit.result().catch(() => ({ tickets: [] }));
    const said = state.tickets.flatMap(({ comments }) => comments.map(({ body }) => body)).join('\n---\n');
    return { stopped: `${error.message}${error.cause ? ` (${error.cause.message})` : ''}\nComments so far:\n${said}` };
  }
}

async function collect(startStack, chosen, saved, more) {
  const model = new SavedModel(saved, more);
  const fakes = await new Fakes({ model: model.answer }).start();
  const results = {};
  const notes = {};
  const unused = {};
  try {
    await withStack(startStack, fakes, async (stack) => {
      const client = new Client(stack);
      await client.register('owner');
      for (const scenario of chosen) {
        const started = Date.now();
        results[scenario.name] = await runOne(scenario, { client, fakes, model });
        notes[scenario.name] = model.explain();
        unused[scenario.name] = model.notAsked();
        console.log(`  ${((Date.now() - started) / 1000).toFixed(0).padStart(3)} s  ${scenario.name}`);
        if (results[scenario.name].stopped) console.log(`${results[scenario.name].stopped}\nLast lines of the log:\n${stack.log().slice(-3000)}`);
      }
    });
  } finally {
    fakes.stop();
  }
  return { results, notes, unused, saved: model.saved, changed: model.changed };
}

process.once('message', async ({ names, python, saved, more }) => {
  const chosen = names.map((name) => scenarios.find((scenario) => scenario.name === name));
  try {
    const done = await collect(python ? referenceStack : newStack, chosen, saved, more);
    process.send(done, () => process.disconnect());
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
    process.disconnect();
  }
});

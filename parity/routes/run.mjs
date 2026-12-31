// Route comparison: the same requests to an empty TeamFlow, and whether the answers are the recorded ones.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Client, notAvailable } from '../lib/client.mjs';
import { judge, readJson } from '../lib/compare.mjs';
import { Fakes } from '../lib/fakes.mjs';
import { normalise } from '../lib/normalise.mjs';
import { finish, options } from '../lib/options.mjs';
import { newStack, referenceStack, withStack } from '../lib/stacks.mjs';
import { prepare, requests } from './requests.mjs';

const HELP = `node parity/routes/run.mjs                 the version in this folder against the recorded answers
  --only text   show only requests whose name contains this text (all of them still run)
  --reference   the Python version against the recorded answers
  --record      the Python version, and overwrite recorded.json
  --plant       change one thing in the database on purpose; must fail`;

const file = (name) => fileURLToPath(new URL(name, import.meta.url));

// Every new ticket silently gets another priority than was asked for.
const PLANT = `CREATE FUNCTION parity_plant() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  IF NEW.priority = 'low' THEN NEW.priority := 'high'; END IF; RETURN NEW; END $$;
  CREATE TRIGGER parity_plant BEFORE INSERT ON tasks_task FOR EACH ROW EXECUTE FUNCTION parity_plant();`;

/** Values saved from earlier answers. Asking for one that is not there skips the request. */
class Missing extends Error {}
const reader = (saved) => new Proxy(saved, {
  get(target, name) {
    if (!(name in target)) throw new Missing(String(name));
    return target[name];
  },
});

async function send(client, request, saved, stack) {
  const from = reader(saved);
  const resolve = (value) => (typeof value === 'function' ? value(from) : value);
  try {
    if (request.sql) {
      const output = stack.sql(resolve(request.sql));
      for (const name of Object.keys(request.save ?? {})) saved[name] = output;
      return { sql: 'done' };
    }
    const answer = await client.send({
      method: request.method, path: resolve(request.path), body: resolve(request.body), raw: resolve(request.raw),
      headers: resolve(request.headers), as: request.as, via: request.via,
    });
    if (request.session && answer.status < 300) client.remember(request.session, request.login, answer);
    for (const [name, pick] of Object.entries(request.save ?? {})) {
      const value = answer.status < 300 ? pick(answer.body) : undefined;
      if (value !== undefined) saved[name] = value;
    }
    return answer;
  } catch (error) {
    if (!(error instanceof Missing)) throw error;
    return { not_run: `needs "${error.message}", which an earlier request did not give` };
  }
}

async function collect(startStack, plant, expected) {
  const fakes = await new Fakes({ model: () => null }).start();
  try {
    return await withStack(startStack, fakes, async (stack) => {
      const client = new Client(stack);
      const saved = { fakes: stack.fakes, reference: stack.name === 'reference' };
      const answers = {};
      if (plant) stack.sql(PLANT);
      await prepare({ client, stack, fakes, saved });
      for (const request of requests) {
        if (request.name in answers) throw new Error(`Two requests are called "${request.name}".`);
        const answer = await send(client, request, saved, stack);
        const received = fakes.takeReceived();
        answers[request.name] = normalise({ ...answer, ...(received.length ? { received } : {}) }, fakes.aliases());
        if (answer.status === 500 && expected[request.name]?.status !== 500) console.log(`500 on "${request.name}". Last lines of the log:\n${stack.log().slice(-1500)}`);
      }
      return answers;
    });
  } finally {
    fakes.stop();
  }
}

const notPorted = (answer) => Boolean(answer.not_run) || notAvailable(answer);

const chosen = options({ only: 'text', reference: 'flag', record: 'flag', plant: 'flag', help: 'flag' }, HELP);
if (chosen.help) {
  console.log(HELP);
} else {
  const python = chosen.reference || chosen.record;
  const recorded = chosen.record ? {} : readJson(file('./recorded.json'));
  const actual = await collect(python ? referenceStack : newStack, chosen.plant, recorded);
  const count = Object.keys(actual).length;
  if (chosen.record) {
    writeFileSync(file('./recorded.json'), `${JSON.stringify(actual, null, 1)}\n`);
    console.log(`Recorded ${count} answers.`);
  } else {
    const pending = python ? {} : readJson(file('./pending.json'));
    const problems = judge({
      recorded, actual, pending, notPorted,
      approved: python ? [] : readJson(file('./approved.json')),
    });
    const shown = chosen.only ? problems.filter((text) => text.split(':\n')[0].includes(chosen.only)) : problems;
    const waiting = Object.values(pending).flat().length;
    if (chosen.only && shown.length < problems.length) console.log(`${problems.length - shown.length} other problem(s) not shown.`);
    finish(shown, `${count - waiting} requests answer as recorded or as approved, ${waiting} wait for a later step.`);
  }
}

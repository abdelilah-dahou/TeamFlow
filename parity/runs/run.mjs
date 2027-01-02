// Full runs: agents work on tickets with saved model answers and a fake GitHub, and what they leave behind is compared.
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { judge, readJson } from '../lib/compare.mjs';
import { finish, options } from '../lib/options.mjs';
import { prepareOnce } from '../lib/stacks.mjs';
import { scenarios } from './scenarios.mjs';

const HELP = `node parity/runs/run.mjs                 the version in this folder against the recorded runs
  --only text   run only the scenarios whose name contains this text
  --reference   the Python version against the recorded runs
  --record      the Python version, and overwrite recorded.json and saved-answers.json
  --record-prompts   this version, and write its changed prompts to changed-prompts.json; then give each a reason
  --plant       change one saved answer on purpose; must fail
  --stacks N    share the scenarios among N stacks at the same time (2; use 1 on a small computer)`;

const file = (name) => fileURLToPath(new URL(name, import.meta.url));
const save = (name, value) => writeFileSync(file(name), `${JSON.stringify(value, null, 1)}\n`);

/** The scenarios are independent, so they can be shared among stacks. Nothing depends on which one ran where. */
async function collectAll(python, list, { saved, more, count }) {
  const parts = Array.from({ length: Math.min(count, list.length) }, (_, i) => list.filter((_item, at) => at % count === i));
  prepareOnce(python);
  const done = await Promise.all(parts.map((part) => new Promise((resolve, reject) => {
    const child = fork(file('./collect.mjs'));
    let answer;
    child.on('message', (message) => { answer = message; });
    child.on('exit', () => (answer ? resolve(answer) : reject(new Error('A stack stopped before its scenarios were done.'))));
    child.send({ names: part.map(({ name }) => name), python, saved, more });
  })));
  const merged = (key) => Object.assign({}, ...done.map((part) => part[key]));
  const order = (values) => Object.fromEntries(list.filter(({ name }) => name in values).map(({ name }) => [name, values[name]]));
  return { results: order(merged('results')), notes: merged('notes'), unused: merged('unused'), saved: order(merged('saved')), changed: order(merged('changed')) };
}

/** One saved answer gets a wrong sum, as if an agent's text was changed on its way to the commit. */
function plant(saved) {
  const text = JSON.stringify(saved);
  const changed = text.replace('return sum(items)', 'return min(items)');
  if (changed === text) throw new Error('Nothing to plant in.');
  return JSON.parse(changed);
}

const only = (values, names) => Object.fromEntries(Object.entries(values).filter(([name]) => names.has(name)));

const chosen = options({ only: 'text', reference: 'flag', record: 'flag', 'record-prompts': 'flag', plant: 'flag', stacks: 'text', help: 'flag' }, HELP);
if (chosen.help) {
  console.log(HELP);
} else {
  const python = chosen.reference || chosen.record;
  const list = scenarios.filter(({ name }) => !chosen.only || name.includes(chosen.only));
  if (!list.length) throw new Error(`No scenario contains "${chosen.only}".`);
  const names = new Set(list.map(({ name }) => name));
  const kept = chosen.record ? null : readJson(file('./saved-answers.json'));
  const learn = Boolean(chosen['record-prompts']);
  const known = python ? {} : readJson(file('./changed-prompts.json'));
  const { results, notes, unused, saved, changed } = await collectAll(python, list, {
    saved: chosen.plant ? plant(only(kept, names)) : kept, more: { changed: known, learn }, count: Number(chosen.stacks ?? 2),
  });
  if (learn) save('./changed-prompts.json', { ...(chosen.only ? known : {}), ...changed });
  if (chosen.record) {
    const bad = Object.values(results).filter((result) => result.stopped || result.not_available).length;
    if (bad) throw new Error(`${bad} scenario(s) did not finish. Nothing was saved.`);
    const before = chosen.only ? { recorded: readJson(file('./recorded.json')), saved: readJson(file('./saved-answers.json')) } : {};
    save('./recorded.json', { ...before.recorded, ...results });
    save('./saved-answers.json', { ...before.saved, ...saved });
    console.log(`Recorded ${list.length} runs.`);
  } else {
    const pending = python ? {} : readJson(file('./pending.json'));
    const mine = Object.fromEntries(Object.entries(pending).map(([step, all]) => [step, all.filter((name) => !chosen.only || names.has(name))]));
    const problems = judge({
      recorded: only(readJson(file('./recorded.json')), names), actual: results, pending: mine,
      approved: python ? [] : readJson(file('./approved.json')).filter((entry) => !chosen.only || [...names].some((name) => name === entry.case)),
      notPorted: (result) => Boolean(result.not_available),
    }).map((problem) => [problem, ...(notes[problem.split(':\n')[0]] ?? [])].join('\n'));
    for (const [name, list] of Object.entries(only(learn ? changed : known, names))) {
      problems.push(...(unused[name] ?? []).map((text) => `${name}:\n${text}`));
      if (list.some(({ reason }) => !reason?.trim())) problems.push(`${name}: a changed prompt without a reason in changed-prompts.json.`);
    }
    const waiting = Object.values(mine).flat().length;
    finish(problems, `${list.length - waiting} runs end as recorded or as approved, ${waiting} wait for a later step.`);
  }
}

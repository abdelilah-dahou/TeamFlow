// Puts TeamFlow online, or brings a new version online, after the owner has approved.
//
//   node scripts/online/go-online.mjs --plan                       shows what would happen; changes nothing
//   node scripts/online/go-online.mjs --yes-go-online              does all parts, in order
//   node scripts/online/go-online.mjs --yes-go-online api web      does only these parts
//   node scripts/online/go-online.mjs --yes-go-online agents-on    lets agents work (costs money), or agents-off
//
// Two options may follow the first word, in any order:
//   --private-try-out   the two Supabase switches may still be open, and Clerk may run with development keys.
//                       Both must change before real users come. That no data can be read from outside is
//                       always checked.
//   --key-later         the Gemini key may still be missing. The owner adds it on vercel.com later, and
//                       agents-on refuses until then.
//
// Where things go is fixed in lib/target.mjs. docs/GOING_ONLINE.md says who does what.
import { readMade, saveMade, Stop } from './lib/files.mjs';
import { main } from './lib/main.mjs';
import { requireKeyForAgents } from './lib/key.mjs';
import { missingLimits, PARTS, requireCommitted, runPart } from './lib/parts.mjs';
import { plan } from './lib/plan.mjs';

const USE = `Use --plan or --yes-go-online first, then --private-try-out and --key-later if wanted, then parts if wanted: ${PARTS.map(({ name }) => name).join(', ')}, agents-on, agents-off. Nothing was done.`;
const AGENTS = { 'agents-on': true, 'agents-off': false };

function chosenParts(names) {
  const unknown = names.find((name) => !PARTS.some((part) => part.name === name));
  if (unknown) throw new Stop(USE);
  return names.length ? PARTS.filter(({ name }) => names.includes(name)) : PARTS;
}

async function goOnline(names, options) {
  const agents = names.length === 1 && Object.hasOwn(AGENTS, names[0]) ? AGENTS[names[0]] : undefined;
  const parts = chosenParts(agents === undefined ? names : []);
  requireCommitted();
  const willRun = agents ?? readMade().agentRuns;
  const missing = willRun ? missingLimits() : [];
  if (missing.length) throw new Stop(`Agents cannot be on with this version: it does not read ${missing.join(' and ')}, so strangers could spend the owner's money.`);
  if (willRun) await requireKeyForAgents();
  if (agents !== undefined) saveMade({ ...readMade(), agentRuns: agents });
  for (const part of parts) {
    console.log(`\n${part.name}: ${part.what}`);
    await runPart(part, { agentsChanged: agents !== undefined, ...options });
    console.log(`${part.name}: passed`);
  }
  const { web } = readMade().projects;
  console.log(`\nDone: ${parts.map(({ name }) => name).join(', ')}.${web?.address ? ` The web address is ${web.address}` : ''}`);
}

await main(async (args) => {
  const [first, ...rest] = args;
  const options = { tryOut: rest.includes('--private-try-out'), keyLater: rest.includes('--key-later') };
  const names = rest.slice(Number(options.tryOut) + Number(options.keyLater));
  if (names.some((name) => name.startsWith('--'))) throw new Stop(USE);
  if (first === '--plan' && !names.length) return plan(options);
  if (first !== '--yes-go-online') throw new Stop(USE);
  return goOnline(names, options);
});

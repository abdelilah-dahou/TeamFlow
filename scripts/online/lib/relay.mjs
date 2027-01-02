// Switches the bot relay on for the owner's own workspace, or off. Vercel gives a changed setting only to a new
// deployment, so the API of the same version is built again there. The web app, the tables and every other
// setting stay as they are.
import { randomUUID } from 'node:crypto';
import { readMade, readSettings, RELAY_SETTINGS, saveMade, saveRelaySettings, saveSettings, SETTINGS, Stop } from './files.mjs';
import { buildApi, commit, deploy, ourProjects, requireCommitted } from './parts.mjs';
import { ownerProgram } from './prompt.mjs';
import { run } from './run.mjs';
import { sendSettings } from './vercel.mjs';

const TRIES = 12;
const PAUSE_MS = 5000;

/** Only the version that is online already may be put online again, so that a switch never brings a new one along. */
function requireSameVersion(so = 'Nothing was changed.') {
  requireCommitted();
  const { passed } = readMade();
  if (passed.api !== commit() || passed.web !== commit()) throw new Stop(`This version is not the one online. Bring it online first, with all parts; then switch the relay. ${so}`);
}

/** The workspace the owner made, with seats for the bots. Asked from the database, never typed. */
async function botWorkspace() {
  const { command, options } = ownerProgram('bot-workspace');
  await buildApi();
  const { code, stdout, stderr } = await run(process.execPath, command, options);
  const [, number] = /^bot workspace: ([1-9]\d{0,8})$/m.exec(stdout) ?? [];
  if (code !== 0 || !number) throw new Stop(`${stderr.trim().split('\n').at(-1) || 'The workspace of the bots was not found.'} Nothing was changed.`);
  return Number(number);
}

/**
 * Whether the API takes the relay's secret: undefined when it gives no clear answer. It reports on a ticket that
 * does not exist, which changes nothing. Asking for a ticket instead would take one away from the real relay.
 */
async function secretAccepted(address, secret) {
  try {
    const response = await fetch(`${address}/api/agents/bot-relay/${randomUUID()}`, {
      method: 'POST',
      redirect: 'manual',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ relay_id: 'go-online', result: 'sent' }),
      signal: AbortSignal.timeout(20_000),
    });
    const { detail } = await response.json();
    if (response.status === 404 && detail === 'This relay has no such ticket.') return true;
    return response.status === 403 && typeof detail === 'string' ? false : undefined;
  } catch {
    return undefined;
  }
}

/** The new deployment can take a moment to answer at the public address. */
async function proveRelay(address, secret, on) {
  for (let attempt = 1; attempt <= TRIES; attempt += 1) {
    if ((await secretAccepted(address, secret)) === on) return;
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
  throw new Stop(on
    ? 'The API is online but does not take the secret of the relay. Run relay-on again, or relay-off.'
    : 'The API still takes the secret of the relay. Run relay-off again. Until then, stop the relay on this computer with Ctrl+C.');
}

async function switchRelay(workspace) {
  const on = workspace !== 0;
  const made = readMade();
  const { team, found } = await ourProjects(made);
  saveRelaySettings(made, { enabled: on });
  saveMade({ ...made, relayWorkspace: workspace });
  const { BOT_RELAY_SECRET: secret } = readSettings('relay.env');
  const known = { relay: { secret, workspace: String(workspace) } };
  const values = Object.fromEntries(RELAY_SETTINGS.map((name) => [name, SETTINGS.api[name].value(known)]));
  for (const { key, type } of await sendSettings(team, found.api, 'api', values)) console.log(`  ${key} set (${type === 'sensitive' ? 'secret' : 'not secret'}, Production only)`);
  saveSettings('api.env', { ...readSettings('api.env'), ...values });
  await deploy('api');
  await proveRelay(made.projects.api.address, secret, on);
}

export async function relayOn() {
  requireSameVersion();
  const workspace = await botWorkspace();
  console.log(`\nrelay: on, for workspace ${workspace}, the one the owner made`);
  await switchRelay(workspace);
  console.log('\nThe relay is open, and the API takes its secret. Start it on this computer, in a terminal inside Orca:\n  node scripts/online/bot-relay.mjs');
}

export async function relayOff() {
  const made = readMade();
  if (made.relayWorkspace === undefined) return console.log('The relay was never switched on. Nothing was changed.');
  // First of all on this computer, also when the rest has to wait: without a relay here no bot gets anything.
  saveRelaySettings(made, { enabled: false });
  console.log('On this computer the relay does not start any more. If it still runs, stop it with Ctrl+C.');
  requireSameVersion('The site still accepts tickets for the bots, but none can reach them.');
  console.log('\nrelay: off');
  await switchRelay(0);
  console.log('\nThe relay is closed: the API refuses its secret, and nobody can send a ticket to a bot. A relay that still runs stops by itself within a minute.\nA bot that has a ticket already goes on with it; stop that in Orca.');
}

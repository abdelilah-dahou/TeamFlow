// Opens the relay to the Orca bots in a new TeamFlow the way the owner does it online: an account of their own,
// then the setup command that makes the seats for the bots.
import { randomBytes, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { ROOT, run } from '../parity/lib/shell.mjs';

const SECRET = randomBytes(32).toString('hex');
/** The first workspace of an empty database. */
const WORKSPACE = '1';
export const RELAY_API = { AGENT_RUNS_ENABLED: 'false', AI_ACCESS_MODE: 'approved', BOT_RELAY_SECRET: SECRET, BOT_RELAY_WORKSPACE_ID: WORKSPACE };

export async function openRelay(stack) {
  const account = { email: `e2e-owner-${randomUUID().slice(0, 8)}@example.test`, password: `${randomUUID()}Aa1!`, name: 'E2E Owner', organization_name: 'E2E Bots' };
  const response = await fetch(`${stack.base}/api/auth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(account) });
  if (!response.ok) throw new Error(`The owner could not register: ${await response.text()}`);
  const id = stack.sql(`UPDATE accounts_user SET is_staff = true WHERE email = '${account.email}' RETURNING id`).split('\n')[0];
  const setup = (...args) => run(process.execPath, ['dist/setup/main.js', ...args], { cwd: join(ROOT, 'backend-nest'), env: { DIRECT_URL: stack.ownerDatabase, AGENT_EMAIL_DOMAIN: 'agents.example.test', PASSWORD_SIGN_IN: 'on' } }).stdout;
  setup('make-bots', '--plan', '--account', id);
  setup('make-bots', '--account', id);
  const found = setup('bot-workspace').trim();
  if (found !== `bot workspace: ${WORKSPACE}`) throw new Error(`Another workspace than expected: ${found}`);
  return { E2E_BOTS_EMAIL: account.email, E2E_BOTS_PASSWORD: account.password, E2E_BOTS_SECRET: SECRET, E2E_BOTS_API: stack.base };
}

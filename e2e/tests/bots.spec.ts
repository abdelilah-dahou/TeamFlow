import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, openNewTicket, signIn, test, type Account } from './fixtures';

const { E2E_BOTS_EMAIL = '', E2E_BOTS_PASSWORD = '', E2E_BOTS_SECRET = '', E2E_BOTS_API = '' } = process.env;
const owner: Account = { email: E2E_BOTS_EMAIL, password: E2E_BOTS_PASSWORD, name: 'E2E Owner', organization: 'E2E Bots' };
const ROOT = join(__dirname, '../..');
/** The relay asks every 15 seconds while there is work or trouble, and every minute otherwise. */
const ROUNDS = { timeout: 75_000 };

test.skip(!E2E_BOTS_EMAIL, 'needs the relay: node e2e/with-stand-ins.mjs --bots');
// One relay at a time, as on the owner's computer.
test.describe.configure({ mode: 'serial', timeout: 180_000 });

/** The line between the relay and TeamFlow, which a test can cut. */
class Line {
  private server?: Server;
  private sockets = new Set<Socket>();
  port = 0;

  async open(): Promise<void> {
    this.server = createServer((from) => {
      const to = connect(Number(new URL(E2E_BOTS_API).port), '127.0.0.1');
      for (const socket of [from, to]) {
        this.sockets.add(socket);
        socket.on('error', () => undefined).on('close', () => { from.destroy(); to.destroy(); });
      }
      from.pipe(to).pipe(from);
    });
    await new Promise<void>((done) => this.server!.listen(this.port, '127.0.0.1', done));
    this.port = (this.server.address() as { port: number }).port;
  }

  cut(): void {
    this.server?.close();
    for (const socket of this.sockets) socket.destroy();
    this.sockets.clear();
  }
}

/** The command the owner starts, in practice mode, with a home folder of its own. */
class Relay {
  private child?: ChildProcess;
  readonly home = mkdtempSync(join(tmpdir(), 'teamflow-e2e-relay-'));
  output = '';

  constructor(private line: Line) {}

  settings(secret: string, enabled = true): void {
    const folder = join(this.home, '.teamflow-online');
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'relay.env'), `BOT_RELAY_ENABLED=${enabled}\nTEAMFLOW_URL=http://127.0.0.1:${this.line.port}\nBOT_RELAY_SECRET=${secret}\n`);
  }

  /** Resolves with the exit code when it ends. */
  start(): Promise<number | null> {
    this.output = '';
    const env = { ...process.env, HOME: this.home, USERPROFILE: this.home, PYTHONUNBUFFERED: '1', E2E_BOTS_SECRET: '' };
    this.child = spawn(process.execPath, ['scripts/online/bot-relay.mjs', '--practice'], { cwd: ROOT, env, detached: process.platform !== 'win32' });
    for (const stream of [this.child.stdout!, this.child.stderr!]) stream.on('data', (data) => (this.output += data));
    return new Promise((done) => this.child!.on('close', done));
  }

  /** The whole program at once, as when the computer is switched off. */
  async stop(): Promise<void> {
    const { child } = this;
    this.child = undefined;
    if (!child?.pid || child.exitCode !== null) return;
    const gone = new Promise((done) => child.on('close', done));
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(child.pid), '/t', '/f']);
    else process.kill(-child.pid, 'SIGKILL');
    await gone;
  }

  says = (text: RegExp) => expect.poll(() => this.output, ROUNDS).toMatch(text);
}

const line = new Line();
const relay = new Relay(line);
test.beforeAll(() => line.open());
test.afterEach(() => relay.stop());
test.afterAll(() => {
  line.cut();
  rmSync(relay.home, { recursive: true, force: true });
});

/** Assigns the open ticket to Asta and sends it. */
async function sendToAsta(page: import('@playwright/test').Page): Promise<void> {
  await page.getByRole('button', { name: 'Assign to Asta' }).click();
  await page.getByRole('button', { name: 'Send to the bot' }).click();
  const dialog = page.getByRole('dialog', { name: 'Send this ticket to Asta?' });
  await expect(dialog.getByText('nothing enforces that')).toBeVisible();
  await dialog.getByRole('button', { name: 'Send to the bot' }).click();
  await expect(page.getByText('will get this ticket when the relay fetches it')).toBeVisible();
}

test('a ticket goes to a bot, and its answer comes back as a comment to review', async ({ page }) => {
  await signIn(page, owner);
  await openNewTicket(page);
  await sendToAsta(page);

  relay.settings(E2E_BOTS_SECRET);
  void relay.start();
  await expect(page.getByText('answered. The answer is in the comments.')).toBeVisible(ROUNDS);
  await page.reload();
  await page.getByText(/^E2E ticket/).first().click();
  await page.getByRole('button', { name: 'Comments (1)' }).click();
  await expect(page.getByText(/practice/i).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'In review', exact: true })).toHaveAttribute('aria-pressed', 'true');
  expect(relay.output).toMatch(/Running\. TeamFlow answers/);
  expect(relay.output).not.toContain(E2E_BOTS_SECRET);
});

test('a relay that is not set up, switched off or has a wrong secret stops and says why', async () => {
  rmSync(join(relay.home, '.teamflow-online'), { recursive: true, force: true });
  expect(await relay.start()).toBe(1);
  expect(relay.output).toContain('not set up yet');
  relay.settings(E2E_BOTS_SECRET, false);
  expect(await relay.start()).toBe(1);
  expect(relay.output).toContain('The relay is off');
  relay.settings('');
  expect(await relay.start()).toBe(1);
  expect(relay.output).toContain('must have at least 32 characters');
  relay.settings('a-wrong-secret-of-the-right-length-0123456789');
  expect(await relay.start()).toBe(1);
  expect(relay.output).toContain('TeamFlow refused this relay');
});

test('a ticket waits while the relay is closed or the computer is offline, and then arrives once', async ({ page }) => {
  relay.settings(E2E_BOTS_SECRET);
  void relay.start();
  await relay.says(/Running\. TeamFlow answers/);
  await relay.stop();

  await signIn(page, owner);
  await openNewTicket(page);
  await sendToAsta(page);
  line.cut();
  void relay.start();
  await relay.says(/TeamFlow cannot be reached.*Is this computer online\?/);
  await line.open();
  await relay.says(/It works again/);
  await expect(page.getByText('answered. The answer is in the comments.')).toBeVisible(ROUNDS);
  expect(relay.output.match(/was sent to Asta/g)).toHaveLength(1);
});

test('without the built-in agents no page offers them', async ({ page, account }) => {
  const gone = /swarm|autonom|prompt an agent|AI PM|RAG|DevOps agent|gemini/i;
  const shows = async (path: string, heading: string | RegExp) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
    expect(await page.locator('body').innerText(), path).not.toMatch(gone);
  };
  await shows('/', /from first ticket to done/);
  await signIn(page, account);
  await shows('/dashboard', /^Welcome/);
  await shows('/team', 'People & bots');
  await shows('/billing', /^Billing/);
  await shows('/settings?tab=integrations', 'GitHub');
  await openNewTicket(page);
  // A workspace without bots is not told about any.
  await expect(page.getByRole('region', { name: 'Bots' })).toHaveCount(0);
  for (const tab of ['Comments', 'Audit trail', 'Contrat']) {
    await page.getByRole('button', { name: new RegExp(`^${tab}`) }).click();
    expect(await page.locator('body').innerText(), tab).not.toMatch(gone);
  }
  await page.getByRole('button', { name: /^Comments/ }).click();
  await page.getByLabel('Comment', { exact: true }).fill('For people only');
  await page.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(page.getByText('For people only')).toBeVisible();
});

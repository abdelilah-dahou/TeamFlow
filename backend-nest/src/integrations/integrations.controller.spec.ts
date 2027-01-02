import { GitHubService } from './github.service.js';
import { IntegrationsController } from './integrations.controller.js';
import { sendSlackNotification } from './slack-notification.js';
import { SlackService } from './slack.service.js';

const lead = { id: 3, organizationId: 8, role: 'tech_lead', name: 'Ada', email: 'ada@example.test' };
// Invented, and built from parts so secret scanners do not flag this file.
const TOKEN = 'gho_' + 'inventedToken1234567890AAJE';
const HOOK = 'https://hooks.slack.com/' + 'services/T000/B000/invented';
const BOT = 'xoxb-' + 'invented-bot-token';

/** A table with one row per workspace, with the defaults of the schema. */
function table(defaults: object) {
  const rows: any[] = [];
  return {
    rows,
    createMany: vi.fn(async ({ data }: any) => {
      if (rows.some((row) => row.organizationId === data.organizationId)) return;
      rows.push({ id: rows.length + 1, ...defaults, createdAt: new Date(0), updatedAt: new Date(0), ...data });
    }),
    findUnique: async ({ where }: any) => rows.find((row) => row.organizationId === where.organizationId) ?? null,
    findUniqueOrThrow: async ({ where }: any) => rows.find((row) => row.organizationId === where.organizationId),
    update: vi.fn(async ({ where, data }: any) => {
      const set = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
      return Object.assign(rows.find((row) => row.id === where.id), set);
    }),
  };
}

function setup() {
  const db = {
    gitHubIntegration: table({
      githubToken: '', githubOrg: '', defaultVisibility: 'public', autoInit: true, includeCiWorkflow: true,
      isEnabled: true, accountLogin: '', accountName: '', accountAvatarUrl: '', accountType: 'User', publicReposCount: 0,
    }),
    slackIntegration: table({
      webhookUrl: '', botToken: '', defaultChannel: '#general', devopsChannel: '#devops', qaChannel: '#qa',
      seoChannel: '#seo', isEnabled: true, notifyOnTicketAssigned: true, notifyOnDeployment: true,
      notifyOnQaRejection: true, notifyOnSeoDrop: true, notifyOnAgentResponse: true,
    }),
  };
  return { db, controller: new IntegrationsController(new GitHubService(db as any), new SlackService(db as any)) };
}

const fetchMock = vi.fn();
const answer = (status: number, body: unknown) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const octocat = { login: 'octo', name: 'Octo Cat', avatar_url: 'https://img.test/1', type: 'User', public_repos: 10 };

beforeEach(() => {
  vi.stubEnv('INTEGRATION_ENCRYPTION_KEY', 'an invented key');
  vi.stubEnv('AGENT_ALLOW_PLATFORM_GITHUB_TOKEN', '');
  vi.stubEnv('GITHUB_API_URL', '');
  vi.stubEnv('GITHUB_WEB_URL', '');
  vi.stubEnv('CORS_ALLOWED_ORIGINS', 'https://app.example.test');
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset().mockImplementation(async () => answer(200, octocat));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** What the person gets: the answer, or the status and body of the refusal. */
const outcome = (call: Promise<any>) =>
  call.catch((error) => ({ status: error.getStatus(), body: error.getResponse() }));

it.each(['github', 'slack'])('lets only people who run a workspace manage %s', async (provider) => {
  const { controller, db } = setup();
  for (const user of [{ ...lead, role: 'member' }, { ...lead, organizationId: null }]) {
    await expect(controller.read(provider, user)).rejects.toMatchObject({ status: 403 });
    await expect(controller.connect(provider, {}, user)).rejects.toMatchObject({ status: 403 });
    await expect(controller.test(provider, {}, user)).rejects.toMatchObject({ status: 403 });
  }
  await expect(controller.read('../agents', lead)).rejects.toThrow('Unknown integration');
  expect(db.gitHubIntegration.rows).toEqual([]);
  expect(db.slackIntegration.rows).toEqual([]);
});

describe('GitHub', () => {
  it('saves a locked token, reads the account with it, and shows only its ends', async () => {
    const { controller, db } = setup();
    const saved: any = await controller.connect('github', { github_token: ` ${TOKEN} `, default_visibility: 'private' }, lead);
    expect(saved).toMatchObject({
      github_token_configured: true,
      github_token_preview: 'gho_...AAJE',
      github_org: 'octo',
      default_visibility: 'private',
      account_name: 'Octo Cat',
      public_repos_count: 10,
    });
    expect(saved).not.toHaveProperty('github_token');
    expect(db.gitHubIntegration.rows[0].githubToken).toMatch(/^enc:v1:/);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.github.com/user');
    expect(init.headers.Authorization).toBe(`token ${TOKEN}`);
    expect(await controller.read('github', { ...lead, organizationId: 9 })).toMatchObject({ github_token_configured: false });
  });

  it('keeps the token when other settings change, and removes it when it is emptied', async () => {
    const { controller } = setup();
    await controller.connect('github', { github_token: TOKEN, github_org: 'acme' }, lead);
    expect(await controller.connect('github', { auto_init: false }, lead)).toMatchObject({
      github_token_configured: true, auto_init: false, github_org: 'acme',
    });
    expect(await controller.connect('github', { github_token: '' }, lead)).toMatchObject({
      github_token_configured: false, github_token_preview: '',
    });
  });

  it('hides a short token completely', async () => {
    const { controller } = setup();
    expect(await controller.connect('github', { github_token: 'short-token' }, lead)).toMatchObject({
      github_token_preview: '****',
    });
  });

  it('tries a token without saving anything about it', async () => {
    const { controller, db } = setup();
    expect(await controller.test('github', { github_token: TOKEN }, lead)).toMatchObject({
      ok: true,
      account: { login: 'octo', public_repos: 10, html_url: 'https://github.com/octo' },
    });
    expect(db.gitHubIntegration.rows[0]).toMatchObject({ githubToken: '', accountLogin: '', githubOrg: '' });
  });

  it('says what is wrong with a token, but never as if the person had to sign in again', async () => {
    const { controller } = setup();
    const test = (body = {}) => outcome(controller.test('github', body, lead));
    expect(await test()).toMatchObject({ status: 400, body: { ok: false } });
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockImplementation(async () => answer(401, 'Bad credentials'));
    expect(await test({ github_token: TOKEN })).toMatchObject({ status: 400, body: { ok: false } });
    fetchMock.mockImplementation(async () => answer(500, 'internal text'));
    expect(await test({ github_token: TOKEN })).toEqual({
      status: 502, body: { ok: false, detail: 'GitHub answered with an error (500).' },
    });
    expect(await test({ github_token: 'two\nlines' })).toMatchObject({ status: 400, body: { github_token: expect.any(Array) } });
  });

  it("offers the operator's token only when that is allowed, and shows no part of it", async () => {
    vi.stubEnv('GITHUB_TOKEN', TOKEN);
    const { controller } = setup();
    expect(await controller.read('github', lead)).toMatchObject({ github_token_configured: false });
    vi.stubEnv('AGENT_ALLOW_PLATFORM_GITHUB_TOKEN', 'true');
    vi.stubEnv('GITHUB_ORG', 'operator');
    expect(await controller.read('github', lead)).toMatchObject({
      github_token_configured: true, github_token_preview: '', is_env_configured: true, github_org: 'operator',
    });
    expect(await controller.test('github', {}, lead)).toMatchObject({ ok: true });
  });
});

describe('Slack', () => {
  it('saves the address and the bot token locked, and tells only that they are there', async () => {
    const { controller, db } = setup();
    const saved = await controller.connect('slack', { webhook_url: HOOK, bot_token: BOT, default_channel: '#eng' }, lead);
    expect(saved).toMatchObject({ webhook_configured: true, bot_token_configured: true, default_channel: '#eng' });
    expect(saved).not.toHaveProperty('webhook_url');
    expect(saved).not.toHaveProperty('bot_token');
    const [row] = db.slackIntegration.rows;
    expect([row.webhookUrl, row.botToken]).toEqual([expect.stringMatching(/^enc:v1:/), expect.stringMatching(/^enc:v1:/)]);
  });

  it.each([
    'http://hooks.slack.com/x', 'https://evil.test/x', 'https://hooks.slack.com.evil.test/x',
    'https://hooks.slack.com@evil.test/x', 'https://hooks.slack.com:8080/x', 'https://hooks.slack.com/x y',
  ])('refuses an address outside Slack: %s', async (webhook_url) => {
    const { controller, db } = setup();
    expect(await outcome(controller.connect('slack', { webhook_url }, lead))).toEqual({
      status: 400, body: { webhook_url: ['Use a valid HTTPS Slack Incoming Webhook URL.'] },
    });
    expect(db.slackIntegration.rows).toEqual([]);
  });

  it('names every wrong field', async () => {
    const { controller } = setup();
    const body = { default_channel: '', qa_channel: 'x'.repeat(101), is_enabled: 'maybe' };
    expect(await outcome(controller.connect('slack', body, lead))).toEqual({
      status: 400,
      body: {
        default_channel: ['This field may not be blank.'],
        qa_channel: ['Ensure this field has no more than 100 characters.'],
        is_enabled: ['Must be a valid boolean.'],
      },
    });
  });

  it('sends a test message, also when ticket messages are switched off', async () => {
    const { controller } = setup();
    expect(await outcome(controller.test('slack', {}, lead))).toMatchObject({ status: 400 });
    await controller.connect('slack', { webhook_url: HOOK, notify_on_ticket_assigned: false }, lead);
    fetchMock.mockImplementation(async () => answer(200, 'ok'));
    expect(await controller.test('slack', {}, lead)).toEqual({ ok: true, message: 'Test notification delivered to Slack!' });
    expect(fetchMock.mock.calls[0][0]).toBe(HOOK);
  });

  it('sends each kind of message to its channel, unless it is switched off', async () => {
    const { controller, db } = setup();
    const send = (type: any, extra = {}) =>
      sendSlackNotification({ db: db as any, fetch: fetchMock, env: process.env }, 8, { type, title: 'T', message: 'm', ...extra });
    expect(await send('deployment')).toEqual({ ok: false, reason: 'No webhook configured' });
    await controller.connect('slack', { webhook_url: HOOK, notify_on_seo_drop: false }, lead);

    const text = '<!channel> a & b';
    expect(await send('deployment', { message: text, page: '/deployments' })).toEqual({ ok: true });
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent.channel).toBe('#devops');
    expect(sent.attachments[0].blocks[1].text.text).toBe('*T*\n&lt;!channel&gt; a &amp; b');
    expect(sent.attachments[0].blocks[2].elements[0].url).toBe('https://app.example.test/deployments');
    expect(await send('seo_drop')).toEqual({ ok: false, reason: 'Event type disabled' });
    await controller.connect('slack', { is_enabled: false }, lead);
    expect(await send('deployment')).toEqual({ ok: false, reason: 'No webhook configured' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('secrets', () => {
  it.each([['github', { github_token: TOKEN }], ['slack', { webhook_url: HOOK }], ['slack', { bot_token: BOT }]])(
    'stores nothing for %s without an encryption key',
    async (provider, body) => {
      vi.stubEnv('INTEGRATION_ENCRYPTION_KEY', '');
      const { controller, db } = setup();
      const refusal = await outcome(controller.connect(provider, { ...body, is_enabled: false }, lead));
      expect(refusal.status).toBe(503);
      expect(JSON.stringify(refusal)).toContain('INTEGRATION_ENCRYPTION_KEY');
      expect([...db.gitHubIntegration.rows, ...db.slackIntegration.rows]).toEqual([]);
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([['github', 'github_token'], ['slack', 'bot_token'], ['slack', 'webhook_url']])(
    'refuses for %s text that looks like a locked value: %s',
    async (provider, field) => {
      const { controller, db } = setup();
      for (const value of ['enc:v1:a.b.c', ' enc:v1:', 'ENC:v2:x']) {
        expect(await outcome(controller.connect(provider, { [field]: value }, lead))).toMatchObject({
          status: 400, body: { [field]: [expect.any(String)] },
        });
      }
      expect([...db.gitHubIntegration.rows, ...db.slackIntegration.rows]).toEqual([]);
    },
  );

  it('are of use only in their own workspace and field', async () => {
    const { controller, db } = setup();
    const other = { ...lead, organizationId: 9 };
    for (const user of [lead, other]) {
      await controller.connect('github', { github_token: TOKEN }, user);
      await controller.connect('slack', { webhook_url: HOOK, bot_token: BOT }, user);
    }
    const [[gitHub, otherGitHub], [slack, otherSlack]] = [db.gitHubIntegration.rows, db.slackIntegration.rows];
    otherGitHub.githubToken = gitHub.githubToken;
    otherSlack.webhookUrl = slack.webhookUrl;
    slack.botToken = slack.webhookUrl;
    expect(await controller.read('github', lead)).toMatchObject({ github_token_configured: true });
    expect(await controller.read('github', other)).toMatchObject({ github_token_configured: false });
    expect(await controller.read('slack', other)).toMatchObject({ webhook_configured: false, bot_token_configured: true });
    expect(await controller.read('slack', lead)).toMatchObject({ webhook_configured: true, bot_token_configured: false });
  });

  it('shows "not connected" after the key changed, so people can connect again', async () => {
    const { controller } = setup();
    await controller.connect('github', { github_token: TOKEN }, lead);
    await controller.connect('slack', { webhook_url: HOOK }, lead);
    vi.stubEnv('INTEGRATION_ENCRYPTION_KEY', 'another invented key');
    expect(await controller.read('github', lead)).toMatchObject({ github_token_configured: false });
    expect(await controller.read('slack', lead)).toMatchObject({ webhook_configured: false });
    expect(await controller.connect('github', { github_token: TOKEN }, lead)).toMatchObject({ github_token_configured: true });
  });

  it('never appear in an answer, an error or a log, whatever goes wrong', async () => {
    const written: unknown[] = [];
    for (const stream of [process.stdout, process.stderr]) {
      vi.spyOn(stream, 'write').mockImplementation((text) => Boolean(written.push(String(text))));
    }
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...args) => void written.push(...args.map(String)));
    }
    const { controller } = setup();
    const secrets = { github: { github_token: TOKEN }, slack: { webhook_url: HOOK, bot_token: BOT } };
    const failures = [
      async () => { throw new TypeError(`cannot call ${HOOK} with ${TOKEN} ${BOT}`); },
      async () => answer(500, `${HOOK} ${TOKEN} ${BOT}`),
      async () => answer(401, `${HOOK} ${TOKEN} ${BOT}`),
      async () => answer(200, `not JSON ${TOKEN}`),
      async () => answer(200, octocat),
    ];
    for (const failure of failures) {
      fetchMock.mockImplementation(failure);
      for (const [provider, body] of Object.entries(secrets)) {
        written.push(await outcome(controller.connect(provider, body, lead)));
        written.push(await outcome(controller.test(provider, {}, lead)));
        written.push(await outcome(controller.test(provider, body, lead)));
        written.push(await outcome(controller.read(provider, lead)));
      }
    }
    vi.restoreAllMocks();
    const everything = JSON.stringify(written);
    expect(written.length).toBeGreaterThanOrEqual(40);
    for (const secret of [TOKEN, HOOK, BOT, 'enc:v1:']) expect(everything).not.toContain(secret);
  });
});

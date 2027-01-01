import type { APIRequestContext, Browser, Page } from '@playwright/test';
import { expect, newAccount, openNewTicket, registerAccount, signIn, test, uniqueName, type Account } from './fixtures';

const { E2E_STAFF_EMAIL: email, E2E_STAFF_PASSWORD: password, E2E_EXPIRED_INVITATION: expired } = process.env;
const NOT_VALID = /^This invitation link is not valid/;

const staff = (): Account => {
  test.skip(!email || !password, 'Needs a platform staff account: set E2E_STAFF_EMAIL and E2E_STAFF_PASSWORD.');
  return { email: email!, password: password!, name: '', organization: '' };
};

async function isOpen(request: APIRequestContext): Promise<boolean> {
  const { registration } = await (await request.get('/api/auth/registration')).json();
  return registration === 'open';
}

/** Somebody else's browser, with its own address. */
async function visitor(browser: Browser): Promise<Page> {
  const byte = () => Math.floor(Math.random() * 254) + 1;
  return (await browser.newContext({ extraHTTPHeaders: { 'X-Forwarded-For': `198.18.${byte()}.${byte()}` } })).newPage();
}

/** The link the inviting person copies from the team page. */
async function invite(page: Page, address: string): Promise<string> {
  await page.goto('/team');
  await page.getByRole('button', { name: 'Invite a person' }).click();
  await page.getByPlaceholder('member@company.com').fill(address);
  await page.getByRole('button', { name: 'Create invitation' }).click();
  const link = await page.getByRole('textbox', { name: 'Invitation link' }).inputValue();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  return link;
}

async function join(page: Page, link: string, person: Account): Promise<void> {
  await page.goto(link);
  await expect(page.getByRole('heading', { name: /^Join / })).toBeVisible();
  await expect(page.getByPlaceholder('name@company.example')).toHaveValue(person.email);
  await expect(page.getByPlaceholder('name@company.example')).not.toBeEditable();
  await page.getByPlaceholder('Alex Morgan').fill(person.name);
  await page.locator('input[type="password"]').fill(person.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.describe('Registration', () => {
  test('without a link, the page explains how to get one and nobody gets an account', async ({ page, request }) => {
    test.skip(await isOpen(request), 'Registration is open here: REGISTRATION_MODE is "open".');
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign up', exact: true }).click();
    await expect(page.getByText('You need an invitation link to make an account.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create account' })).toHaveCount(0);

    const { email, password } = newAccount();
    const refused = await request.post('/api/auth/register', { data: { email, password } });
    expect(refused.status()).toBe(403);
    expect((await refused.json()).message).toMatch(/invitation link/);
  });

  test('an invitation link makes one account in the workspace, and works once @smoke', async ({ page, request, browser }) => {
    await signIn(page, (await isOpen(request)) ? await registerAccount(request) : staff());
    const person = newAccount();
    const link = await invite(page, person.email);
    // The code stays in the browser: the part behind "#" is never sent when the page opens.
    expect(new URL(link).pathname + new URL(link).search).toBe('/login');

    const invited = await visitor(browser);
    await join(invited, link, person);
    await page.reload();
    const card = page.locator('.rounded-card', { hasText: person.email });
    await expect(card).toContainText(person.name);
    await expect(card).not.toContainText('Invitation pending');

    const second = await visitor(browser);
    await second.goto(link);
    await expect(second.getByText(NOT_VALID)).toBeVisible();
    await expect(second.getByRole('heading', { name: /^Join / })).toHaveCount(0);
    await Promise.all([invited, second].map((one) => one.context().close()));
  });

  test('a link whose time is over does not work', async ({ page }) => {
    test.skip(!expired, 'Needs a link that has ended: set E2E_EXPIRED_INVITATION to its code.');
    await page.goto(`/login#invitation=${expired}`);
    await expect(page.getByText(NOT_VALID)).toBeVisible();
    await expect(page.getByRole('heading', { name: /^Join / })).toHaveCount(0);
  });
});

test.describe('AI access', () => {
  test('a stranger signs up and makes a ticket; agents start only after staff allow the workspace', async ({ page, request, browser }) => {
    test.skip(!(await isOpen(request)), 'Strangers cannot sign up here: REGISTRATION_MODE is not "open".');
    const operator = staff();
    const stranger = newAccount();
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign up', exact: true }).click();
    await page.getByPlaceholder('Alex Morgan').fill(stranger.name);
    await page.getByPlaceholder('Acme Corp').fill(stranger.organization);
    await page.getByPlaceholder('name@company.example').fill(stranger.email);
    await page.locator('input[type="password"]').fill(stranger.password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    const staffPage = await visitor(browser);
    await signIn(staffPage, operator);
    await staffPage.goto('/ai-access');
    await staffPage.getByLabel('Search workspaces').fill(stranger.email);
    const allow = staffPage.getByRole('button', { name: `Allow AI agents for ${stranger.organization}` });
    await expect(allow.or(staffPage.getByText(/^The setting AI_ACCESS_MODE/))).toBeVisible();
    test.skip(await staffPage.getByText(/^The setting AI_ACCESS_MODE/).isVisible(), 'Every workspace may use agents here: AI_ACCESS_MODE is "all".');

    // An agent of their own, whose work needs no repository.
    const agent = uniqueName('Notes');
    const headers = { Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem('teamflow_access'))}` };
    const made = await request.post('/api/agents/custom', { headers, data: { name: agent, title: 'Writes notes', instructions: 'Use three bullets.' } });
    expect(made.status(), await made.text()).toBe(201);
    await openNewTicket(page);
    const task = Number(new URL(page.url()).searchParams.get('task')) || (await (await request.get('/api/tasks', { headers })).json())[0].id;
    const people: { id: number; name: string }[] = await (await request.get('/api/users', { headers })).json();
    const assigned = await request.patch(`/api/tasks/${task}`, { headers, data: { assignee: people.find(({ name }) => name === agent)!.id } });
    expect(assigned.ok(), await assigned.text()).toBe(true);

    const openTicket = async () => {
      await page.goto(`${new URL(page.url()).pathname}?task=${task}`);
      return page.getByRole('button', { name: `Run ${agent}` }).first();
    };
    const off = /^AI agents are not switched on for this workspace/;
    let run = await openTicket();
    await expect(page.getByText(off).first()).toBeVisible();
    await run.click();
    await expect(page.locator('[data-sonner-toast]', { hasText: off })).toBeVisible();

    await allow.click();
    await expect(staffPage.getByText('AI on')).toBeVisible();
    await staffPage.context().close();

    run = await openTicket();
    await expect(page.getByText(off)).toHaveCount(0);
    await run.click();
    await expect(page.getByText(`${agent} queued.`, { exact: false })).toBeVisible();
  });

  test('a workspace owner cannot see or change who may use AI agents @smoke', async ({ page, request }) => {
    test.skip(!(await isOpen(request)), 'Needs a new workspace: REGISTRATION_MODE is not "open".');
    await signIn(page, await registerAccount(request));
    await expect(page.getByLabel('Primary navigation').getByRole('link', { name: 'AI access' })).toHaveCount(0);
    await page.goto('/ai-access');
    await expect(page.getByRole('heading', { name: "You don't have access to this page" })).toBeVisible();
    const headers = { Authorization: `Bearer ${await page.evaluate(() => localStorage.getItem('teamflow_access'))}` };
    expect((await request.patch('/api/platform/workspaces/1', { headers, data: { ai_allowed: true } })).status()).toBe(403);
  });
});

test('the web app does not pass on calls that only the API answers @smoke', async ({ request }) => {
  for (const path of ['/api/system/daily-cleanup', '/api/agents/bot-relay/claim', '/API/System/daily-cleanup/']) {
    expect((await request.get(path)).status(), path).toBe(403);
    expect((await request.post(path)).status(), path).toBe(403);
  }
});

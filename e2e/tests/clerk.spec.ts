import { randomUUID } from 'node:crypto';
import type { Browser, Page } from '@playwright/test';
import { expect, test as base } from './fixtures';

const clerk = process.env.E2E_CLERK;

/** Calls to the invented address of Clerk go to the stand-in on this computer; the page still sees that address. */
async function useStandIn(page: Page): Promise<void> {
  await page.context().route('https://clerk.example.test/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: clerk + pathname }) });
  });
}

const test = base.extend({
  page: async ({ page }, use) => {
    await useStandIn(page);
    await use(page);
  },
});

const newEmail = (kind = 'clerk') => `e2e-${kind}-${randomUUID().slice(0, 8)}@example.test`;
const dashboard = async (page: Page) => {
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByLabel('Primary navigation')).toBeVisible();
};
const noPasswords = (page: Page) => expect(page.locator('input[type="password"]')).toHaveCount(0);

async function fillClerk(page: Page, email: string): Promise<void> {
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
}
async function signUp(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await page.getByRole('link', { name: 'Sign up with Clerk' }).click();
  await fillClerk(page, email);
}
async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out of workspace' }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/\/login/);
}
/** As the page itself asks, with the session it has. */
const askAs = (page: Page, path: string, body?: object) =>
  page.evaluate(async ([to, data]) => {
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('teamflow_access')}` };
    return (await fetch(to, { method: data ? 'POST' : 'GET', headers, body: data })).json();
  }, [path, body && JSON.stringify(body)] as [string, string | undefined]);
const whoAmI = async (page: Page) => (await askAs(page, '/api/auth/me')).email;
const makeProject = (page: Page, name: string) => askAs(page, '/api/projects', { name, description: 'Invented' });
async function openProjects(page: Page): Promise<void> {
  await page.getByLabel('Primary navigation').getByRole('link', { name: 'Projects' }).click();
  await expect(page.getByRole('heading', { name: 'Projects portfolio' })).toBeVisible();
}
async function visitor(browser: Browser): Promise<Page> {
  const byte = () => Math.floor(Math.random() * 254) + 1;
  const page = await (await browser.newContext({ extraHTTPHeaders: { 'X-Forwarded-For': `198.19.${byte()}.${byte()}` } })).newPage();
  await useStandIn(page);
  return page;
}

test.describe('Clerk is the only way to sign in', () => {
  test.skip(!clerk, 'Needs the stand-in for Clerk: node e2e/with-stand-ins.mjs --clerk');

  test('a person signs up, signs out of both, stays out, and comes back', async ({ page }) => {
    const email = newEmail();
    await signUp(page, email);
    await dashboard(page);

    await signOut(page);
    await expect(page.getByRole('link', { name: 'Continue with Clerk' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('stand-in-clerk'))).toBeNull();
    // Without signing out of Clerk too, either of these would sign the person in again.
    await page.reload();
    await expect(page.getByRole('link', { name: 'Continue with Clerk' })).toBeVisible();
    await page.goto('/projects');
    await expect(page).toHaveURL(/\/login/);

    await page.getByRole('link', { name: 'Continue with Clerk' }).click();
    await fillClerk(page, email);
    await dashboard(page);
    await page.goto('/projects');
    await expect(page.getByRole('heading', { name: 'Projects portfolio' })).toBeVisible();
  });

  test('a TeamFlow session that ended is renewed from Clerk', async ({ page }) => {
    await signUp(page, newEmail());
    await dashboard(page);
    await page.evaluate(() => Object.keys(localStorage).filter((key) => key !== 'stand-in-clerk').forEach((key) => localStorage.removeItem(key)));
    await page.goto('/login');
    await dashboard(page);
  });

  test('no page asks for a password, and the API takes none', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Sign in', exact: true }).first()).toBeVisible();
    await expect(page.getByText('Clerk auth', { exact: true })).toHaveCount(0);
    await page.goto('/login');
    await expect(page.getByRole('link', { name: 'Continue with Clerk' })).toBeVisible();
    await expect(page.getByText('Or continue with email')).toHaveCount(0);
    await noPasswords(page);
    await page.getByRole('button', { name: 'Sign up', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Sign up with Clerk' })).toBeVisible();
    await noPasswords(page);

    const person = { email: newEmail(), password: `${randomUUID()}Aa1!` };
    for (const path of ['register', 'login', 'change-password']) {
      const answer = await page.request.post(`/api/auth/${path}`, { data: person });
      expect([path, answer.status()]).toEqual([path, 403]);
    }

    await signUp(page, newEmail());
    await dashboard(page);
    await page.goto('/settings?tab=security');
    await expect(page.getByText('You sign in with Clerk.')).toBeVisible();
    await noPasswords(page);
    await page.getByRole('button', { name: 'Manage sign-in' }).click();
    await expect(page.getByRole('dialog', { name: 'Stand-in: profile' })).toBeVisible();
  });

  test('somebody TeamFlow refuses reads why, and can choose another account', async ({ page }) => {
    await signUp(page, newEmail('blocked'));
    await expect(page.getByText(/This Clerk account is blocked|Clerk session email is not verified/)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    await expect.poll(() => page.evaluate(() => localStorage.getItem('stand-in-clerk'))).toBeNull();
    await signUp(page, newEmail());
    await dashboard(page);
  });

  test('an invitation link leads to Clerk with the address, and the person accepts in TeamFlow', async ({ page, browser }) => {
    await signUp(page, newEmail('owner'));
    await dashboard(page);
    const address = newEmail('invited');
    await page.goto('/team');
    await page.getByRole('button', { name: 'Invite a person' }).click();
    await page.getByPlaceholder('member@company.com').fill(address);
    await page.getByRole('button', { name: 'Create invitation' }).click();
    await expect(page.getByText(/sign up or sign in with Clerk, with this address/)).toBeVisible();
    const link = await page.getByRole('textbox', { name: 'Invitation link' }).inputValue();

    const invited = await visitor(browser);
    await invited.goto(link);
    await expect(invited.getByRole('heading', { name: /^Join / })).toBeVisible();
    await expect(invited.getByText(address)).toBeVisible();
    await noPasswords(invited);
    await invited.getByRole('link', { name: 'Sign up with Clerk' }).click();
    await expect(invited.getByLabel('Email address')).toHaveValue(address);
    await invited.getByRole('button', { name: 'Continue', exact: true }).click();
    await dashboard(invited);
    await invited.getByRole('button', { name: /^Accept/ }).first().click();

    await expect(async () => {
      await page.goto('/team');
      const card = page.locator('.rounded-card', { hasText: address });
      await expect(card).toContainText('Nora Invented', { timeout: 2_000 });
      await expect(card).not.toContainText('Invitation pending', { timeout: 2_000 });
    }).toPass();
    await invited.context().close();
  });

  test('the next person in the same tab sees nothing of the one before', async ({ page, browser }) => {
    await signUp(page, newEmail('first'));
    await dashboard(page);
    await makeProject(page, 'Secret of the first');
    await page.reload();
    await openProjects(page);
    await expect(page.getByText('Secret of the first')).toBeVisible();
    await signOut(page);

    // Without loading a page anew, so what the tab remembers is still there.
    await page.getByRole('link', { name: 'Continue with Clerk' }).click();
    const second = newEmail('second');
    const elsewhere = await visitor(browser);
    await signUp(elsewhere, second);
    await dashboard(elsewhere);
    await fillClerk(page, second);
    await dashboard(page);
    await openProjects(page);
    await expect(page.getByText('Secret of the first')).toHaveCount(0);
    expect(await whoAmI(page)).toBe(second);
    await elsewhere.context().close();
  });

  test('when somebody else signs in to Clerk, TeamFlow does not go on as the person before', async ({ page, browser }) => {
    await signUp(page, newEmail('first'));
    await dashboard(page);
    const before = await page.evaluate(() => localStorage.getItem('teamflow_access'));

    const second = newEmail('second');
    const elsewhere = await visitor(browser);
    await signUp(elsewhere, second);
    await dashboard(elsewhere);
    const person = await elsewhere.evaluate(() => localStorage.getItem('stand-in-clerk'));
    await elsewhere.context().close();

    await page.evaluate((value) => localStorage.setItem('stand-in-clerk', value!), person);
    await page.goto('/projects');
    await dashboard(page);
    expect(await whoAmI(page)).toBe(second);
    const old = await page.request.get('/api/auth/me', { headers: { Authorization: `Bearer ${before}` } });
    expect(old.status()).toBe(401);
  });

  test('a first sign-in that arrives several times at once makes one account', async ({ request }) => {
    const ask = async (path: string, data: object) => (await request.post(clerk + path, { data: JSON.stringify(data) })).json();
    const { id } = await ask('/sign-up', { email: newEmail('race') });
    const { token } = await ask('/token', { id });
    const answers = await Promise.all(Array.from({ length: 6 }, () => request.post('/api/auth/clerk', { data: { token } })));
    expect(answers.map((answer) => answer.status())).toEqual(Array(6).fill(200));
    const people = await Promise.all(answers.map(async (answer) => {
      const { access } = await answer.json();
      const me = await (await request.get('/api/auth/me', { headers: { Authorization: `Bearer ${access}` } })).json();
      return `${me.id} in ${me.organization}`;
    }));
    expect(new Set(people).size).toBe(1);
    expect(people[0]).toMatch(/^\d+ in \d+$/);
  });
});

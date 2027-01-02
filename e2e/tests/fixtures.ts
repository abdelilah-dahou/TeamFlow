import { randomInt, randomUUID } from 'node:crypto';
import { test as base, expect, type APIRequestContext, type Page } from '@playwright/test';

export interface Account {
  email: string;
  password: string;
  name: string;
  organization: string;
}

/** A brand-new account, so tests never share state and can run in parallel. */
export function newAccount(): Account {
  const id = randomUUID().slice(0, 8);
  return {
    email: `e2e-${id}@example.test`,
    // Generated per run: no credential ever lives in the repo.
    password: `${randomUUID()}Aa1!`,
    name: `E2E User ${id}`,
    organization: `E2E Org ${id}`,
  };
}

export async function signIn(page: Page, account: Account): Promise<void> {
  await page.goto('/login');
  await page.getByPlaceholder('name@company.example').fill(account.email);
  await page.locator('input[type="password"]').fill(account.password);
  await page.getByRole('button', { name: 'Sign in to workspace' }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

/** Creates a project from the Projects page and waits until it is listed. */
export async function createProject(page: Page, name: string): Promise<void> {
  await page.goto('/projects');
  await expect(page.getByRole('heading', { name: 'Projects portfolio' })).toBeVisible();
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByPlaceholder('e.g. Next-gen mobile app').fill(name);
  // Never provision a real GitHub repository from a test.
  const provision = page.getByLabel('DevOps agent: automatically provision & link GitHub repository');
  if (await provision.count()) await provision.uncheck(); // Not offered where the built-in agents are off.
  await page.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(page.getByText(name).first()).toBeVisible();
}

/** Creates a project without a repository and one ticket in it, and opens the ticket. */
export async function openNewTicket(page: Page): Promise<void> {
  const project = uniqueName('E2E Board');
  await createProject(page, project);
  await page.locator('a[href^="/projects/"]', { hasText: project }).first().click();
  await expect(page).toHaveURL(/\/projects\/[^/?#]+$/);

  const title = uniqueName('E2E ticket');
  await page.getByRole('button', { name: 'Create new ticket' }).click();
  await page.getByPlaceholder('e.g. Implement user login with JWT').fill(title);
  await page.getByRole('button', { name: 'Create ticket', exact: true }).click();
  await page.getByText(title).first().click();
  await expect(page.getByRole('button', { name: /^Comments/ })).toBeVisible();
}

/** Unique, readable names for things a test creates. */
export function uniqueName(prefix: string): string {
  return `${prefix} ${randomUUID().slice(0, 8)}`;
}

/** Registers a fresh account through the API, which is faster than the sign-up form. */
export async function registerAccount(request: APIRequestContext): Promise<Account> {
  const account = newAccount();
  const res = await request.post('/api/auth/register', {
    data: {
      email: account.email,
      name: account.name,
      password: account.password,
      organization_name: account.organization,
    },
  });
  expect(res.ok(), `register failed: ${res.status()} ${await res.text()}`).toBeTruthy();
  return account;
}

/** Out of 198.18.0.0/15, the addresses kept for tests. */
const visitorAddress = () => `198.${randomInt(18, 20)}.${randomInt(256)}.${randomInt(1, 255)}`;

export const test = base.extend<{ account: Account }>({
  /**
   * Each test is a visitor with an address of its own, as real people are. From one address, the
   * whole suite would reach the API's limit of sign-ins a minute. Online the proxy sets this header.
   */
  extraHTTPHeaders: async ({}, use) => {
    await use({ 'X-Forwarded-For': visitorAddress() });
  },
  /** The sign-up journey itself goes through the UI; every other test starts from this. */
  account: async ({ request }, use) => {
    await use(await registerAccount(request));
  },
});

export { expect };

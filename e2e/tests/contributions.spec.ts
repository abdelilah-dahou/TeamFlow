import type { APIRequestContext, Page } from '@playwright/test';
import { expect, signIn, test, uniqueName } from './fixtures';

const repository = process.env.E2E_AGENT_REPOSITORY;

const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' });
/** As the calendar writes it: "Friday 1 January 2027". */
const written = (date: Date) => day.format(date).replace(',', '');

/** A figure of the page, by its name. */
const figure = (page: Page, name: string) => page.locator('.rounded-card', { has: page.getByText(name, { exact: true }) }).locator('.type-numeric');
const calendar = (page: Page) => page.getByRole('grid', { name: /^Contributions of/ });
/** The lines of the list: kind and title. */
const list = (page: Page) => page.getByRole('region', { name: 'Finished work' }).getByRole('listitem');

async function signedIn(page: Page, request: APIRequestContext) {
  const token = await page.evaluate(() => localStorage.getItem('teamflow_access'));
  const headers = { Authorization: `Bearer ${token}` };
  return async (method: 'get' | 'post', path: string, data?: object) => {
    const answer = await request[method](path, { headers, data });
    expect(answer.ok(), `${method} ${path}: ${await answer.text()}`).toBe(true);
    return answer.json();
  };
}

test.describe('Contributions of the AI agents', () => {
  test('from the team page to an agent without work yet, with the keyboard @smoke', async ({ page, account }) => {
    await signIn(page, account);
    await page.goto('/team');
    await page.getByRole('link', { name: 'AI contributions' }).click();
    await expect(page.getByRole('heading', { name: 'AI contributions', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No contributions yet' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Agents', exact: true }).getByRole('listitem')).toHaveCount(10);
    await expect(page.getByLabel('Primary navigation').getByRole('link', { name: 'People & AI agents' })).toHaveAttribute('aria-current', 'page');

    await page.getByRole('link', { name: /^Marcus Aurelius/ }).click();
    await expect(page).toHaveURL(/\/agents\/backend_core$/);
    await expect(figure(page, 'Contributions')).toHaveText('0');

    const now = new Date();
    const cell = (date: Date) => calendar(page).getByRole('gridcell', { name: `No contributions on ${written(date)}` });
    await cell(now).focus();
    await page.keyboard.press('ArrowLeft');
    const weekBefore = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    await expect(cell(weekBefore)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(cell(weekBefore)).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: `Showing ${written(weekBefore)}` }).click();
    await expect(cell(weekBefore)).toHaveAttribute('aria-selected', 'false');
  });

  test('agents do a ticket, and the calendar and the list show exactly that work', async ({ page, account, request }) => {
    test.skip(!repository, 'Needs stand-ins for GitHub and the model: node e2e/with-stand-ins.mjs');
    test.setTimeout(150_000);
    await signIn(page, account);
    const api = await signedIn(page, request);
    await api('post', '/api/integrations/github/connect/', { github_token: 'parity-token', default_visibility: 'private' });
    const name = uniqueName('Shop');
    const project = await api('post', '/api/projects', { name, description: 'Invented', github_repo: repository });
    const title = uniqueName('Add an API for totals');
    const ticket = await api('post', '/api/tasks', { project: project.id, title, description: 'Add up the prices.', task_type: 'feature' });

    await page.goto(`/projects/${project.id}?task=${ticket.id}`);
    await page.getByRole('button', { name: 'Run swarm' }).click();
    const release = async () => (await api('get', `/api/agents/approvals/?task=${ticket.id}`))[0];
    await expect.poll(async () => (await release())?.status, { timeout: 90_000 }).toBe('pending');
    await api('post', `/api/agents/approvals/${(await release()).id}/approve/`, { reason: 'Looks good' });
    await expect.poll(async () => (await api('get', `/api/tasks/${ticket.id}`)).status, { timeout: 60_000 }).toBe('done');

    await page.goto('/agents');
    // A commit, its pull request, the QA check, the merge, and one finished ticket.
    await expect(figure(page, 'Contributions')).toHaveText('5');
    await expect(figure(page, 'Agents with work')).toHaveText('3');
    const today = written(new Date());
    await expect(page.getByRole('gridcell', { name: `5 contributions on ${today}` })).toBeVisible();
    await expect(page.getByRole('gridcell', { name: /^\d/ })).toHaveCount(1);

    for (const [agent, kinds] of [
      ['Marcus Aurelius', ['Finished ticket', 'Pull request', 'Commit']],
      ['Alan Turing', ['Finished ticket', 'QA check']],
      ['Joan of Arc', ['Finished ticket', 'Pull request']],
    ] as const) {
      await page.goto('/agents');
      await page.getByRole('link', { name: new RegExp(`^${agent}`) }).click();
      await expect(figure(page, 'Contributions')).toHaveText(String(kinds.length));
      await calendar(page).getByRole('gridcell', { name: `${kinds.length} contributions on ${today}` }).click();
      await expect(page.getByRole('button', { name: `Showing ${today}` })).toBeVisible();
      await expect(list(page)).toHaveCount(kinds.length);
      for (const kind of kinds) await expect(list(page).filter({ hasText: kind })).toHaveCount(1);
      await expect(list(page).filter({ hasText: name })).toHaveCount(kinds.length);
    }
  });
});

import { expect, signIn, test } from './fixtures';

const { E2E_STAFF_EMAIL: staffEmail, E2E_STAFF_PASSWORD: staffPassword } = process.env;

test.describe('Queues', () => {
  test('a workspace owner who is not platform staff cannot see or change queues @smoke', async ({ page, account }) => {
    await signIn(page, account);
    await expect(page.getByLabel('Primary navigation').getByRole('link', { name: /queues/i })).toHaveCount(0);

    const answer = page.waitForResponse((res) => res.url().includes('/api/queues/metrics'));
    await page.goto('/queues');
    expect((await answer).status()).toBe(403);
    await expect(page.getByRole('heading', { name: "You don't have access to queues" })).toBeVisible();
    await expect(page.getByRole('button', { name: /replay|purge/i })).toHaveCount(0);
  });

  test('platform staff see a failed run and run it again', async ({ page }) => {
    test.skip(!staffEmail || !staffPassword, 'Needs a platform staff account: set E2E_STAFF_EMAIL and E2E_STAFF_PASSWORD.');
    await signIn(page, { email: staffEmail!, password: staffPassword!, name: '', organization: '' });
    await page.goto('/queues');
    await expect(page.getByRole('heading', { name: 'Agent runs' })).toBeVisible();
    await expect(page.locator('main')).not.toContainText(/rabbitmq|redis|celery|broker|exchange|routing key/i);

    const started = page.waitForResponse((res) => res.url().includes('/simulate-failure'));
    await page.getByRole('button', { name: 'Simulate failure' }).click();
    const { task_id: run } = await (await started).json();
    await page.getByLabel('Search failed tasks').fill(String(run));
    const replay = page.getByRole('button', { name: 'Replay Test failure' });
    await expect(async () => {
      await page.getByRole('button', { name: 'Refresh' }).click();
      await expect(replay).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });

    await replay.click();
    await expect(page.getByText('The run was started again')).toBeVisible();
    await expect(replay).toHaveCount(0);
  });

  test('signed-out calls to queues are refused @smoke', async ({ request }) => {
    expect((await request.get('/api/queues/dlq/')).status()).toBe(401);
    for (const action of ['dlq/1/replay', 'dlq/replay-all', 'dlq/purge-all', 'simulate-failure']) {
      expect((await request.post(`/api/queues/${action}/`)).status(), action).toBe(401);
    }
  });
});

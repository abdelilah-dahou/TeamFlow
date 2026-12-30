import { expect, signIn, test } from './fixtures';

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

  test('signed-out calls to queues are refused @smoke', async ({ request }) => {
    expect((await request.get('/api/queues/dlq/')).status()).toBe(401);
    for (const action of ['dlq/1/replay', 'dlq/replay-all', 'dlq/purge-all', 'simulate-failure']) {
      expect((await request.post(`/api/queues/${action}/`)).status(), action).toBe(401);
    }
  });
});

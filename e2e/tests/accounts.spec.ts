import { expect, newAccount, signIn, test } from './fixtures';

test.describe('Accounts', () => {
  test('a new user signs up and lands on the dashboard @smoke', async ({ page }) => {
    const account = newAccount();
    await page.goto('/login');
    await page.getByRole('button', { name: 'Sign up', exact: true }).click();
    await page.getByPlaceholder('Alex Morgan').fill(account.name);
    await page.getByPlaceholder('Acme Corp').fill(account.organization);
    await page.getByPlaceholder('name@company.example').fill(account.email);
    await page.locator('input[type="password"]').fill(account.password);
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByLabel('Primary navigation')).toBeVisible();
  });

  test('a signed-out visitor is sent to the login page @smoke', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('button', { name: 'Sign in to workspace' })).toBeVisible();
  });

  test('a user signs in, signs out, and stays out @smoke', async ({ page, account }) => {
    await signIn(page, account);
    await page.getByRole('button', { name: 'Sign out of workspace' }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/projects');
    await expect(page).toHaveURL(/\/login/);
  });

  test('a wrong password does not sign anyone in', async ({ page, account }) => {
    await page.goto('/login');
    await page.getByPlaceholder('name@company.example').fill(account.email);
    await page.locator('input[type="password"]').fill(`${account.password}-wrong`);
    await page.getByRole('button', { name: 'Sign in to workspace' }).click();

    // The form stays put and nothing is stored for the session.
    await expect(page.getByRole('button', { name: 'Sign in to workspace' })).toBeEnabled();
    await expect(page).toHaveURL(/\/login/);
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  test('too many sign-ins show how long to wait', async ({ page, request, account }) => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      await request.post('/api/auth/login', { data: { email: account.email, password: `${account.password}-wrong` } });
    }
    await page.goto('/login');
    await page.getByPlaceholder('name@company.example').fill(account.email);
    await page.locator('input[type="password"]').fill(account.password);
    const refused = page.waitForResponse((res) => res.url().includes('/auth/login'));
    await page.getByRole('button', { name: 'Sign in to workspace' }).click();
    expect((await refused).status()).toBe(429);
    await expect(page.getByText(/^Too many sign-in attempts\. Try again in \d+ (seconds?|minutes?)\.$/)).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('an expired session is renewed without signing in again @smoke', async ({ page, account }) => {
    await signIn(page, account);
    const before = await page.evaluate(() => {
      localStorage.setItem('teamflow_access', 'expired');
      return localStorage.getItem('teamflow_refresh');
    });
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('teamflow_access')?.split('.').length))
      .toBe(3);
    // Refresh tokens work once: a new one replaced it, and the old one is refused.
    expect(await page.evaluate(() => localStorage.getItem('teamflow_refresh'))).not.toBe(before);
    const reused = await page.request.post('/api/auth/refresh', { data: { refresh: before } });
    expect(reused.status()).toBe(401);
  });
});

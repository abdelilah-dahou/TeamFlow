import { createProject, expect, signIn, test, uniqueName } from './fixtures';

test.describe('Tickets', () => {
  test('a user adds a ticket to a project and finds it @smoke', async ({ page, account }) => {
    await signIn(page, account);
    const project = uniqueName('E2E Board');
    await createProject(page, project);

    await page.locator('a[href^="/projects/"]', { hasText: project }).first().click();
    await expect(page).toHaveURL(/\/projects\/[^/?#]+$/);

    const title = uniqueName('E2E ticket');
    await page.getByRole('button', { name: 'Create new ticket' }).click();
    await page.getByPlaceholder('e.g. Implement user login with JWT').fill(title);
    await page.getByRole('button', { name: 'Create ticket', exact: true }).click();
    await expect(page.getByText(title).first()).toBeVisible();

    await page.getByPlaceholder('Search tickets by title...').fill(title);
    await expect(page.getByText(title).first()).toBeVisible();
  });

  test('a ticket with a comment, and a project with a ticket, can be deleted @smoke', async ({ request, account }) => {
    const login = await request.post('/api/auth/login', { data: { email: account.email, password: account.password } });
    const headers = { Authorization: `Bearer ${(await login.json()).access}` };
    const post = async (path: string, data: object) => {
      const res = await request.post(`/api/${path}`, { headers, data });
      expect(res.status(), await res.text()).toBe(201);
      return (await res.json()).id as number;
    };
    const project = await post('projects', { name: uniqueName('E2E Delete') });
    const ticket = await post('tasks', { title: 'Commented', project });
    await post('tasks', { title: 'Left in the project', project });
    await post(`tasks/${ticket}/comments`, { body: 'A comment' });

    expect((await request.delete(`/api/tasks/${ticket}`, { headers })).status()).toBe(200);
    expect((await request.delete(`/api/projects/${project}`, { headers })).status()).toBe(200);
    expect((await request.get(`/api/projects/${project}`, { headers })).status()).toBe(404);
  });
});

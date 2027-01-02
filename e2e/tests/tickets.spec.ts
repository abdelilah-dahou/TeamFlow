import { createProject, expect, openNewTicket, signIn, test, uniqueName } from './fixtures';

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

  test('mentioning an agent only posts the comment @smoke', async ({ page, account }) => {
    await signIn(page, account);
    await openNewTicket(page);

    const posts: string[] = [];
    page.on('request', (req) => {
      if (req.method() === 'POST') posts.push(new URL(req.url()).pathname.replace(/\/$/, ''));
    });
    await page.getByRole('button', { name: /^Comments/ }).click();
    await page.getByPlaceholder(/Prompt an agent/).fill('@qa which cases are missing?');
    const saved = page.waitForResponse((res) => res.url().includes('/comments') && res.request().method() === 'POST');
    await page.getByRole('button', { name: 'Prompt / send' }).click();
    expect((await saved).ok()).toBe(true);

    await expect(page.getByText('which cases are missing?').first()).toBeVisible();
    await expect(page.getByPlaceholder(/Prompt an agent/)).toHaveValue('');
    // The server starts the answer. The page used to start the whole chain, up to a release, as well.
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatch(/^\/api\/tasks\/\d+\/comments$/);
  });

  test('a project without a repository explains why agents cannot run, and links to GitHub @smoke', async ({ page, account }) => {
    await signIn(page, account);
    await openNewTicket(page);

    await expect(page.getByText('This project has no GitHub repository')).toBeVisible();
    for (const name of ['Run swarm', 'Flux autonome', 'Trigger autonomous swarm now']) {
      await expect(page.getByRole('button', { name })).toHaveCount(0);
    }

    await page.getByRole('link', { name: 'Connect GitHub' }).click();
    await expect(page).toHaveURL(/\/settings\?tab=integrations$/);
    await expect(page.getByRole('heading', { name: 'GitHub & autonomous DevOps integration' })).toBeVisible();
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

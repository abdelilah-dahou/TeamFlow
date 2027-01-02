import { depsFor, failure, github, TOKEN } from '../../test/fake-github.js';
import { VERIFICATION_WORKFLOW_PATH } from '../engine/code/safe-path.js';
import { provisionRepository, repositoryNameFor, type RepositoryRequest } from './provision-repository.js';

let count = 0;
const last = { stepId: 'step_1', isLastTry: true };

function setup({ ticket = true, token = TOKEN, env = {} }: { ticket?: boolean; token?: string; env?: Record<string, string> } = {}) {
  const base = depsFor('', token, env);
  const name = `Fresh Shop ${++count}`;
  const written = { events: [] as any[], activities: [] as any[], notifications: [] as any[], repo: '' };
  const db: any = {
    ...base.db,
    $transaction: (work: any) => work(db),
    project: {
      findUnique: async () => ({
        id: 5, name, description: 'Sells totals', organizationId: 3, ownerId: 2, tasks: ticket ? [{ id: 7 }] : [],
        organization: { githubIntegration: (await base.db.project.findUnique()).organization.githubIntegration },
      }),
      update: async ({ data }: any) => void (written.repo = data.githubRepo),
    },
    task: { findUniqueOrThrow: async () => ({ projectId: 5, organizationId: 3, project: { organizationId: 3 } }) },
    user: { findFirst: async ({ where }: any) => (where.id ? { id: where.id } : { id: 90, agentKey: 'devops', name: 'Joan', email: 'joan@example.test' }) },
    agentEvent: {
      createMany: async ({ data }: any) => void written.events.push(data),
      findUnique: async ({ where }: any) => written.events.find(({ stepKey }) => stepKey === where.stepKey) ?? null,
      findUniqueOrThrow: async ({ where }: any) => written.events.find(({ stepKey }) => stepKey === where.stepKey),
    },
    taskActivity: { create: async ({ data }: any) => void written.activities.push(data) },
    notification: { create: async ({ data }: any) => void written.notifications.push(data) },
  };
  const request: RepositoryRequest = { projectId: 5, userId: 1, name: '', org: '', isPrivate: true };
  const fullName = `parity-owner/fresh-shop-${count}`;
  const snapshot = () => github.fakes.store.snapshot(fullName).branches.main;
  return { deps: { ...base, db }, written, request, fullName, name, snapshot };
}

it('creates the repository, commits the first files, links it and tells people, once', async () => {
  const { deps, written, request, fullName, name, snapshot } = setup();
  await provisionRepository(deps, request, last);
  await provisionRepository(deps, request, last);
  const { commits, files } = snapshot();
  expect(commits).toEqual([
    `Agents <agents@example.invalid>\tchore(ci): bootstrap ${name} codebase with CI/CD by DevOps Agent`,
    expect.stringContaining('Initial commit'),
  ]);
  expect(Object.keys(files).sort()).toEqual([VERIFICATION_WORKFLOW_PATH, '.gitignore', 'README.md'].sort());
  expect(files['README.md']).toContain(`# ${name}\n\nSells totals\n\n## Project Overview`);
  expect(written.repo).toBe(fullName);
  expect(written.events).toMatchObject([{ eventType: 'completed', metadata: { full_name: fullName, clone_url: `https://github.com/${fullName}.git` } }]);
  expect(written.activities).toMatchObject([{ action: 'repo_provisioned', details: { ok: true, exists: false } }]);
  expect(written.notifications).toMatchObject([{ recipientId: 1, title: 'GitHub repository provisioned' }]);
});

it('keeps the files of a repository that existed, and adds only what is missing', async () => {
  const { deps, written, request, fullName, snapshot } = setup();
  github.fakes.store.create(fullName, { files: { 'README.md': '# Mine\n', 'app.py': 'x = 1\n' } });
  await provisionRepository(deps, request, last);
  const { files } = snapshot();
  expect(files['README.md']).toContain('# Mine');
  expect(Object.keys(files).sort()).toEqual([VERIFICATION_WORKFLOW_PATH, '.gitignore', 'README.md', 'app.py'].sort());
  expect(written.activities[0].details.exists).toBe(true);
});

it('gives up a passing problem to the next try, and reports it on the last one', async () => {
  const { deps, written, request } = setup();
  github.before = (call) => (call.startsWith('POST') ? { status: 502 } : undefined);
  expect(await failure(provisionRepository(deps, request, { ...last, isLastTry: false }))).toMatchObject({ problem: 'unavailable' });
  expect(written.events).toEqual([]);
  await provisionRepository(deps, request, last);
  expect(written.repo).toBe('');
  expect(written.events).toMatchObject([{ eventType: 'failed', metadata: { error: 'GitHub returned HTTP 502' } }]);
  expect(written.activities).toMatchObject([{ action: 'repo_provision_failed' }]);
  expect(written.notifications[0].message).toContain('GitHub returned HTTP 502');
});

it('reports a lasting problem at once, without the token', async () => {
  const { deps, written, request } = setup();
  github.before = () => ({ status: 403, body: { message: `no access for ${TOKEN}` } });
  await provisionRepository(deps, request, { ...last, isLastTry: false });
  expect(written.notifications[0].message).toContain('The GitHub token may not do this');
  expect(JSON.stringify(written)).not.toContain(TOKEN);
});

it('never links a protected repository', async () => {
  const { deps, written, request } = setup({ env: { AGENT_PROTECTED_REPOS: 'parity-owner/platform' } });
  await provisionRepository(deps, { ...request, name: 'platform' }, last);
  expect(written.repo).toBe('');
  expect(written.notifications[0].message).toContain('protected repository');
});

it('works for a project without tickets', async () => {
  const { deps, written, request, fullName } = setup({ ticket: false });
  await provisionRepository(deps, request, last);
  expect(written).toMatchObject({ repo: fullName, events: [], activities: [], notifications: [{ recipientId: 1 }] });
});

it('makes a name GitHub accepts', () => {
  expect(repositoryNameFor('', ' Été & Shop! ')).toBe('t-shop');
  expect(repositoryNameFor('', '日本')).toBe('app');
  expect(repositoryNameFor(' my shop/v2 ', 'x')).toBe('my-shop-v2');
});

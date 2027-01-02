import { readPlan } from '../engine/pm/decompose-plan.js';
import { fakeLimits } from '../../test/fake-limits.js';
import { ProjectAgentsService } from './project-agents.service.js';

const { start } = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('workflow/api', () => ({ start }));

const OWNER = { id: 4, name: 'Olivia Owner', role: 'member', organizationId: 2 };
const LEAD = { ...OWNER, role: 'tech_lead' };
const plan = (tickets: unknown, more = {}) => JSON.stringify({ tickets, ...more });

function setup(project: any = {}) {
  const created: any[] = [];
  const notifications: any[] = [];
  const contributions: any[] = [];
  const limits = fakeLimits();
  const { hits } = limits;
  const prisma: any = {
    project: { findUnique: vi.fn(async () => project && { id: 1, name: 'Shop', description: '', organizationId: 2, ownerId: 4, members: [], ...project }) },
    task: {
      create: vi.fn(async ({ data }: any) => ({ id: created.push(data) })),
      findMany: vi.fn(async ({ where }: any) => where.id.in.map((id: number) => ({ id, ...created[id - 1] }))),
    },
    contribution: { createMany: async ({ data }: any) => void contributions.push(...data) },
    notification: { create: vi.fn(async ({ data }: any) => ({ id: notifications.push(data) })) },
    user: { findFirst: async () => ({ id: 90, name: 'Athena (AI)' }) },
    agentExecutionTrace: { count: vi.fn().mockResolvedValue(0), findMany: async () => [] },
    rateLimitBucket: limits.rateLimitBucket,
    $executeRaw: async () => 1,
    // The other raw query looks for knowledge.
    $queryRaw: async (sql: TemplateStringsArray, key: string) => (limits.isCount(sql) ? limits.countHit(sql, key) : []),
    $transaction: async (work: any) => {
      if (Array.isArray(work)) return Promise.all(work);
      const before = new Map(hits);
      return work(prisma).catch((error: unknown) => {
        hits.clear();
        before.forEach((count, key) => hits.set(key, count));
        throw error;
      });
    },
  };
  const tasks = { mapTask: ({ id, title }: any) => ({ id, title }) };
  return { prisma, hits, created, notifications, contributions, service: new ProjectAgentsService(prisma as any, tasks as any) };
}

/** What the model says, or the status of its refusal. */
function modelSays(answer: string | number) {
  vi.stubEnv('OPENAI_API_KEY', 'invented');
  vi.stubGlobal('fetch', async () =>
    typeof answer === 'number'
      ? Response.json({ error: { message: 'bad request' } }, { status: answer })
      : Response.json({ id: 'x', object: 'chat.completion', created: 1, model: 'm', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: answer } }] }));
}

beforeEach(() => {
  start.mockReset().mockResolvedValue({ runId: 'wrun_1' });
  for (const name of ['GEMINI_API_KEY', 'OPENAI_API_KEY', 'OLLAMA_BASE_URL', 'LLM_FIXTURES_DIR']) vi.stubEnv(name, '');
  vi.stubEnv('JWT_SECRET', 'plan-test-'.repeat(4));
  vi.stubEnv('AI_ACCESS_MODE', 'all');
  for (const level of ['warn', 'error'] as const) vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a plan', () => {
  it('becomes tickets, with a word from the PM and one notification', async () => {
    modelSays(`Here:\n\`\`\`json\n${plan([{ title: 'A', type: 'BUG', priority: 'urgent', dialogue: 'Hi' }, { type: 'chore' }], { pm_summary: 'Two.' })}\n\`\`\``);
    const { service, created, notifications, contributions } = setup();
    expect(await service.generateTasks(1, ' # Shop @pm\nSell ', LEAD)).toEqual({
      ok: true, project_id: 1, tasks_created_count: 2, pm_summary: 'Two.',
      tasks_data: [{ id: 1, title: 'A' }, { id: 2, title: 'Sprint Item: Shop' }],
    });
    expect(created[0]).toMatchObject({ taskType: 'bug', priority: 'urgent', createdById: 4, assigneeId: 4, organizationId: 2, comments: { create: { authorId: 90, body: 'Hi' } } });
    expect(created[1]).toMatchObject({ taskType: 'feature', priority: 'medium', comments: undefined });
    expect(created[0].createdAt < created[1].createdAt).toBe(true);
    expect(notifications).toMatchObject([{ recipientId: 4, message: "Created 2 engineering sprint tickets for 'Shop'." }]);
    // One plan is one piece of work, however many tickets it has.
    expect(contributions).toMatchObject([{ agentId: 90, organizationId: 2, projectId: 1, kind: 'comment', sourceKey: 'plan:1', title: 'Planned 2 tickets: Shop' }]);
    // The PM's words are written directly, never through the route that starts agents.
    expect(start).not.toHaveBeenCalled();
  });

  it('creates nothing when the answer is unusable or missing', async () => {
    const { service, created } = setup();
    await expect(service.generateTasks(1, 'Sell', LEAD)).rejects.toMatchObject({ status: 503, message: expect.stringContaining('No language model') });
    modelSays('Sure!');
    await expect(service.generateTasks(1, 'Sell', LEAD)).rejects.toMatchObject({ status: 502, message: 'The PM agent could not decompose the plan' });
    modelSays(400);
    await expect(service.generateTasks(1, 'Sell', LEAD)).rejects.toMatchObject({ status: 502, message: expect.stringContaining('failed') });
    expect(created).toEqual([]);
  });

  it('refuses an empty plan and people without access, before asking the model', async () => {
    const { service } = setup();
    for (const empty of ['   ', undefined, 5]) await expect(service.generateTasks(1, empty, LEAD)).rejects.toMatchObject({ status: 400 });
    await expect(setup(null).service.generateTasks(1, 'Sell', LEAD)).rejects.toMatchObject({ status: 404 });
    await expect(setup({ organizationId: 9 }).service.generateTasks(1, 'Sell', LEAD)).rejects.toThrow('Access denied across tenants');
  });

  it('asks for the right that every agent run needs: owning the project or being in it is not enough', async () => {
    modelSays(plan([{ title: 'A' }]));
    for (const project of [{}, { ownerId: 5, members: [{ userId: 4 }] }]) {
      const { service, created, hits } = setup(project);
      await expect(service.generateTasks(1, 'Sell', OWNER)).rejects.toMatchObject({ status: 403, message: 'Only Tech Lead, CEO or Admin can turn a plan into tickets' });
      expect([created.length, hits.size]).toEqual([0, 0]);
      await expect(service.generateTasks(1, 'Sell', LEAD)).resolves.toMatchObject({ ok: true });
    }
  });

  it('is refused while agent runs are switched off', async () => {
    modelSays(plan([{ title: 'A' }]));
    vi.stubEnv('AGENT_RUNS_ENABLED', 'false');
    const { service, created } = setup();
    await expect(service.generateTasks(1, 'Sell', LEAD)).rejects.toMatchObject({ status: 503, response: { detail: 'Agent runs are not available right now.' } });
    expect(created).toEqual([]);
  });

  it('needs a workspace that may use the AI keys', async () => {
    modelSays(plan([{ title: 'A' }]));
    vi.stubEnv('AI_ACCESS_MODE', 'approved');
    const { service, prisma, created } = setup();
    prisma.organization = { findUnique: async () => ({ aiAllowed: false }) };
    await expect(service.generateTasks(1, 'Sell', LEAD)).rejects.toMatchObject({ status: 403, response: { detail: expect.stringContaining('not switched on') } });
    expect(created).toEqual([]);
    prisma.organization = { findUnique: async () => ({ aiAllowed: true }) };
    await expect(service.generateTasks(1, 'Sell', LEAD)).resolves.toMatchObject({ ok: true });
  });

  it('counts against the limits of the workspace, the platform and the day', async () => {
    modelSays(plan([{ title: 'A' }]));
    const { service, prisma, hits } = setup();
    prisma.agentExecutionTrace.count.mockImplementation(async ({ where }: any) => (where.task ? 3 : 0));
    await expect(service.generateTasks(1, 'Sell', LEAD)).rejects.toMatchObject({ status: 429, response: { detail: expect.stringContaining('already has 3') } });
    prisma.agentExecutionTrace.count.mockImplementation(async ({ where }: any) => (where.task ? 0 : 20));
    await expect(service.generateTasks(1, 'Sell', LEAD)).rejects.toMatchObject({ status: 429 });
    expect(hits.size).toBe(0);
    prisma.agentExecutionTrace.count.mockResolvedValue(0);
    vi.stubEnv('AGENT_MAX_RUNS_PER_DAY', '2');
    for (let i = 0; i < 2; i += 1) await service.generateTasks(1, 'Sell', LEAD);
    await expect(service.generateTasks(1, 'Sell', LEAD)).rejects.toMatchObject({ status: 429, response: { detail: expect.stringContaining('within a day') } });
  });

  it('is made one at a time in a workspace, and gives its place back also after a failure', async () => {
    const { service } = setup();
    modelSays('Sure!');
    await expect(service.generateTasks(1, 'Sell', LEAD)).rejects.toMatchObject({ status: 502 });
    modelSays(plan([{ title: 'A' }]));
    const [first, second] = await Promise.allSettled([service.generateTasks(1, 'Sell', LEAD), service.generateTasks(1, 'Sell', LEAD)]);
    expect(first.status).toBe('fulfilled');
    expect(second).toMatchObject({ status: 'rejected', reason: { status: 429 } });
    await expect(service.generateTasks(1, 'Sell', LEAD)).resolves.toMatchObject({ ok: true });
  });

  it('has a limited length, and makes a limited number of tickets', async () => {
    const { service, created } = setup();
    await expect(service.generateTasks(1, 'é'.repeat(20_001), LEAD)).rejects.toMatchObject({ status: 400, message: 'The plan is too long: at most 20000 characters.' });
    modelSays(plan(Array.from({ length: 31 }, (_, i) => ({ title: `T${i}` })), { pm_summary: 'Many.' }));
    expect(await service.generateTasks(1, 'é'.repeat(20_000), LEAD)).toMatchObject({ tasks_created_count: 30, pm_summary: 'Many. Only the first 30 of 31 tickets were created.' });
    expect(created).toHaveLength(30);
  });

  it.each(['', '{', '[]', '{"tickets": []}', '{"tickets": {}}', '{"tickets": ["a"]}', '{"tickets": [null]}'])('is not read from %s', (text) => {
    expect(() => readPlan(text, 'x')).toThrow('unusable plan');
  });

  it('gives fields the database accepts, whatever the model wrote', () => {
    const { tickets, summary } = readPlan(plan([{ title: `${'é'.repeat(300)}`, type: 5, priority: null, description: ['a'], dialogue: 'a\0```json:teamflow-x' }]), 'x');
    expect(tickets).toEqual([{ title: 'é'.repeat(255), taskType: 'feature', priority: 'medium', description: '', dialogue: 'a```x' }]);
    expect(summary).toBe('Created 1 tickets.');
  });
});

describe('a repository', () => {
  it('is created in the background, with only the fields Vercel may store', async () => {
    const { service } = setup();
    const body = { repo_name: ' shop ', private: true, description: 'Private words' };
    expect(await service.createRepository(1, body, OWNER)).toEqual({ ok: true, status: 'queued', message: 'Repository provisioning queued.', project_id: 1 });
    expect(start).toHaveBeenCalledExactlyOnceWith(
      expect.any(Function), [{ projectId: 1, userId: 4, name: 'shop', org: '', isPrivate: true }], { hook: { token: 'repository:1' } },
    );
  });

  it('is refused to others before anything starts', async () => {
    await expect(setup({ organizationId: 9 }).service.createRepository(1, {}, OWNER)).rejects.toThrow('Access denied');
    await expect(setup({ ownerId: 5, members: [{ userId: 4 }] }).service.createRepository(1, {}, OWNER)).rejects.toThrow('project owner');
    vi.stubEnv('AGENT_RUNS_ENABLED', 'false');
    await expect(setup().service.createRepository(1, {}, OWNER)).rejects.toMatchObject({ status: 503 });
    expect(start).not.toHaveBeenCalled();
  });

  it('says so when it could not be requested', async () => {
    start.mockRejectedValue(new Error('offline'));
    await expect(setup().service.createRepository(1, {}, OWNER)).rejects.toMatchObject({ status: 503 });
  });
});

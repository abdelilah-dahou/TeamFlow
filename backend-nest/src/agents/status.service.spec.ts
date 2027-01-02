import { AgentStatusService } from './status.service.js';

const user = { id: 7, organizationId: 3, role: 'member' };
const off = vi.fn().mockRejectedValue(new TypeError('fetch failed'));

function status(env: Record<string, string>, fetch: any = off) {
  const prisma = {
    codebaseEmbedding: { count: vi.fn().mockResolvedValue(4) },
    agentExecutionTrace: { count: vi.fn(async ({ where }: any) => (where.status ? 2 : 5)) },
  };
  const service = new AgentStatusService(prisma as any);
  return { prisma, ask: (who: any = user) => service.getStatus(who, { env, fetch, now: () => new Date() }) };
}

it('says offline when nothing is configured', async () => {
  const answer = await status({}).ask();
  expect(answer).toMatchObject({ model_engine_status: 'offline', worker_queue_status: 'offline', total_agent_seats: 10 });
  expect(answer.active_agents[0]).toMatchObject({ key: 'pm', status: 'offline', engine: 'No model configured' });
  expect(new Set(answer.active_agents.map(({ key }) => key)).size).toBe(10);
});

it('is ready with only a Gemini key, and does not take a model for a worker', async () => {
  const answer = await status({ GEMINI_API_KEY: 'mock-key', GEMINI_MODEL: 'g' }).ask();
  expect(answer).toMatchObject({ model_engine_status: 'ready', worker_queue_status: 'offline' });
  expect(answer.active_agents[9]).toMatchObject({ status: 'ready', engine: 'Gemini (g)' });
});

it('names the model that will answer: Ollama only while it runs', async () => {
  const env = { OLLAMA_BASE_URL: 'http://ollama.test/', OLLAMA_MODEL: 'o', OPENAI_API_KEY: 'mock-key', OPENAI_MODEL: 'a' };
  const on = vi.fn().mockResolvedValue({ status: 200 });
  expect((await status(env, on).ask()).active_agents[0].engine).toBe('Ollama (o)');
  expect(on.mock.calls[0][0]).toBe('http://ollama.test/api/tags');
  expect((await status(env).ask()).active_agents[0].engine).toBe('OpenAI (a)');
  expect((await status({ ...env, LLM_FIXTURE_DIR: '/x' }).ask()).active_agents[0].engine).toBe('Saved answers');
});

it.each([
  [{ WORKFLOW_TARGET_WORLD: '@workflow/world-postgres' }, 'ready'],
  [{ VERCEL_DEPLOYMENT_ID: 'dpl_1' }, 'ready'],
  [{ VERCEL_DEPLOYMENT_ID: 'dpl_1', AGENT_RUNS_ENABLED: 'false' }, 'offline'],
])('background runs with %j are %s', async (env, expected) => {
  expect((await status(env as any).ask()).worker_queue_status).toBe(expected);
});

it('counts only the runs and embeddings of the workspace', async () => {
  const { prisma, ask } = status({});
  expect(await ask()).toMatchObject({ rag_embeddings_count: 4, total_swarms_executed: 5, successful_swarms: 2 });
  expect(prisma.codebaseEmbedding.count).toHaveBeenCalledWith({ where: { organizationId: 3 } });
  expect(prisma.agentExecutionTrace.count).toHaveBeenCalledWith({ where: { task: { organizationId: 3 }, status: 'completed' } });
  await expect(ask({ ...user, organizationId: null })).rejects.toThrow('organization');
});

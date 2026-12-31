import { AgentRagService } from './rag.service.js';

const user = { id: 7, organizationId: 3, role: 'tech_lead' };
beforeEach(() => {
  vi.stubEnv('PYTHON_AI_JWT_SECRET', 'c'.repeat(48));
  vi.stubEnv('PYTHON_AI_SERVICE_URL', 'https://ai.example');
});
afterEach(() => vi.unstubAllEnvs());

it('triggers RAG ingestion or falls back gracefully', async () => {
  const http = { axiosRef: { post: vi.fn(), get: vi.fn() } };
  const service = new AgentRagService(http as any);
  await expect(
    service.ingestRAG(5, { ...user, role: 'member' }),
  ).rejects.toThrow('Only Tech Lead');

  http.axiosRef.post.mockResolvedValue({ status: 200, data: { message: 'Ingested', chunks_ingested: 10 } });
  const res = await service.ingestRAG(5, user);
  expect(res.chunks_ingested).toBe(10);
});

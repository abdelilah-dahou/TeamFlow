import { AgentStatusService } from './status.service.js';

const user = { id: 7, organizationId: 3, role: 'tech_lead' };
beforeEach(() => {
  vi.stubEnv('PYTHON_AI_JWT_SECRET', 'c'.repeat(48));
  vi.stubEnv('PYTHON_AI_SERVICE_URL', 'https://ai.example');
});
afterEach(() => vi.unstubAllEnvs());

it('does not claim runtime health when Python is unavailable', async () => {
  const http = { axiosRef: { post: vi.fn(), get: vi.fn() } };
  const service = new AgentStatusService(http as any);
  http.axiosRef.get.mockRejectedValue(new Error('offline'));
  await expect(service.getStatus(user)).rejects.toThrow('Unable to verify');
});

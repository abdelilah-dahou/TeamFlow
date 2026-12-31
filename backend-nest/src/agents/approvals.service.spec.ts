import { ApprovalsService } from './approvals.service.js';

const ceo = { id: 7, organizationId: 3, role: 'ceo' };
const admin = { id: 8, organizationId: 3, role: 'admin' };
const member = { id: 9, organizationId: 3, role: 'member' };
const techLead = { id: 10, organizationId: 3, role: 'tech_lead' };
const row = {
  id: 5, taskId: 12, task: { title: 'Totals' }, kind: 'release', status: 'executed', branch: 'feat/x', headSha: 'abcdef1234', repo: 'o/r',
  prUrl: 'https://github.com/o/r/pull/1', engine: 'graph', requestedAt: new Date('2026-01-01T00:00:00Z'), decidedAt: null,
  decidedBy: { id: 7, name: '', email: 'o@example.test' }, decisionReason: '', result: null,
};

function setup() {
  const http = { axiosRef: { post: vi.fn() } };
  const approvalRequest = { findMany: vi.fn().mockResolvedValue([row]), findFirst: vi.fn().mockResolvedValue(row) };
  return { http, approvalRequest, service: new ApprovalsService({ approvalRequest } as any, http as any) };
}

beforeEach(() => {
  vi.stubEnv('PYTHON_AI_JWT_SECRET', 'c'.repeat(48));
  vi.stubEnv('PYTHON_AI_SERVICE_URL', 'https://ai.example');
});
afterEach(() => vi.unstubAllEnvs());

it('lists the approvals of the own workspace, newest first, in the known form', async () => {
  const { service, approvalRequest } = setup();
  expect(await service.listApprovals(member, 12, 'pending')).toEqual([
    {
      id: 5, task: 12, task_title: 'Totals', kind: 'release', status: 'executed', title: 'Release #12 to main', danger_level: 'high',
      description: 'Merge feat/x at abcdef1 into main, then request a staging deployment.',
      branch: 'feat/x', head_sha: row.headSha, repo: 'o/r', pr_url: 'https://github.com/o/r/pull/1', engine: 'graph',
      requested_at: '2026-01-01T00:00:00.000Z', decided_at: null, decided_by: { id: 7, name: 'o@example.test' }, decision_reason: '', result: null,
    },
  ]);
  expect(approvalRequest.findMany).toHaveBeenCalledWith(
    expect.objectContaining({ where: { organizationId: 3, taskId: 12, status: 'pending' }, orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }] }),
  );
  await service.listApprovals(member);
  expect(approvalRequest.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { organizationId: 3 } }));
});

it("shows one approval, and not another workspace's", async () => {
  const { service, approvalRequest } = setup();
  expect(await service.getApproval(member, 5)).toMatchObject({ id: 5, task: 12 });
  expect(approvalRequest.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 5, organizationId: 3 } }));
  approvalRequest.findFirst.mockResolvedValue(null);
  await expect(service.getApproval(member, 5)).rejects.toMatchObject({ status: 404 });
});

it('lets a workspace owner and an admin approve', async () => {
  for (const user of [ceo, admin]) {
    const { service, http } = setup();
    http.axiosRef.post.mockResolvedValue({ status: 202, data: { id: 5 } });

    await service.approveRelease(user, 5, 'ship it');

    expect(http.axiosRef.post).toHaveBeenCalledWith(
      'https://ai.example/api/agents/approvals/5/approve/',
      { reason: 'ship it' },
      expect.objectContaining({ timeout: 10000 }),
    );
  }
});

it('refuses members and the tech lead seat before calling Python', async () => {
  for (const user of [member, techLead]) {
    const { service, http } = setup();
    await expect(service.approveRelease(user, 5, '')).rejects.toThrow(
      'workspace owner or admin',
    );
    await expect(service.rejectRelease(user, 5, 'no')).rejects.toThrow(
      'workspace owner or admin',
    );
    expect(http.axiosRef.post).not.toHaveBeenCalled();
  }
});

it('requires a reason to reject, without calling Python', async () => {
  const { service, http } = setup();
  await expect(service.rejectRelease(ceo, 5, '   ')).rejects.toMatchObject({
    status: 400,
    response: { detail: 'A reason is required to reject a release.' },
  });
  expect(http.axiosRef.post).not.toHaveBeenCalled();
});

it('rejects with a trimmed reason', async () => {
  const { service, http } = setup();
  http.axiosRef.post.mockResolvedValue({ status: 200, data: { id: 5 } });

  await service.rejectRelease(ceo, 5, '  needs a migration plan  ');

  expect(http.axiosRef.post).toHaveBeenCalledWith(
    'https://ai.example/api/agents/approvals/5/reject/',
    { reason: 'needs a migration plan' },
    expect.objectContaining({ timeout: 10000 }),
  );
});

it("passes Django's rejection status through", async () => {
  for (const status of [400, 403, 404, 409]) {
    const { service, http } = setup();
    http.axiosRef.post.mockRejectedValue({
      response: { status, data: { detail: 'nope' } },
    });
    await expect(service.approveRelease(ceo, 5, '')).rejects.toMatchObject({
      status,
    });
  }
});

it('never claims success when the decision could not be confirmed', async () => {
  const { service, http } = setup();
  http.axiosRef.post.mockRejectedValue(new Error('socket hang up'));

  await expect(service.approveRelease(ceo, 5, '')).rejects.toThrow(
    'could not be confirmed',
  );
});

it('requires an organization', async () => {
  const { service, approvalRequest } = setup();
  await expect(service.listApprovals({ id: 7, role: 'ceo' })).rejects.toThrow('organization');
  expect(approvalRequest.findMany).not.toHaveBeenCalled();
});

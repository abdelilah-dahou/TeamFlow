import { approveRelease, DecisionRefusedError, rejectRelease } from '../engine/release/decide.js';
import { visibleTasks } from '../common/access.js';
import { ApprovalsService } from './approvals.service.js';

vi.mock('../engine/release/decide.js', async (original) => ({
  ...(await original<object>()),
  approveRelease: vi.fn(),
  rejectRelease: vi.fn(),
}));

const owner = { id: 7, organizationId: 3, role: 'ceo' };
const member = { id: 9, organizationId: 3, role: 'member' };
const row = {
  id: 5, taskId: 12, task: { title: 'Totals' }, kind: 'release', status: 'executed', branch: 'feat/x', headSha: 'abcdef1234', repo: 'o/r',
  prUrl: 'https://github.com/o/r/pull/1', engine: 'graph', requestedAt: new Date('2026-01-01T00:00:00Z'), decidedAt: null,
  decidedBy: { id: 7, name: '', email: 'o@example.test' }, decisionReason: '', result: null,
};

function setup() {
  const approvalRequest = { findMany: vi.fn().mockResolvedValue([row]), findFirst: vi.fn().mockResolvedValue(row) };
  return { approvalRequest, service: new ApprovalsService({ approvalRequest } as any) };
}

beforeEach(() => {
  vi.mocked(approveRelease).mockReset();
  vi.mocked(rejectRelease).mockReset();
});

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
    expect.objectContaining({ where: { organizationId: 3, task: visibleTasks(member), taskId: 12, status: 'pending' }, orderBy: [{ requestedAt: 'desc' }, { id: 'desc' }] }),
  );
  await service.listApprovals(member);
  expect(approvalRequest.findMany).toHaveBeenLastCalledWith(expect.objectContaining({ where: { organizationId: 3, task: visibleTasks(member) } }));
});

it("shows one approval, and not another workspace's", async () => {
  const { service, approvalRequest } = setup();
  expect(await service.getApproval(member, 5)).toMatchObject({ id: 5, task: 12 });
  expect(approvalRequest.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 5, organizationId: 3, task: visibleTasks(member) } }));
  approvalRequest.findFirst.mockResolvedValue(null);
  await expect(service.getApproval(member, 5)).rejects.toMatchObject({ status: 404 });
});

it('shows the result of a release only when it has ended', async () => {
  const { service, approvalRequest } = setup();
  const [result, atWork] = [{ merged: true }, { phase: 'begun' }];
  approvalRequest.findFirst.mockResolvedValueOnce({ ...row, result });
  expect((await service.getApproval(member, 5)).result).toEqual(result);
  approvalRequest.findFirst.mockResolvedValueOnce({ ...row, status: 'approved', result: atWork });
  expect((await service.getApproval(member, 5)).result).toBeNull();
});

it('passes a decision on with the person and the workspace, and answers with the approval', async () => {
  const { service } = setup();
  expect(await service.approveRelease(owner, 5, 'ship it')).toMatchObject({ id: 5 });
  expect(await service.rejectRelease(owner, 5, 'no')).toMatchObject({ id: 5 });
  const decision = { approvalId: 5, organizationId: 3, userId: 7 };
  expect(vi.mocked(approveRelease).mock.calls[0][1]).toEqual({ ...decision, reason: 'ship it' });
  expect(vi.mocked(rejectRelease).mock.calls[0][1]).toEqual({ ...decision, reason: 'no' });
});

it.each([
  ['no_reason', 400], ['not_allowed', 403], ['not_found', 404], ['already_decided', 409], ['not_available', 503], ['not_started', 503],
] as const)('says why a decision was refused: %s', async (reason, status) => {
  const { service } = setup();
  vi.mocked(approveRelease).mockRejectedValue(new DecisionRefusedError(reason, 'Because.'));
  await expect(service.approveRelease(owner, 5, '')).rejects.toMatchObject({ status, response: { detail: 'Because.' } });
});

it('never claims success after an unexpected error', async () => {
  const { service } = setup();
  vi.mocked(approveRelease).mockRejectedValue(new Error('socket hang up'));
  await expect(service.approveRelease(owner, 5, '')).rejects.toThrow('socket hang up');
});

it('requires an organization', async () => {
  const { service, approvalRequest } = setup();
  await expect(service.listApprovals({ id: 7, role: 'ceo' })).rejects.toThrow('organization');
  expect(approvalRequest.findMany).not.toHaveBeenCalled();
});

import { checkFunctionData } from '../../../test/function-data.js';
import { GitHubError } from '../github/errors.js';
import { commitTicketAnswer } from '../github/ticket-change.js';
import { systemPrompt, ticketPrompt } from './prompts.js';
import { askModel, reportBack } from './run.js';

vi.mock('../github/ticket-change.js', () => ({ commitTicketAnswer: vi.fn() }));

const MARKER = 'TICKET-0123456789abcdef';
const TICKET = { id: 7, taskType: 'feature', priority: 'medium', status: 'todo', project: { name: 'Parity Shop' } };
type Named = [string | null, string][];

checkFunctionData('prompts', {
  custom_agent_system: (name, title, instructions, canWriteCode) => systemPrompt({ name, title, instructions, canWriteCode }, MARKER),
  custom_agent_ticket: (fields, comments: Named, files: [string, string][]) =>
    ticketPrompt(
      { ...TICKET, ...fields },
      {
        comments: comments.map(([name, body]) => ({ body, author: name ? { name, email: '' } : null })),
        files: files.map(([filePath, content]) => ({ filePath, content })),
      },
      MARKER,
    ),
});

const STARTED = new Date('2026-01-01T12:00:00Z');
const minutes = (count: number) => new Date(STARTED.getTime() + count * 60_000);

// The whole run on a real database: scripts/custom-agents/agents.check.mjs. Here only what is hard to cause there.
function setup(now = minutes(1)) {
  const run = {
    id: 20, taskId: 11, sessionId: 's', createdAt: STARTED, graphState: { custom_agent_id: 4 }, steps: [{ message: 'FILE: a.py' }],
    task: { ...TICKET, id: 11, projectId: 5, organizationId: 3, title: 'T', description: '' },
  };
  const updateMany = vi.fn().mockResolvedValue({ count: 0 });
  const db = {
    agentExecutionTrace: { findUnique: async () => run, updateMany },
    customAgent: { findFirst: async () => ({ id: 4, canWriteCode: true, userId: 9, user: { name: 'Carl', email: 'c@x.test', agentKey: 'custom-carl' } }) },
    $transaction: async (work: any) => work(db),
  };
  return { updateMany, deps: { db, env: {}, fetch: vi.fn(), now: () => now } as any };
}
const busy = (retryAt: Date) => new GitHubError('rate_limited', 'Later.', { retryAt });

it('waits for GitHub only while the run has time left', async () => {
  const commit = vi.mocked(commitTicketAnswer);
  const { deps } = setup();
  commit.mockRejectedValueOnce(busy(minutes(5)));
  await expect(reportBack(deps, 20, 0, false)).rejects.toThrow('Later.');
  expect(commit).toHaveBeenCalledTimes(1);

  commit.mockReset().mockRejectedValueOnce(busy(minutes(50))).mockResolvedValue({ report: ' - not saved' } as any);
  await reportBack(deps, 20, 0, false);
  expect(commit.mock.calls.map(([, { isLastTry, stepId }]) => [isLastTry, stepId])).toEqual([[false, 'run:20:commit'], [true, 'run:20:commit']]);
});

it('gives up on a model after 15 minutes', async () => {
  const { deps, updateMany } = setup(minutes(16));
  expect(await askModel(deps, 20, { startedAt: STARTED.getTime(), provider: 0, tries: 1, attempts: 1, failure: null })).toBe('stopped');
  expect(updateMany.mock.calls[0][0].data).toMatchObject({ status: 'failed', graphState: { phase: 'failed', error: expect.stringContaining('15 minutes') } });
  expect(deps.fetch).not.toHaveBeenCalled();
});

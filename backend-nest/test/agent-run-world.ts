import type { VerificationResult } from '../src/engine/verification/result.js';
import { FakeDatabase } from './fake-database.js';

export const NOW = new Date('2026-01-01T12:00:00Z');
export const SECRET = 'PRIVATE-TEXT';

export const outcome = (status: VerificationResult['status']): VerificationResult => ({
  status, executor: 'github_actions', reason: status === 'passed' ? '' : `tests ${status}`, durationSeconds: 5, detailsUrl: 'https://github.com/o/shop/actions/runs/1',
  steps: [{ name: 'Build and test', conclusion: status === 'passed' ? 'success' : 'failure', durationSeconds: 5, outputTail: `${SECRET} log` }],
});

/** A run, a model, and a GitHub whose tests fail for "bad" code. */
export function agentRunWorld(mocks: any, kind: 'graph' | 'chain', answerFor: (run: any, prompt: any) => string | null, ticket: object = {}) {
  const db = new FakeDatabase(
    {
      project: [{ id: 5, name: 'Shop', githubRepo: 'o/shop', organizationId: 3 }],
      task: [{ id: 7, title: 'Totals API', description: SECRET, status: 'todo', prUrl: '', qaRejected: false, qaRejectionReason: '', projectId: 5, organizationId: 3, assigneeId: null, ...ticket }],
      agentExecutionTrace: [{ id: 1, taskId: 7, kind, sessionId: `${kind}-task-7-ab`, status: 'running', graphState: { mode: kind, phase: 'queued' }, steps: [], tokensUsed: 0, createdAt: NOW }],
      user: ['tech_lead', 'backend_core', 'frontend_app', 'qa', 'devops', 'seo'].map((agentKey, index) => ({ id: index + 10, agentKey, organizationId: 3, email: `${agentKey}@example.test`, name: agentKey })),
    },
    () => clock.now,
  );
  const clock = { now: NOW };
  const commits: { sha: string; stepId: string; files: any[]; branch: string; message: string }[] = [];
  const pulls: { number: number; url: string; title: string; body: string }[] = [];
  const said = new Map<string, string>();
  const asked: any[] = [];
  mocks.github = {
    commit: (change: any) => db.contact(() => {
      const { files, branch, message, stepId } = change;
      const written = files.map(({ path }: any) => path);
      const done = commits.find((one) => one.stepId === stepId);
      const last = commits.at(-1);
      const isSame = JSON.stringify(last?.files) === JSON.stringify(files);
      if (!done && !isSame) commits.push({ sha: `${commits.length + 1}`.repeat(40), stepId, files, branch, message });
      return { branch, sha: (done ?? commits.at(-1))!.sha, committed: Boolean(done) || !isSame, hasAgentFiles: true, written, refused: [] };
    }),
    open: (wanted: any) => db.contact(() => {
      if (!pulls.length) pulls.push({ number: 4, url: 'https://github.com/o/shop/pull/4', ...wanted });
      return { ...pulls[0], opened: pulls[0].body === wanted.body };
    }),
    say: (body: string, stepId: string) => db.contact(() => void said.set(stepId, body)),
    head: () => db.contact(() => commits.at(-1)?.sha ?? null),
    test: (projectId: number, sha: string) => db.contact(() => ({ status: 'waiting', projectId, sha, startedAt: 0, filesAccepted: true, waitMs: 5 })),
    result: (_projectId: number, sha: string) => db.contact(() =>
      outcome(commits.find((one) => one.sha === sha)!.files.some(({ content }) => content.includes('bad')) ? 'failed' : 'passed')),
  };
  const fetch = (_url: string, init: any) => db.contact(() => {
    asked.push(JSON.parse(init.body).messages);
    const answer = answerFor(trace(), asked.at(-1));
    if (answer === null) return Response.json({ error: { message: 'no' } }, { status: 400 });
    return Response.json({ id: 'x', object: 'chat.completion', created: 1, model: 'm', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: answer } }], usage: { prompt_tokens: 1, completion_tokens: 2, total_tokens: 3 } });
  });
  const trace = () => db.rows('agentExecutionTrace')[0];
  mocks.deps = { db: db.client, fetch, env: { OPENAI_API_KEY: 'invented' }, now: () => clock.now, turn: () => trace().graphState.turn?.number };
  const bodies = () => db.rows('comment').map(({ body }) => body as string);
  const nodes = () => trace().steps.map(({ node }: any) => node);
  /** Who did what, in the order of the calendar. */
  const contributions = () => db.rows('contribution').map(({ agentId, sourceKey }) => `${db.rows('user').find(({ id }) => id === agentId)!.agentKey} ${sourceKey}`);
  /** What people can see afterwards. */
  const left = () => ({
    ticket: db.rows('task')[0], comments: bodies(), run: { ...trace(), tokensUsed: 0 }, approvals: db.rows('approvalRequest'),
    events: db.rows('agentEvent').map(({ stepKey, message }) => [stepKey, message]),
    history: db.rows('taskActivity').map(({ action, details }) => [action, details]),
    commits, pulls, said: [...said], contributions: contributions(),
  });
  return { db, clock, commits, pulls, said, asked, trace, bodies, nodes, left, contributions, ticket: () => db.rows('task')[0] };
}

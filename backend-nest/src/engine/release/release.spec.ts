import { HookConflictError } from 'workflow/errors';
import { Crash, FakeDatabase } from '../../../test/fake-database.js';
import { GitHubError } from '../github/errors.js';
import { releaseWorkflow } from '../workflows/release.js';
import { askAgainForLostReleases } from './ask-again.js';
import { approveRelease, rejectRelease } from './decide.js';

const mocks = vi.hoisted(() => ({ deps: undefined as any, sleep: vi.fn(), start: vi.fn(), repository: undefined as any }));
vi.mock('workflow', () => ({ sleep: mocks.sleep, RetryableError: Error, getStepMetadata: () => ({ stepId: 's', attempt: 4, maxAttempts: 4 }) }));
vi.mock('workflow/api', () => ({ start: mocks.start }));
vi.mock('../deps.js', () => ({ engineDeps: () => mocks.deps }));
vi.mock('../github/repository.js', () => ({ openProjectRepository: async () => mocks.repository }));

const NOW = new Date('2026-01-01T12:00:00Z');
const [TESTED, MERGED] = ['a'.repeat(40), 'c'.repeat(40)];
const PULL = 'https://github.com/o/shop/pull/4';
const [OWNER, ADMIN, MEMBER, AGENT] = [20, 21, 22, 23];
const person = (id: number, name: string, more = {}) => ({ id, name, email: `${name}@example.test`, agentKey: '', isActive: true, isStaff: false, isSuperuser: false, organizationId: 3, role: 'member', ...more });
const seat = (id: number, role: string) => ({ id, userId: id, organizationId: 3, status: 'active', role });

/** A tested ticket with an open question, a GitHub with its pull request, a provider, and a workflow engine. */
function setup() {
  const clock = { now: NOW };
  const db = new FakeDatabase(
    {
      project: [{ id: 5, name: 'Shop', githubRepo: 'o/shop', organizationId: 3 }],
      task: [{ id: 7, title: 'Totals', status: 'qa', projectId: 5, organizationId: 3, assigneeId: null }],
      agentExecutionTrace: [{ id: 1, taskId: 7, sessionId: 'graph-task-7-ab', status: 'awaiting_approval', graphState: { mode: 'graph', phase: 'awaiting_approval', approval_id: 1 } }],
      approvalRequest: [{ id: 1, taskId: 7, traceId: 1, organizationId: 3, kind: 'release', status: 'pending', engine: 'graph', branch: 'feat/x', headSha: TESTED, repo: 'o/shop', prUrl: PULL, result: null, workflowRunId: null, decidedAt: null, decidedById: null, decisionReason: '' }],
      user: [
        { id: 10, agentKey: 'devops', organizationId: 3, email: 'devops@example.test', name: 'Joan of Arc (AI)', role: 'devops', isActive: true },
        person(OWNER, 'Olga'), person(ADMIN, 'Adam'), person(MEMBER, 'Mia', { role: 'admin' }),
        person(AGENT, 'Bot', { agentKey: 'custom-bot', role: 'admin', isStaff: true, isSuperuser: true }),
      ],
      membership: [seat(OWNER, 'ceo'), seat(ADMIN, 'admin'), seat(MEMBER, 'member'), seat(AGENT, 'admin')],
    },
    () => clock.now,
  );
  const pull = { state: 'open', merged: false, merge_commit_sha: null as string | null, head: { ref: 'feat/x', sha: TESTED }, base: { ref: 'main' } };
  const merges: string[] = [];
  const github = {
    get: () => db.contact(() => ({ data: structuredClone(pull) })),
    merge: ({ sha }: any) => db.contact(() => {
      if (sha !== pull.head.sha || pull.merged) throw new GitHubError('refused', 'Head branch was modified.', { status: 409 });
      merges.push(sha);
      Object.assign(pull, { state: 'closed', merged: true, merge_commit_sha: MERGED });
      return { data: { sha: MERGED } };
    }),
  };
  mocks.repository = { fullName: 'o/shop', defaultBranch: 'main', at: { owner: 'o', repo: 'shop' }, client: { pulls: github }, deps: { env: {} } };
  const provider = { asked: [] as any[], status: 200 };
  const fetch = (_url: string, init: any) => db.contact(() => { provider.asked.push(JSON.parse(init.body)); return new Response('ok', { status: provider.status }); });
  mocks.deps = { db: db.client, fetch, env: { DEPLOY_HOOK_URL_STAGING: 'https://provider.test/hook', DEPLOY_HOOK_WORKSPACE_ID: '3' }, now: () => clock.now };

  // The engine keeps what was started, also when our process stops, and allows one run per key.
  const engine = { runs: [] as { key: string; id: string; args: unknown[]; done: boolean }[], fails: false };
  mocks.start.mockImplementation((_workflow: unknown, args: unknown[], { hook }: any) => db.contact(() => {
    if (engine.fails) throw new Error('queue is down');
    const live = engine.runs.find(({ key, done }) => key === hook.token && !done);
    if (live) throw Object.assign(new HookConflictError(hook.token), { conflictingRunId: live.id });
    engine.runs.push({ key: hook.token, id: `wrun_${engine.runs.length + 1}`, args, done: false });
    return { runId: engine.runs.at(-1)!.id };
  }));
  mocks.sleep.mockImplementation(async (ms: number) => { await new Promise((next) => setTimeout(next, 5)); clock.now = new Date(clock.now.getTime() + ms); });
  /** Runs what was started, and again after a crash. */
  const work = async () => {
    for (const run of engine.runs.filter(({ done }) => !done)) {
      try {
        await releaseWorkflow(run.args[0] as number);
      } catch (error) {
        if (!(error instanceof Crash)) throw error;
        db.restart();
        await releaseWorkflow(run.args[0] as number);
      }
      run.done = true;
    }
  };
  const approve = (userId = OWNER, reason = '') => approveRelease(mocks.deps, { approvalId: 1, organizationId: 3, userId, reason });
  const reject = (userId = OWNER, reason = 'Not this week') => rejectRelease(mocks.deps, { approvalId: 1, organizationId: 3, userId, reason });
  const row = <T = any>(table: string, index = 0): T => db.rows(table).at(index) as T;
  const later = (minutes: number) => { clock.now = new Date(clock.now.getTime() + minutes * 60_000); };
  const contributions = () => db.rows('contribution').map(({ agentId, sourceKey }) => [agentId, sourceKey]);
  return {
    db, contributions, pull, merges, github, provider, engine, work, approve, reject, later, row,
    approval: () => row('approvalRequest'), ticket: () => row('task'), run: () => row('agentExecutionTrace'),
    comments: () => db.rows('comment').map(({ body }) => body as string),
    events: () => db.rows('agentEvent').map(({ eventType, message }) => [eventType, message]),
  };
}
type World = ReturnType<typeof setup>;

function expectNothingReleased(world: World) {
  expect(world.merges).toEqual([]);
  expect(world.provider.asked).toEqual([]);
  expect(world.ticket().status).toBe('qa');
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

describe('an approved release', () => {
  it('merges the tested commit, closes the ticket, asks for a deployment and reports', async () => {
    const world = setup();
    await world.approve(OWNER, 'Looks good');
    expect(world.approval()).toMatchObject({ status: 'approved', decidedById: OWNER, decisionReason: 'Looks good', workflowRunId: 'wrun_1' });
    await world.work();
    expect(world.merges).toEqual([TESTED]);
    expect(world.provider.asked).toMatchObject([{ environment: 'staging', branch: 'main', commit_sha: MERGED }]);
    const result = {
      merged: true, merge_mode: 'github_api', merged_sha: MERGED, detail: 'Merged PR #4 into main at ccccccc through GitHub.', pr_url: PULL, ticket_moved_to_done: true,
      deployment: { ok: true, configured: true, deployment_id: 1, status: 'in_progress' }, deployment_status: 'in_progress',
      deployment_detail: 'Deployment #1 was accepted by the provider; it reports the final outcome.',
    };
    expect(world.approval()).toMatchObject({ status: 'executed' });
    expect(world.approval().result).toEqual(result);
    expect(world.run()).toMatchObject({ status: 'completed', graphState: { phase: 'completed', approval_id: 1, release_result: result } });
    expect(world.ticket().status).toBe('done');
    expect(world.row('taskActivity')).toMatchObject({ action: 'status_changed', actorId: 10, details: { from: 'qa', to: 'done' } });
    expect(world.events()).toEqual([
      ['progress', 'Olga approved the release; merging now.'],
      ['completed', `Release completed. ${result.detail} ${result.deployment_detail}`],
    ]);
    expect(world.comments()).toEqual([expect.stringContaining('- **Merged SHA:** `ccccccc`')]);
  });

  it('gives the workflow the id of the approval and nothing else', async () => {
    const world = setup();
    await world.approve(OWNER, 'PRIVATE');
    expect(mocks.start).toHaveBeenLastCalledWith(releaseWorkflow, [1], { hook: { token: 'approval:1' } });
    const steps = await import('./run-release.js');
    const passed = [await steps.beginRelease(mocks.deps, 1), await steps.mergeRelease(mocks.deps, 1, true), await steps.deployRelease(mocks.deps, 1), await steps.finishRelease(mocks.deps, 1)];
    expect(passed).toEqual([true, true, 0, undefined]);
  });

  it.each([
    ['is not configured', { env: {} }, 200, 'not_configured', 'No deployment provider is configured'],
    ['refuses', {}, 500, 'failed', 'the provider did not accept deployment #1'],
  ])('still counts as merged when the provider %s', async (_name, more, status, wanted, text) => {
    const world = setup();
    Object.assign(mocks.deps, more);
    world.provider.status = status;
    await world.approve();
    await world.work();
    expect(world.approval()).toMatchObject({ status: 'executed', result: { merged: true, deployment_status: wanted, deployment_detail: expect.stringContaining(text) } });
    expect(world.ticket().status).toBe('done');
  });

  it.each<[string, (world: World) => void, string]>([
    ['the branch moved after the approval', (world) => { world.pull.head.sha = 'f'.repeat(40); }, 'moved since it was approved (expected aaaaaaa, found fffffff); nothing was merged.'],
    ['the branch moves in the last moment', (world) => { const { get } = world.github; world.github.get = async () => { const answer = await get(); world.pull.head.sha = 'f'.repeat(40); return answer; }; }, 'GitHub refused to merge PR #4: Head branch was modified.'],
    ['the pull request was closed', (world) => { world.pull.state = 'closed'; }, 'is closed; nothing was merged'],
    ['the project has another repository now', () => { mocks.repository.fullName = 'o/other'; }, "belongs to o/shop, but this project's repository is o/other"],
    ['there is no pull request', (world) => { world.approval().prUrl = ''; }, 'has no pull request'],
    ['GitHub cannot be reached', (world) => { world.github.get = async () => { throw new GitHubError('unavailable', 'GitHub returned HTTP 502', { status: 502, retryAt: NOW }); }; }, 'GitHub returned HTTP 502 Check the pull request'],
  ])('releases nothing, and says so, when %s', async (_name, change, reason) => {
    const world = setup();
    await world.approve();
    change(world);
    await world.work();
    expectNothingReleased(world);
    expect(world.approval()).toMatchObject({ status: 'failed', result: { merged: false, merge_mode: 'none', deployment_status: 'skipped', detail: expect.stringContaining(reason) } });
    expect(world.run()).toMatchObject({ status: 'completed', graphState: { phase: 'release_failed' } });
    expect(world.events().at(-1)).toEqual(['blocked', expect.stringContaining('Release not merged.')]);
    expect(world.comments().at(-1)).toContain('left open for follow-up');
  });

  it('keeps an unexpected error out of the ticket, and does not claim that nothing was merged', async () => {
    const world = setup();
    await world.approve();
    world.github.merge = async () => { throw new Error('SECRET'); };
    await expect(world.work()).rejects.toThrow('SECRET');
    expect(world.approval()).toMatchObject({ status: 'failed', result: { detail: 'The release stopped because of an internal error in TeamFlow. Check the pull request: it may be merged.' } });
    expect(JSON.stringify([world.comments(), world.events()])).not.toContain('SECRET');
  });
});

describe('the calendar of the agents', () => {
  const COMMIT = { id: 1, organizationId: 3, projectId: 5, taskId: 7, agentId: 11, kind: 'commit', sourceKey: 'commit:a' };
  const withCommit = () => {
    const world = setup();
    world.db.rows('contribution').push({ ...COMMIT }, { ...COMMIT, id: 2, sourceKey: 'commit:b' }, { ...COMMIT, id: 3, taskId: 8, agentId: 12, sourceKey: 'commit:c' });
    return world;
  };

  it('counts the merge for DevOps, and the ticket once for each agent that worked on it', async () => {
    const world = withCommit();
    await world.approve();
    await world.work();
    expect(world.contributions().slice(3)).toEqual([[10, 'merge:1'], [11, 'done:7:11'], [10, 'done:7:10']]);
    expect(world.row('contribution', 3)).toMatchObject({ kind: 'pull_request', title: 'Merged pull request #4: Totals', url: PULL, taskId: 7 });
  });

  it.each([[-10, false], [-0.5, true], [2, true]])('a merge found on GitHub, %d minutes after the approval, counts: %s', async (minutes, counts) => {
    const world = withCommit();
    await world.approve();
    Object.assign(world.pull, { state: 'closed', merged: true, merge_commit_sha: MERGED, merged_at: new Date(NOW.getTime() + minutes * 60_000).toISOString() });
    await world.work();
    expect(world.ticket().status).toBe('done');
    expect(world.contributions().slice(3)).toEqual(counts ? [[10, 'merge:1'], [11, 'done:7:11'], [10, 'done:7:10']] : [[11, 'done:7:11']]);
  });

  it('counts nothing when nothing is merged', async () => {
    const world = withCommit();
    await world.approve();
    world.pull.state = 'closed';
    await world.work();
    await world.reject().catch(() => {});
    expect(world.contributions()).toHaveLength(3);
  });
});

describe('who may decide', () => {
  it.each([
    ['a member, also with an old "admin" on the account', MEMBER, () => {}],
    ['an agent, also with the role admin and all rights', AGENT, () => {}],
    ['an owner who became a member', OWNER, (world: World) => { world.row('membership').role = 'member'; }],
    ['an owner who left the workspace', OWNER, (world: World) => { world.row('membership').status = 'removed'; }],
    ['an owner whose account is closed', OWNER, (world: World) => { world.db.rows('user')[1].isActive = false; }],
    ['somebody without an account', 99, () => {}],
  ])('not %s', async (_name, userId, change) => {
    const world = setup();
    change(world);
    await expect(world.approve(userId)).rejects.toMatchObject({ reason: 'not_allowed' });
    await expect(world.reject(userId)).rejects.toMatchObject({ reason: 'not_allowed' });
    expect(world.approval()).toMatchObject({ status: 'pending', decidedById: null });
    expect([world.engine.runs, world.events()]).toEqual([[], []]);
  });

  it('an admin and the staff of the platform may', async () => {
    const world = setup();
    await world.approve(ADMIN);
    expect(world.approval().decidedById).toBe(ADMIN);
    const other = setup();
    other.db.rows('user')[3].isStaff = true;
    await other.approve(MEMBER);
    expect(other.approval().status).toBe('approved');
  });

  it.each([
    ['lost the role', (world: World) => { world.row('membership').role = 'member'; }],
    ['is an agent, however that came to be saved', (world: World) => { world.approval().decidedById = AGENT; }],
    ['has no account any more', (world: World) => { world.approval().decidedById = null; }],
  ])('releases nothing when the person who approved %s before the merge', async (_name, change) => {
    const world = setup();
    await world.approve();
    change(world);
    await world.work();
    expectNothingReleased(world);
    expect(world.approval()).toMatchObject({ status: 'failed', result: { detail: expect.stringContaining('may no longer decide releases; nothing was merged') } });
  });

  it('does not hide a merge that had happened before the role was lost', async () => {
    const world = setup();
    await world.approve();
    Object.assign(world.pull, { state: 'closed', merged: true, merge_commit_sha: MERGED });
    world.row('membership').role = 'member';
    await world.work();
    expect(world.approval()).toMatchObject({ status: 'executed', result: { merged: true, merged_sha: MERGED } });
  });

  it("nobody finds another workspace's approval", async () => {
    setup();
    await expect(approveRelease(mocks.deps, { approvalId: 1, organizationId: 4, userId: OWNER, reason: '' })).rejects.toMatchObject({ reason: 'not_found' });
  });
});

describe('two decisions', () => {
  it('at the same moment: one wins, and there is one release', async () => {
    const world = setup();
    const both = await Promise.allSettled([world.approve(OWNER), world.approve(ADMIN)]);
    expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(both.find(({ status }) => status === 'rejected')).toMatchObject({ reason: { reason: 'already_decided', message: 'Approval #1 is approved, not pending.' } });
    await world.work();
    expect([world.engine.runs.length, world.merges.length, world.provider.asked.length, world.comments().length]).toEqual([1, 1, 1, 1]);
  });

  it('approve and reject at the same moment: only one counts', async () => {
    const world = setup();
    const both = await Promise.allSettled([world.reject(OWNER), world.approve(ADMIN)]);
    expect(both.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
    await world.work();
    expectNothingReleased(world);
  });

  it.each(['rejected', 'superseded', 'executed', 'failed'])('refuses one about an approval that is %s', async (status) => {
    const world = setup();
    Object.assign(world.approval(), { status, decidedAt: new Date(0), result: status === 'rejected' ? null : { merged: false } });
    await expect(world.approve()).rejects.toMatchObject({ reason: 'already_decided', message: `Approval #1 is ${status}, not pending.` });
    await expect(world.reject()).rejects.toMatchObject({ reason: 'already_decided' });
    expect(world.engine.runs).toEqual([]);
  });

  it('two copies of the same release merge, deploy and report once', async () => {
    const world = setup();
    await world.approve();
    await Promise.all([releaseWorkflow(1), releaseWorkflow(1)]);
    expect([world.merges.length, world.provider.asked.length, world.comments().length]).toEqual([1, 1, 1]);
    expect(world.approval()).toMatchObject({ status: 'executed', result: { deployment_status: 'in_progress' } });
  });
});

describe('when the process stops', () => {
  it.each(['before', 'after'] as const)('at any contact with the outside, %s it worked, there is one honest release', async (crash) => {
    const usual = setup();
    await usual.approve();
    await usual.work();
    const contacts = usual.db.contacts;
    expect(contacts).toBeGreaterThan(20);
    let unconfirmed = 0;
    for (let at = 1; at <= contacts; at += 1) {
      const world = setup();
      Object.assign(world.db, { crashAt: at, crash });
      await world.approve().catch((error) => { if (!(error instanceof Crash)) throw error; });
      if (world.db.crashAt && world.db.contacts >= at) world.db.restart();
      // What a person does who sees that nothing happens.
      if (!world.engine.runs.length) {
        world.later(2);
        await world.approve();
      }
      await world.work();
      const where = `contact ${at}`;
      expect(world.merges, where).toEqual([TESTED]);
      expect(world.provider.asked.length, where).toBeLessThanOrEqual(1);
      expect(world.ticket(), where).toEqual(usual.ticket());
      expect(world.comments().length, where).toBe(1);
      expect(world.run().status, where).toBe('completed');
      expect(world.db.rows('taskActivity').length, where).toBe(1);
      expect(world.contributions(), where).toEqual([[10, 'merge:1'], [10, 'done:7:10']]);
      expect(world.approval(), where).toMatchObject({ status: 'executed', result: { merged: true, merged_sha: MERGED, ticket_moved_to_done: true } });
      if (JSON.stringify(world.approval().result) === JSON.stringify(usual.approval().result)) continue;
      // Only while the provider was being asked: then nobody can know.
      unconfirmed += 1;
      expect(world.approval().result.deployment_detail, where).toContain('could not be confirmed');
    }
    expect(unconfirmed).toBeLessThanOrEqual(4);
  });
});

describe('a release that does not start', () => {
  it('goes back to waiting with a note and its buttons, and can be approved again', async () => {
    const world = setup();
    world.engine.fails = true;
    await expect(world.approve()).rejects.toMatchObject({ reason: 'not_started' });
    expect(world.approval()).toMatchObject({ status: 'pending', decidedById: null, decidedAt: null, workflowRunId: null });
    expect(world.row('agentEvent', -1)).toMatchObject({ eventType: 'blocked', message: expect.stringContaining('must approve it again'), metadata: { requires_confirmation: true, approval_id: 1 } });
    world.engine.fails = false;
    await world.approve();
    await world.work();
    expect(world.approval().status).toBe('executed');
  });

  it('goes on when only the answer to the start was lost', async () => {
    const world = setup();
    mocks.start.mockImplementationOnce(async () => { await releaseWorkflow(1); throw new Error('fetch failed'); });
    await world.approve();
    expect(world.approval()).toMatchObject({ status: 'executed' });
    expect(world.merges).toHaveLength(1);
  });

  it('is not approved at all while agent runs are switched off', async () => {
    const world = setup();
    mocks.deps.env.AGENT_RUNS_ENABLED = 'false';
    await expect(world.approve()).rejects.toMatchObject({ reason: 'not_available' });
    expect(world.approval().status).toBe('pending');
    await world.reject();
    expect(world.approval().status).toBe('rejected');
  });

  /** Our process stopped between the decision and the start. */
  const lost = () => {
    const world = setup();
    Object.assign(world.approval(), { status: 'approved', decidedAt: NOW, decidedById: OWNER });
    return world;
  };

  it('is asked about again by the daily clean-up, which never starts it', async () => {
    const world = lost();
    world.later(19);
    expect(await askAgainForLostReleases(mocks.deps)).toBe(0);
    world.later(2);
    expect(await askAgainForLostReleases(mocks.deps)).toBe(1);
    expect(world.approval()).toMatchObject({ status: 'pending', decidedById: null });
    expect(world.comments()).toEqual([expect.stringContaining('must approve it again')]);
    expect(world.engine.runs).toEqual([]);
    expectNothingReleased(world);
    // One that arrives now finds that it may not.
    await releaseWorkflow(1);
    expectNothingReleased(world);
    expect(await askAgainForLostReleases(mocks.deps)).toBe(0);
  });

  it('is left alone by the clean-up once it has begun, and is dropped when there is a newer question', async () => {
    const begun = lost();
    begun.approval().result = { phase: 'begun' };
    begun.later(60);
    expect(await askAgainForLostReleases(mocks.deps)).toBe(0);
    const old = lost();
    old.db.rows('approvalRequest').push({ ...old.approval(), id: 2, status: 'pending', decidedAt: null });
    old.later(60);
    expect(await askAgainForLostReleases(mocks.deps)).toBe(1);
    expect(old.db.rows('approvalRequest').map(({ status }) => status)).toEqual(['superseded', 'pending']);
    expect(old.comments()).toEqual([]);
  });

  it('starts at a second click, by whoever may decide then, but not within a minute', async () => {
    const world = lost();
    await expect(world.approve(ADMIN)).rejects.toMatchObject({ reason: 'already_decided' });
    world.later(2);
    await expect(world.approve(MEMBER)).rejects.toMatchObject({ reason: 'not_allowed' });
    world.pull.head.sha = 'f'.repeat(40);
    await world.approve(ADMIN);
    expect(world.approval().decidedById).toBe(ADMIN);
    await world.work();
    expectNothingReleased(world);
    expect(world.approval().result.detail).toContain('moved since it was approved');
  });
});

it('a rejection needs a reason, tells it on the ticket and leaves the ticket in QA', async () => {
  const world = setup();
  await expect(world.reject(OWNER, '  ')).rejects.toMatchObject({ reason: 'no_reason' });
  await world.reject(OWNER, ' Needs a plan ');
  expect(world.approval()).toMatchObject({ status: 'rejected', decidedById: OWNER, decisionReason: 'Needs a plan' });
  expect(world.row('comment')).toMatchObject({ authorId: OWNER, body: '**Release rejected by Olga:**\n\nNeeds a plan\n\nThe ticket remains in QA.' });
  expect(world.events()).toEqual([['blocked', 'Olga rejected the release: Needs a plan']]);
  expect(world.ticket().status).toBe('qa');
});

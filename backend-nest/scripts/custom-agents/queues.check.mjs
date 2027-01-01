// The list of failed runs on a real, throwaway database:
//   DATABASE_URL=postgres://.../test_teamflow npm run test:custom-agents
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import { call, db, stop, withSettings, workspace } from './kit.mjs';

let shop;
let staff;
before(async () => {
  shop = await workspace();
  await db.user.update({ where: { id: shop.owner.id }, data: { isStaff: true } });
  staff = { token: shop.owner.token };
});
beforeEach(async () => {
  await db.deadLetter.deleteMany();
  await db.agentExecutionTrace.deleteMany();
});
after(stop);

const queues = async (method, path, body) => {
  const answer = await call(method, `/queues/${path}`, { ...staff, body });
  return answer.body;
};
const run = async (ticket, data = {}) =>
  db.agentExecutionTrace.create({ data: { taskId: ticket.id, sessionId: 's', kind: 'graph', status: 'failed', ...data } });
const rows = async (status) => (await queues('get', `dlq${status ? `?status=${status}` : ''}`)).results;

describe('failed runs', () => {
  it('lists each failed run once, also when two pages ask at the same moment', async () => {
    const ticket = await shop.ticket();
    const failed = await run(ticket, { workflowRunId: 'wrun_a', graphState: { phase: 'failed', error: 'GitHub refused.' } });
    await run(await shop.ticket(), { status: 'completed' });
    await Promise.all([queues('get', 'metrics'), rows(), rows(), queues('get', 'metrics')]);
    const list = await rows();
    assert.equal(list.length, 1);
    const [{ task_id, task_name, exception_message, kwargs, status }] = list;
    assert.deepEqual([task_id, task_name, exception_message, status], ['wrun_a', 'graph', 'GitHub refused.', 'pending']);
    assert.deepEqual(kwargs, { ticket_id: ticket.id, project_id: shop.project.id, workspace_id: shop.org.id });
    assert.equal((await db.deadLetter.findFirst()).traceId, failed.id);
  });

  it('explains a run without a reason of its own', async () => {
    await run(await shop.ticket(), { graphState: { phase: 'timed_out' } });
    assert.match((await rows())[0].exception_message, /20 minutes/);
  });

  it('settles a failure when the ticket was worked on again, but not an answer to a comment', async () => {
    const [ticket, talk] = [await shop.ticket(), await shop.ticket()];
    await run(ticket);
    await run(talk, { kind: 'prompt' });
    assert.equal((await rows('pending')).length, 2);
    await run(ticket, { status: 'completed', kind: 'custom' });
    await run(talk, { status: 'completed', kind: 'prompt' });
    assert.deepEqual((await rows('pending')).map(({ task_name }) => task_name), ['prompt']);
    assert.equal((await rows('resolved')).length, 1);
  });

  it('counts what runs and what failed', async () => {
    await run(await shop.ticket());
    await run(await shop.ticket(), { status: 'running' });
    await run(await shop.ticket(), { status: 'running', kind: 'prompt' });
    const { runs, dlq_summary: failures } = await queues('get', 'metrics');
    assert.deepEqual([runs.available, runs.running, runs.started_24h], [false, 2, 3]);
    assert.deepEqual(runs.kinds, [{ kind: 'graph', running: 1 }, { kind: 'prompt', running: 1 }]);
    assert.deepEqual(failures, { total: 1, pending: 1, replayed: 0, purged: 0 });
  });

  it('discards what is pending, and only that', async () => {
    await run(await shop.ticket());
    assert.deepEqual(await queues('post', 'dlq/purge-all'), { db_records_purged: 1 });
    assert.deepEqual(await queues('post', 'dlq/purge-all'), { db_records_purged: 0 });
    const [{ id }] = await rows('purged');
    const again = await call('post', `/queues/dlq/${id}/replay`, staff);
    assert.deepEqual([again.status, again.body.success], [400, false]);
  });

  it('keeps a failure that cannot run again, and says why', async () => {
    const [gone, off] = [await shop.ticket(), await shop.ticket()];
    await run(gone);
    await run(off, { kind: 'custom' });
    await rows();
    await db.task.delete({ where: { id: gone.id } });
    const answer = await withSettings({ AGENT_RUNS_ENABLED: 'false' }, () => queues('post', 'dlq/replay-all'));
    assert.deepEqual([answer.total_pending, answer.replayed_count], [2, 0]);
    assert.match(answer.errors[0], /was deleted/);
    assert.match(answer.errors[1], /not available/);
    assert.deepEqual((await rows('pending')).map(({ retry_count }) => retry_count), [0, 0]);
  });

  it('knows no failure with another number', async () => {
    assert.equal((await call('get', '/queues/dlq/999999', staff)).status, 404);
    assert.equal((await call('post', '/queues/dlq/999999/replay', staff)).status, 404);
  });
});

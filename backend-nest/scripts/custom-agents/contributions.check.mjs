// What counts in the calendar of an AI agent, written to a real, throwaway database:
//   DATABASE_URL=postgres://.../test_teamflow npm run test:custom-agents
import assert from 'node:assert/strict';
import { after, beforeEach, describe, it } from 'node:test';
import { recordReport } from '../../dist/deployments/run-deployment.js';
import { reportBack } from '../../dist/engine/custom-agent/run.js';
import { recordContribution, recordInTransaction } from '../../dist/engine/contributions/record.js';
import { inTransaction } from '../../dist/engine/deps.js';
import { agentUser } from '../../dist/engine/registry/agent-users.js';
import { call, commentsOf, db, stop, ticketStatus, workspace } from './kit.mjs';

const deps = { db, env: {}, now: () => new Date() };
let shop;
let agent;
let ticket;
beforeEach(async () => {
  shop = await workspace();
  agent = await shop.agent();
  ticket = await shop.ticket(agent.userId);
});
after(stop);

const counted = () => db.contribution.findMany({ where: { organizationId: shop.org.id }, orderBy: { id: 'asc' } });
const keys = async () => (await counted()).map(({ agentId, sourceKey }) => [agentId, sourceKey]);
const place = () => ({ organizationId: shop.org.id, projectId: shop.project.id, taskId: ticket.id, agentId: agent.userId });
const commit = (sha, more = {}) => ({ ...place(), kind: 'commit', sourceKey: `commit:${sha}`, title: 'T', ...more });

/** Keeps the log of a test that expects a failure. */
async function logged(work) {
  const { error } = console;
  const lines = [];
  console.error = (line) => void lines.push(line);
  try {
    await work();
  } finally {
    console.error = error;
  }
  return lines;
}

describe('the work of an agent', () => {
  it('counts an answer once, also when the step runs twice at the same moment', async () => {
    const { id } = await db.agentExecutionTrace.create({
      data: {
        taskId: ticket.id, kind: 'custom', sessionId: 's', steps: [{ message: 'Done.' }],
        graphState: { mode: 'custom', custom_agent_id: agent.id },
      },
    });
    await Promise.all([reportBack(deps, id, 0, true), reportBack(deps, id, 0, true)]);
    const [comment, ...more] = await commentsOf(ticket);
    assert.deepEqual([more.length, await keys()], [0, [[agent.userId, `comment:${comment.id}`]]]);
  });

  it('counts the same commit once for the workspace, and again in another one', async () => {
    await Promise.all([1, 2, 3].map(() => recordContribution(deps, commit('a'))));
    assert.deepEqual(await keys(), [[agent.userId, 'commit:a']]);
    const other = await workspace();
    const { userId } = await other.agent();
    await recordContribution(deps, commit('a', { organizationId: other.org.id, projectId: other.project.id, taskId: null, agentId: userId }));
    assert.equal(await db.contribution.count({ where: { organizationId: other.org.id } }), 1);
  });

  it('never takes the rest of a transaction with it when it cannot be written', async () => {
    const lines = await logged(async () => {
      await recordContribution(deps, commit('b', { projectId: 2_000_000_000 }));
      await inTransaction(deps, async (tx) => {
        await tx.db.comment.create({ data: { taskId: ticket.id, body: 'before' } });
        await recordInTransaction(tx, commit('c', { projectId: 2_000_000_000 }));
        await recordInTransaction(tx, commit('d'));
        await tx.db.comment.create({ data: { taskId: ticket.id, body: 'after' } });
      });
    });
    assert.equal(lines.length, 2);
    assert.match(lines[0], /^A contribution of an agent was not recorded\./);
    assert.deepEqual((await commentsOf(ticket)).map(({ body }) => body), ['before', 'after']);
    assert.deepEqual(await keys(), [[agent.userId, 'commit:d']]);
  });

  it('is gone with a transaction that fails for another reason', async () => {
    await assert.rejects(inTransaction(deps, async (tx) => {
      await recordInTransaction(tx, commit('e'));
      throw new Error('something else');
    }), /something else/);
    assert.deepEqual(await keys(), []);
  });
});

describe('a ticket that a person closes', () => {
  const as = () => ({ token: shop.owner.token });
  const patch = (status) => call('patch', `/tasks/${ticket.id}`, { ...as(), body: { status } });

  it('counts for each agent that worked on it, once, however it is closed', async () => {
    const qa = await agentUser(deps, 'qa', shop.org.id);
    await recordContribution(deps, commit('a'));
    await recordContribution(deps, commit('b', { agentId: qa.id, kind: 'review', sourceKey: 'review:1' }));
    assert.equal((await patch('done')).status, 200);
    const done = [[agent.userId, `done:${ticket.id}:${agent.userId}`], [qa.id, `done:${ticket.id}:${qa.id}`]];
    const closed = async () => (await keys()).slice(2).sort(([a], [b]) => a - b);
    assert.deepEqual(await closed(), done);
    await patch('qa');
    assert.equal((await call('post', `/tasks/${ticket.id}/qa_validate`, as())).status, 201);
    assert.equal(await ticketStatus(ticket), 'done');
    assert.deepEqual(await closed(), done);
  });

  it('counts for nobody when only people worked on it', async () => {
    await patch('done');
    assert.deepEqual(await keys(), []);
  });
});

it('counts a deployment that worked, when an agent asked for it', async () => {
  const devops = await agentUser(deps, 'devops', shop.org.id);
  for (const [triggeredById, status] of [[devops.id, 'success'], [devops.id, 'failed'], [shop.owner.id, 'success']]) {
    const { id } = await db.deployment.create({ data: { projectId: shop.project.id, organizationId: shop.org.id, triggeredById, status: 'in_progress' } });
    await recordReport(deps, id, { status, deployment_id: id });
  }
  const [row, ...more] = await counted();
  assert.deepEqual([row.agentId, row.kind, row.title, more.length], [devops.id, 'deployment', 'Deployed main to staging', 0]);
  const { finishedAt } = await db.deployment.findUniqueOrThrow({ where: { id: Number(row.sourceKey.split(':')[1]) } });
  assert.deepEqual(row.occurredAt, finishedAt);
});

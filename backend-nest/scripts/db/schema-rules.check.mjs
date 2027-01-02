// Checks the rules only the database enforces, on a throwaway database with the migrations
// applied: deletes with children, one-per-ticket limits, allowed values, vectors, app rights.
//   DATABASE_URL=postgresql://teamflow_app:...@localhost/..._test npm run test:schema-rules
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { closeDatabasePool, databaseClient } from '../../dist/prisma/database.js';

if (!/check|test/i.test(new URL(process.env.DATABASE_URL || 'x://x').pathname)) {
  throw new Error('Refusing to run: DATABASE_URL must name a throwaway check/test database');
}
process.env.DATABASE_POOL_MAX = '1';
const db = databaseClient();
const id = randomUUID().slice(0, 8);
const refused = (promise, pattern) => assert.rejects(promise, pattern);

/** A commit of an agent, for its calendar. */
const work = (more) => ({ kind: 'commit', sourceKey: `commit:${randomUUID()}`, title: 'T', occurredAt: new Date(), ...more });

/** A project whose ticket has one of every child row. */
async function filledProject(org, person, seat, agent) {
  const project = await db.project.create({
    data: { name: 'P', organizationId: org.id, ownerId: person.id, members: { create: { userId: person.id } } },
  });
  const task = await db.task.create({ data: { title: 'T', projectId: project.id, organizationId: org.id, assigneeId: seat.id } });
  const trace = await db.agentExecutionTrace.create({ data: { taskId: task.id, sessionId: randomUUID() } });
  const own = { taskId: task.id };
  const scope = { ...own, organizationId: org.id };
  await db.comment.create({ data: { ...own, body: 'hello', authorId: person.id } });
  await db.taskActivity.create({ data: { ...own, action: 'created', actorId: person.id } });
  await db.agentEvent.create({
    data: { ...scope, projectId: project.id, traceId: trace.id, sessionId: trace.sessionId, eventType: 'queued', message: 'm' },
  });
  await db.approvalRequest.create({ data: { ...scope, traceId: trace.id, branch: 'b', headSha: 'a'.repeat(40) } });
  await db.botHandoff.create({ data: { ...own, agentId: agent.id, bot: 'notes', title: 'T' } });
  await db.deadLetter.create({ data: { taskId: 'wrun_1', taskName: 'graph', traceId: trace.id } });
  const plan = await db.pulsePlanItem.create({ data: { ...scope, userId: person.id, date: new Date(`2026-01-0${1 + (project.id % 9)}`) } });
  await db.pulseFocusSession.create({
    data: { organizationId: org.id, userId: person.id, planItemId: plan.id, startedAt: new Date() },
  });
  await db.deployment.create({ data: { projectId: project.id, organizationId: org.id } });
  await db.contribution.create({ data: work({ ...scope, projectId: project.id, agentId: seat.id }) });
  const chunk = await db.codebaseEmbedding.create({ data: { projectId: project.id, filePath: 'a.ts', content: 'x' } });
  return { project, task, trace, chunk };
}

try {
  const org = await db.organization.create({ data: { name: `Check ${id}` } });
  const user = (name, agentKey = '') =>
    db.user.create({ data: { email: `${name}-${id}@example.test`, password: '!', organizationId: org.id, agentKey } });
  const person = await user('person');
  const seat = await user('seat', 'custom-notes');
  const agent = await db.customAgent.create({ data: { userId: seat.id, title: 'Notes', instructions: 'i', createdById: person.id } });

  const one = await filledProject(org, person, seat, agent);
  await db.task.delete({ where: { id: one.task.id } });
  const where = { taskId: one.task.id };
  for (const table of ['comment', 'taskActivity', 'agentExecutionTrace', 'agentEvent', 'approvalRequest', 'botHandoff', 'pulsePlanItem']) {
    assert.equal(await db[table].count({ where }), 0, table);
  }
  assert.equal(await db.pulseFocusSession.count({ where: { organizationId: org.id, planItemId: null } }), 1, 'focus time is kept');
  assert.equal(await db.contribution.count({ where: { projectId: one.project.id, taskId: null } }), 1, 'the work of agents is kept');
  console.log('ok  a ticket with every kind of child can be deleted');

  await db.project.delete({ where: { id: one.project.id } });
  const two = await filledProject(org, person, seat, agent);
  await db.project.delete({ where: { id: two.project.id } });
  assert.equal(await db.task.count({ where: { projectId: two.project.id } }), 0);
  assert.equal(await db.deployment.count({ where: { projectId: two.project.id } }), 0);
  assert.equal(await db.contribution.count({ where: { organizationId: org.id } }), 0);
  assert.equal(await db.deadLetter.count({ where: { traceId: null } }) >= 2, true, 'failures are kept');
  console.log('ok  a project with tickets, runs, deployments and code chunks can be deleted');

  const three = await filledProject(org, person, seat, agent);
  const ticket = { taskId: three.task.id };
  const run = (kind) => db.agentExecutionTrace.create({ data: { ...ticket, kind, sessionId: randomUUID() } });
  await refused(run('chain'), /Unique constraint/);
  await run('prompt');
  await db.agentExecutionTrace.update({ where: { id: three.trace.id }, data: { status: 'completed' } });
  await run('chain');
  await refused(db.botHandoff.create({ data: { ...ticket, agentId: agent.id, bot: 'b', title: 'T' } }), /Unique constraint/);
  await refused(
    db.approvalRequest.create({ data: { ...ticket, organizationId: org.id, branch: 'b', headSha: 'c' } }),
    /Unique constraint/,
  );
  await refused(user('second-seat', 'custom-notes'), /Unique constraint/);
  await user('another-person');
  const step = { ...ticket, body: 'b', stepKey: `step-${id}` };
  await db.comment.create({ data: step });
  await refused(db.comment.create({ data: step }), /Unique constraint/);
  console.log('ok  one running run, open handoff, pending approval and seat; one row per step key');

  await refused(db.task.update({ where: { id: three.task.id }, data: { status: 'nonsense' } }), /tasks_task_status_check/);
  await refused(db.user.update({ where: { id: person.id }, data: { role: 'nonsense' } }), /accounts_user_role_check/);
  console.log('ok  unknown statuses and roles are refused');

  const vector = (first) => `[${[first, ...Array(383).fill(0.1)].join(',')}]`;
  await db.$executeRaw`UPDATE agents_codebaseembedding SET embedding = ${vector(1)}::extensions.vector WHERE id = ${three.chunk.id}`;
  const [near] = await db.$queryRaw`
    SELECT (embedding OPERATOR(extensions.<=>) ${vector(1)}::extensions.vector)::float8 AS distance
    FROM agents_codebaseembedding WHERE id = ${three.chunk.id}`;
  assert.ok(near.distance < 1e-6);
  console.log('ok  vectors are stored and compared');

  // One connection: everything inside a transaction must go through "tx".
  await db.$transaction(async (tx) => {
    await tx.comment.create({ data: { ...ticket, body: 'inside' } });
    assert.ok(await tx.comment.count({ where: ticket }));
  });
  console.log('ok  transactions work with a single connection');

  const place = { organizationId: org.id, projectId: three.project.id, agentId: seat.id };
  await db.contribution.create({ data: work({ ...place, sourceKey: 'commit:same' }) });
  await refused(db.contribution.create({ data: work({ ...place, sourceKey: 'commit:same' }) }), /Unique constraint/);
  await refused(db.contribution.create({ data: work({ ...place, kind: 'nonsense' }) }), /agents_contribution_kind_check/);
  await refused(db.contribution.updateMany({ where: place, data: { title: 'Mine' } }), /denied/);
  await refused(db.contribution.deleteMany({ where: place }), /denied/);
  await refused(db.$executeRaw`TRUNCATE agents_contribution`, /permission denied/);
  await db.user.delete({ where: { id: (await user('gone', 'custom-gone')).id } });
  console.log('ok  the work of agents is counted once, and can be added and read but not changed');

  await refused(db.$executeRaw`CREATE TABLE app_may_not (id int)`, /permission denied/);
  await refused(db.$queryRaw`SELECT * FROM _prisma_migrations`, /permission denied/);
  await refused(db.$executeRaw`TRUNCATE tasks_task CASCADE`, /permission denied/);
  console.log('ok  the app role reads and writes rows, and nothing else');

  await db.organization.delete({ where: { id: org.id } });
  assert.equal(await db.user.count({ where: { email: { endsWith: `${id}@example.test` } } }), 0);
  console.log('ok  a workspace can be deleted with everything in it');
} finally {
  await db.$disconnect();
  await closeDatabasePool();
}

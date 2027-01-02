// The compiled API on a throwaway database, for the checks in this folder.
import assert from 'node:assert/strict';
import { randomBytes, randomInt } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import request from 'supertest';

if (!/check|test/i.test(process.env.DATABASE_URL || '')) {
  throw new Error('Refusing to run: DATABASE_URL must name a throwaway check/test database');
}
const random = () => randomBytes(24).toString('hex');
Object.assign(process.env, {
  JWT_SECRET: process.env.JWT_SECRET || random(),
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || random(),
  // As online: the visitor's address comes from the proxy's header.
  NODE_ENV: 'production',
  CORS_ALLOWED_ORIGINS: 'http://web.test',
  REGISTRATION_MODE: 'open',
  AI_ACCESS_MODE: 'all',
});
for (const name of ['GEMINI_API_KEY', 'OPENAI_API_KEY', 'OLLAMA_BASE_URL', 'LLM_FIXTURE_DIR', 'LLM_RECORD_DIR']) delete process.env[name];

const { AppModule } = await import('../../dist/app.module.js');
const { configureApp } = await import('../../dist/configure-app.js');
const { databaseClient } = await import('../../dist/prisma/database.js');

export const db = databaseClient();
const app = configureApp(await NestFactory.create(AppModule, { logger: false, bodyParser: false }));
await app.listen(0, '127.0.0.1');

export async function stop() {
  await app.close();
  await db.$disconnect();
}

/** Every call comes from a visitor of its own, so the limits do not count the tests as one. */
const visitor = () => `203.0.${randomInt(256)}.${randomInt(256)}`;

/** `path` starts after /api/agents/, or with a slash after /api. */
export async function call(method, path, { token, body, from = visitor() } = {}) {
  const asked = request(app.getHttpServer())[method](path.startsWith('/') ? `/api${path}` : `/api/agents/${path}`).set('x-forwarded-for', from);
  if (token) asked.set('authorization', `Bearer ${token}`);
  const { status, body: answer } = await (body === undefined ? asked : asked.send(body));
  return { status, body: answer };
}

/** Runs `work` with other settings, then puts the old ones back. */
export async function withSettings(changes, work) {
  const before = Object.fromEntries(Object.keys(changes).map((name) => [name, process.env[name]]));
  const apply = (values) => Object.entries(values).forEach(([name, value]) => {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  });
  apply(changes);
  try {
    return await work();
  } finally {
    apply(before);
  }
}

/** Someone who signed up, then got a seat in this workspace. */
async function person(name, organizationId, role) {
  const email = `${name}-${randomBytes(5).toString('hex')}@example.test`;
  const { status, body } = await request(app.getHttpServer()).post('/api/auth/register')
    .set('x-forwarded-for', visitor()).send({ email, password: `invented-${random()}`, name });
  assert.equal(status, 201, JSON.stringify(body));
  const { id } = await db.user.findUniqueOrThrow({ where: { email } });
  await db.membership.create({ data: { userId: id, organizationId, role } });
  await db.user.update({ where: { id }, data: { organizationId, role } });
  return { id, token: body.access };
}

/** A new workspace with an owner, a member and a project. */
export async function workspace() {
  const newOrg = (name) => db.organization.create({ data: { name } });
  const org = await newOrg('Custom Org');
  const owner = await person('owner', org.id, 'ceo');
  const member = await person('member', org.id, 'member');
  const project = await db.project.create({ data: { name: 'Shop', ownerId: owner.id, organizationId: org.id } });
  return {
    org, owner, member, project,
    join: (name, role) => person(name, org.id, role),
    stranger: async () => person('stranger', (await newOrg('Other Org')).id, 'ceo'),
    async agent(name = 'Notes Writer', more = {}, token = owner.token) {
      const body = { name, title: 'Writes release notes', instructions: 'Use three bullets.', ...more };
      const answer = await call('post', 'custom', { token, body });
      assert.equal(answer.status, 201, JSON.stringify(answer.body));
      return db.customAgent.findUniqueOrThrow({ where: { id: answer.body.id }, include: { user: true } });
    },
    ticket: (assigneeId, more = {}) => db.task.create({
      data: { title: 'Write the notes', projectId: project.id, organizationId: org.id, createdById: owner.id, assigneeId, status: 'todo', ...more },
    }),
  };
}

export const ticketStatus = async ({ id }) => (await db.task.findUniqueOrThrow({ where: { id } })).status;
export const commentsOf = ({ id }) => db.comment.findMany({ where: { taskId: id }, orderBy: { id: 'asc' } });

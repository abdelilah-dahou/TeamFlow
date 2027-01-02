import { randomBytes } from 'node:crypto';
import { hashPassword } from '../auth/security.js';
import { engineDeps, type EngineDeps } from '../engine/deps.js';
import { agentUser } from '../engine/registry/agent-users.js';
import { AGENT_SEATS } from '../engine/registry/seats.js';
import { isLocalHost } from '../prisma/database.js';
import { SetupError, type Terminal } from './terminal.js';

const WORKSPACE = 'TeamFlow Demo';
const PROJECT = 'TeamFlow MVP';
const TICKETS = [
  ['Set up JWT auth endpoints', 'done', 'feature', 'high', 'backend_core'],
  ['Build the app shell + sidebar', 'in_review', 'feature', 'high', 'frontend_app'],
  ['Automated End-to-End Test Suite', 'qa', 'task', 'high', 'qa'],
  ['Design the Kanban board & Ticket Modal', 'in_progress', 'feature', 'medium', 'designer'],
  ['Projects & Tasks API endpoints', 'in_progress', 'feature', 'high', 'backend_integrations'],
  ['Fix token refresh race condition', 'todo', 'bug', 'urgent', 'backend_core'],
  ['CI pipeline on GitHub Actions', 'todo', 'task', 'medium', 'devops'],
  ['Technical SEO audit of landing page', 'todo', 'task', 'low', 'seo'],
] as const;

function refuseOnline(env: EngineDeps['env']) {
  const host = URL.canParse(env.DATABASE_URL ?? '') ? new URL(env.DATABASE_URL!).hostname : '';
  if (env.VERCEL || !host || !isLocalHost(host)) {
    throw new SetupError('Demo data is for a database on this computer only.');
  }
}

/** The demo owner and their workspace. An address that is already used is never taken over. */
async function demoOwner({ db, env }: EngineDeps, { say }: Pick<Terminal, 'say'>) {
  const email = (env.DEMO_OWNER_EMAIL || 'owner@example.com').toLowerCase();
  const present = await db.user.findUnique({ where: { email }, include: { organization: true } });
  if (present) {
    if (present.organization?.name !== WORKSPACE) throw new SetupError('The demo address belongs to another account.');
    return { id: present.id, organizationId: present.organization.id };
  }
  const password = env.DEMO_PASSWORD || randomBytes(12).toString('base64url');
  const hash = await hashPassword(password);
  const owner = await db.$transaction(async (tx) => {
    const { id: organizationId } = await tx.organization.create({ data: { name: WORKSPACE, subscriptionTier: 'growth', aiAllowed: true } });
    const { id } = await tx.user.create({
      data: {
        email,
        password: hash,
        name: env.DEMO_OWNER_NAME || 'Demo Owner',
        role: 'ceo',
        organizationId,
        memberships: { create: { organizationId, role: 'ceo' } },
        foundedWorkspaces: { connect: { id: organizationId } },
      },
    });
    return { id, organizationId };
  });
  say(`Demo account: ${email}, password ${env.DEMO_PASSWORD ? 'from DEMO_PASSWORD' : password}`);
  return owner;
}

/** An example workspace for trying TeamFlow locally. A second run adds nothing. */
export async function seedDemo(terminal: Pick<Terminal, 'say'>, env = process.env, open = engineDeps): Promise<void> {
  refuseOnline(env);
  const deps = open();
  const { db } = deps;
  const owner = await demoOwner(deps, terminal);
  const { organizationId } = owner;
  const agents = new Map<string, number>();
  for (const { key } of AGENT_SEATS) agents.set(key, (await agentUser(deps, key, organizationId)).id);
  if (await db.project.findFirst({ where: { organizationId, name: PROJECT } })) return terminal.say('Demo data is already there.');

  const lead = agents.get('tech_lead')!;
  await db.$transaction(async (tx) => {
    const project = await tx.project.create({
      data: {
        name: PROJECT,
        description: 'Example project with a few tickets.',
        organizationId,
        ownerId: owner.id,
        members: { create: [owner.id, ...agents.values()].map((userId) => ({ userId })) },
      },
    });
    for (const [order, [title, status, taskType, priority, agent]] of TICKETS.entries()) {
      const name = AGENT_SEATS.find(({ key }) => key === agent)!.name;
      await tx.task.create({
        data: {
          ...{ title, status, taskType, priority, order, organizationId },
          projectId: project.id,
          assigneeId: agents.get(agent),
          createdById: lead,
          comments: { create: { authorId: lead, body: `Ticket assigned to ${name}.` } },
          activities: { create: { actorId: lead, action: 'created', details: { title, status } } },
        },
      });
    }
    await tx.notification.create({
      data: {
        recipientId: owner.id,
        actorId: agents.get('qa'),
        organizationId,
        title: 'Ticket ready for QA: Automated End-to-End Test Suite',
        message: 'The ticket moved to QA.',
        link: `/projects/${project.id}`,
      },
    });
  });
  terminal.say(`Demo workspace "${WORKSPACE}" is ready.`);
}

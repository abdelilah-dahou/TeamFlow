import type { ExecutionContext, Type } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import { AgentsController } from '../agents/agents.controller.js';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard.js';
import { OrganizationsController } from '../organizations/organizations.controller.js';
import { ProjectsController } from '../projects/projects.controller.js';
import { QueuesController } from '../queues/queues.controller.js';
import { CommentsController } from '../tasks/comments.controller.js';
import { TasksController } from '../tasks/tasks.controller.js';
import { fakeLimits } from '../../test/fake-limits.js';
import { UsersController } from '../users/users.controller.js';
import { RequestLimitGuard } from './limit-requests.js';

/** Every route that can start agents, make accounts or make workspaces. */
const ROUTES: [Type, string, number][] = [
  [AgentsController, 'dispatch', 30],
  [AgentsController, 'executeSwarmChain', 30],
  [AgentsController, 'approveRelease', 30],
  [AgentsController, 'ingestRAG', 30],
  [ProjectsController, 'pmGenerateTasks', 30],
  [ProjectsController, 'devopsCreateRepo', 30],
  [QueuesController, 'replayAll', 30],
  [QueuesController, 'replay', 30],
  [QueuesController, 'simulateFailure', 30],
  [CommentsController, 'create', 60],
  [TasksController, 'addComment', 60],
  [UsersController, 'create', 30],
  [OrganizationsController, 'inviteMember', 30],
  [OrganizationsController, 'create', 10],
];

beforeEach(() => vi.stubEnv('JWT_SECRET', 'limits-test-'.repeat(4)));
afterEach(() => vi.unstubAllEnvs());

describe.each(ROUTES)('%o %s', (controller, name, allowed) => {
  const handler = controller.prototype[name];

  it('knows the person before it counts', () => {
    const guards = [controller, handler].flatMap((target) => Reflect.getMetadata(GUARDS_METADATA, target) ?? []);
    expect(guards).toContain(RequestLimitGuard);
    expect(guards.indexOf(JwtAuthGuard)).toBeLessThan(guards.indexOf(RequestLimitGuard));
  });

  it(`lets one person ask ${allowed} times, from whatever address`, async () => {
    const guard = new RequestLimitGuard(new Reflector(), { $queryRaw: fakeLimits().countHit } as any);
    let address = 0;
    const ask = (id: number) =>
      guard.canActivate({
        getHandler: () => handler,
        switchToHttp: () => ({ getRequest: () => ({ ip: `203.0.113.${(address += 1)}`, user: { id } }), getResponse: () => ({ setHeader: vi.fn() }) }),
      } as unknown as ExecutionContext);
    for (let i = 0; i < allowed; i += 1) await ask(7);
    await expect(ask(7)).rejects.toMatchObject({ status: 429 });
    await expect(ask(8)).resolves.toBe(true);
  });
});

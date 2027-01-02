import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { WorkflowModule } from '@workflow/nest';
import { PrismaModule } from './prisma/prisma.module.js';
import { AuthModule } from './auth/auth.module.js';
import { UsersModule } from './users/users.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { TasksModule } from './tasks/tasks.module.js';
import { PulseModule } from './pulse/pulse.module.js';
import { DeploymentsModule } from './deployments/deployments.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { SeoModule } from './seo/seo.module.js';
import { BillingModule } from './billing/billing.module.js';
import { AgentsModule } from './agents/agents.module.js';
import { OrganizationsModule } from './organizations/organizations.module.js';
import { McpModule } from './mcp/mcp.module.js';
import { IntegrationsModule } from './integrations/integrations.module.js';
import { QueuesModule } from './queues/queues.module.js';
import { CustomAgentsModule } from './custom-agents/custom-agents.module.js';
import { ContributionsModule } from './contributions/contributions.module.js';
import { BotRelayModule } from './bot-relay/bot-relay.module.js';
import { PlatformModule } from './platform/platform.module.js';
import { SystemModule } from './system/system.module.js';
import { AppController } from './app.controller.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../.env'],
    }),
    PrismaModule,
    AuthModule,
    UsersModule,
    ProjectsModule,
    TasksModule,
    PulseModule,
    DeploymentsModule,
    NotificationsModule,
    SeoModule,
    BillingModule,
    AgentsModule,
    OrganizationsModule,
    IntegrationsModule,
    QueuesModule,
    McpModule,
    CustomAgentsModule,
    BotRelayModule,
    ContributionsModule,
    PlatformModule,
    SystemModule,
    // Background runs. The routes it adds are private: Vercel signs its calls, and a local API
    // must listen on this computer only.
    WorkflowModule.forRoot({
      dirs: ['src/engine/workflows', 'src/queues/workflows'],
      // "npm run build" makes the bundles; only start:dev and start:debug make them at startup.
      skipBuild: !/^start:(dev|debug)$/.test(process.env.npm_lifecycle_event ?? ''),
      // Our own worker (local, Docker) has to be started and stopped; Vercel runs its own.
      manageWorldLifecycle: Boolean(process.env.WORKFLOW_TARGET_WORLD) && !process.env.VERCEL,
    }),
  ],
  controllers: [AppController],
})
export class AppModule {}

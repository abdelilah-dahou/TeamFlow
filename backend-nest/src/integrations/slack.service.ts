import { HttpException, Injectable } from '@nestjs/common';
import type { SlackIntegration } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { checked, slackSettings } from './settings-input.js';
import { savedWebhook, sendSlackNotification } from './slack-notification.js';
import { lock, unlock } from './stored-secret.js';

/** The Slack channels a workspace gets its messages in. */
@Injectable()
export class SlackService {
  constructor(private prisma: PrismaService) {}

  async read(organizationId: number) {
    return this.show(await this.row(organizationId));
  }

  async connect(organizationId: number, body: unknown) {
    const input = checked(slackSettings, body);
    // The webhook address is locked too: whoever has it can write in the channel.
    const secrets = {
      webhookUrl: lock(input.webhook_url, process.env, { organizationId, field: 'webhook_url' }),
      botToken: lock(input.bot_token, process.env, { organizationId, field: 'bot_token' }),
    };
    const { id } = await this.row(organizationId);
    const saved = await this.prisma.slackIntegration.update({
      where: { id },
      data: {
        ...secrets,
        defaultChannel: input.default_channel,
        devopsChannel: input.devops_channel,
        qaChannel: input.qa_channel,
        seoChannel: input.seo_channel,
        isEnabled: input.is_enabled,
        notifyOnTicketAssigned: input.notify_on_ticket_assigned,
        notifyOnDeployment: input.notify_on_deployment,
        notifyOnQaRejection: input.notify_on_qa_rejection,
        notifyOnSeoDrop: input.notify_on_seo_drop,
        notifyOnAgentResponse: input.notify_on_agent_response,
      },
    });
    return this.show(saved);
  }

  async test(organizationId: number, user: { name?: string; email: string }) {
    const row = await this.row(organizationId);
    if (!savedWebhook(row, process.env)) {
      throw new HttpException({ detail: 'Please configure a valid Slack Webhook URL first.' }, 400);
    }
    const result = await sendSlackNotification({ db: this.prisma, fetch, env: process.env }, organizationId, {
      type: 'test',
      title: 'TeamFlow Slack Integration Verified',
      message: `Test notification triggered by ${user.name || user.email}. Webhook and channel routing are active.`,
      details: {
        environment: 'Production/Staging',
        triggered_by: user.email,
        default_channel: row.defaultChannel,
        devops_channel: row.devopsChannel,
        qa_channel: row.qaChannel,
        seo_channel: row.seoChannel,
      },
      page: '/settings',
    });
    if (!result.ok) throw new HttpException({ ok: false, detail: result.reason }, 502);
    return { ok: true, message: 'Test notification delivered to Slack!' };
  }

  private async row(organizationId: number) {
    await this.prisma.slackIntegration.createMany({ data: { organizationId }, skipDuplicates: true });
    return this.prisma.slackIntegration.findUniqueOrThrow({ where: { organizationId } });
  }

  private show(row: SlackIntegration) {
    return {
      id: row.id,
      organization: row.organizationId,
      webhook_configured: Boolean(savedWebhook(row, process.env)),
      bot_token_configured: Boolean(unlock(row.botToken, process.env, { organizationId: row.organizationId, field: 'bot_token' })),
      default_channel: row.defaultChannel,
      devops_channel: row.devopsChannel,
      qa_channel: row.qaChannel,
      seo_channel: row.seoChannel,
      is_enabled: row.isEnabled,
      notify_on_ticket_assigned: row.notifyOnTicketAssigned,
      notify_on_deployment: row.notifyOnDeployment,
      notify_on_qa_rejection: row.notifyOnQaRejection,
      notify_on_seo_drop: row.notifyOnSeoDrop,
      notify_on_agent_response: row.notifyOnAgentResponse,
      created_at: row.createdAt,
      updated_at: row.updatedAt,
    };
  }
}

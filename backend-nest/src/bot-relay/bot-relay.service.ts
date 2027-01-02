import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { visibleTasks, type WorkspaceUser } from '../common/access.js';
import { isManager } from '../common/workspace.js';
import { TICKET_AGENT, ticketAgent } from '../custom-agents/ticket-agent.js';
import { ticketContentHash } from '../engine/crypto/signatures.js';
import type { EngineDeps } from '../engine/deps.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { botOf, botSeats } from './bots.js';
import { claimHandoff, dropStale, reportHandoff } from './handoffs.js';
import { readRelayId, readReport } from './relay-body.js';
import { relayWorkspace } from './relay-settings.js';
import { sendToBot } from './send-to-bot.js';

@Injectable()
export class BotRelayService {
  constructor(private readonly prisma: PrismaService) {}

  private deps(): EngineDeps {
    return { db: this.prisma, fetch, env: process.env, now: () => new Date() };
  }

  private async visibleTicket(id: number, user: WorkspaceUser) {
    const ticket = await this.prisma.task.findFirst({ where: { id, ...visibleTasks(user) }, include: TICKET_AGENT });
    if (!ticket) throw new NotFoundException(`Task #${id} not found`);
    return ticket;
  }

  /** What a person reads before sending, and the latest handoff. */
  async show(taskId: number, user: WorkspaceUser) {
    const { title, description, assignee, organizationId } = await this.visibleTicket(taskId, user);
    const enabled = organizationId !== null && relayWorkspace(process.env) === organizationId;
    // Also while the relay is off: a ticket that still waits then would seem to wait for ever.
    if (organizationId !== null) await dropStale(this.deps(), organizationId);
    const bot = assignee?.customAgent ? botOf(assignee.agentKey) : null;
    const maySend = enabled && isManager(user);
    const handoff = await this.prisma.botHandoff.findFirst({
      where: { taskId }, orderBy: { id: 'desc' }, include: { agent: { include: { user: true } } },
    });
    return {
      can_send: maySend && bot !== null,
      bot,
      // Whom the ticket could be assigned to, to send it then. Empty where the relay is off.
      bots: maySend
        ? await this.prisma.user.findMany({ where: botSeats(organizationId), select: { id: true, name: true }, orderBy: { name: 'asc' } })
        : [],
      content_hash: ticketContentHash(title, description),
      ticket: { title, description },
      handoff: handoff && {
        agent_name: handoff.agent.user.name,
        status: handoff.status,
        error: handoff.error,
        created_at: handoff.createdAt.toISOString(),
      },
    };
  }

  async send(taskId: number, body: Record<string, unknown> | undefined, user: WorkspaceUser) {
    const ticket = await this.visibleTicket(taskId, user);
    // The bots can act on a real computer, so this is stricter than running an agent here.
    if (!isManager(user)) {
      throw new ForbiddenException({ detail: 'Only a workspace owner or admin can send tickets to bots.' });
    }
    const agent = ticketAgent(ticket);
    if (!agent || !ticket.organizationId) {
      throw new BadRequestException({ detail: 'Assign the ticket to a custom AI agent first.' });
    }
    const confirmedHash = body?.content_hash;
    if (typeof confirmedHash !== 'string' || !/^[0-9a-f]{64}$/.test(confirmedHash)) {
      throw new BadRequestException({ content_hash: ['Confirm the ticket text before sending it to a bot.'] });
    }
    await sendToBot(this.deps(), {
      taskId, organizationId: ticket.organizationId, agent, senderId: user.id, confirmedHash, confirmedBot: body?.bot,
    });
    return this.show(taskId, user);
  }

  async claim(organizationId: number, body: Record<string, unknown> = {}) {
    const handoff = await claimHandoff(this.deps(), organizationId, readRelayId(body));
    if (!handoff) return { handoff: null };
    const { key, taskId, bot, title, description } = handoff;
    return { handoff: { key, ticket: taskId, bot, title, description } };
  }

  async report(organizationId: number, key: string, body: Record<string, unknown> = {}) {
    const { relayId, report } = readReport(body);
    await reportHandoff(this.deps(), { organizationId, relayId, key }, report);
    return { ok: true };
  }
}

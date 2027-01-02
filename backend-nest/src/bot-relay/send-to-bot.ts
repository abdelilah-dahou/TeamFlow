import { BadRequestException, ConflictException, HttpException } from '@nestjs/common';
import type { TicketAgent } from '../custom-agents/ticket-agent.js';
import { sameText, ticketContentHash } from '../engine/crypto/signatures.js';
import { inTransaction, type EngineDeps } from '../engine/deps.js';
import { recordAgentEvent } from '../engine/events/agent-events.js';
import { containsSecret } from '../engine/safety/secret-scan.js';
import { botOf } from './bots.js';
import { dropStale, HOUR_MS, inWorkspace } from './handoffs.js';
import { knownSecrets, relayWorkspace } from './relay-settings.js';

const MAX_SENDS_PER_HOUR = 10;

const refusal = (detail: string) => new BadRequestException({ detail });

/**
 * Queues one ticket for the relay. The caller has checked who is asking; `confirmedHash` is the
 * fingerprint of the text that person read, and `confirmedBot` the bot they saw, which the web app always sends.
 */
export async function sendToBot(
  deps: EngineDeps,
  request: { taskId: number; organizationId: number; agent: TicketAgent; senderId: number; confirmedHash: string; confirmedBot?: unknown },
): Promise<void> {
  const { taskId, organizationId, agent, senderId, confirmedHash, confirmedBot = null } = request;
  if (relayWorkspace(deps.env) !== organizationId) {
    throw new HttpException({ detail: 'Sending tickets to bots is not set up.' }, 503);
  }
  const bot = botOf(agent.user.agentKey);
  if (!bot) throw refusal(`${agent.user.name} is not one of the relay's bots.`);
  await dropStale(deps, organizationId);
  const lastHour = { gt: new Date(deps.now().getTime() - HOUR_MS) };

  await inTransaction(deps, async (tx) => {
    // One at a time per workspace, so that many sends at the same moment cannot all find the last place free.
    await tx.db.$executeRaw`SELECT id FROM organizations_organization WHERE id = ${organizationId} FOR NO KEY UPDATE`;
    if ((await tx.db.botHandoff.count({ where: { ...inWorkspace(organizationId), createdAt: lastHour } })) >= MAX_SENDS_PER_HOUR) {
      throw refusal(`Only ${MAX_SENDS_PER_HOUR} tickets an hour can go to bots. Try again later.`);
    }
    // Locked, so the text that is checked is the text that is sent.
    await tx.db.$queryRaw`SELECT id FROM tasks_task WHERE id = ${taskId} FOR UPDATE`;
    const { title, description, assigneeId } = await tx.db.task.findUniqueOrThrow({ where: { id: taskId } });
    // Every member of the project can assign it to another bot, and the bots may do different things on that computer.
    if (assigneeId !== agent.userId || (confirmedBot !== null && confirmedBot !== bot)) {
      throw new ConflictException({ detail: 'The ticket was assigned to somebody else after you opened it. Look at it again before sending.' });
    }
    if (!sameText(ticketContentHash(title, description), confirmedHash)) {
      throw new ConflictException({ detail: 'The ticket changed after you opened it. Read it again before sending.' });
    }
    if (containsSecret(`${title}\n${description}`, knownSecrets(deps.env))) {
      throw refusal('This ticket seems to contain a password or key. Remove it before sending.');
    }
    const handoff = await tx.db.botHandoff.create({
      data: { taskId, agentId: agent.id, sentById: senderId, bot, title, description, createdAt: deps.now() },
    });
    await tx.db.taskActivity.create({ data: { taskId, actorId: senderId, action: 'sent_to_bot', details: { bot } } });
    await recordAgentEvent(tx, {
      taskId,
      sessionId: `bot-handoff-${handoff.id}`,
      type: 'handoff',
      message: `The ticket is queued for the bot ${agent.user.name}.`,
    });
  }).catch((error) => {
    // The database allows one open handoff per ticket.
    if (error.code === 'P2002') throw refusal('This ticket is already with a bot.');
    throw error;
  });
}

import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { MANAGER_ROLES } from '../common/workspace.js';
import { inTransaction, type EngineDeps } from '../engine/deps.js';
import { recordInTransaction } from '../engine/contributions/record.js';
import { commentOn } from '../engine/contributions/ticket-work.js';
import { handOverForReview } from '../engine/custom-agent/hand-over.js';
import { recordAgentEvent } from '../engine/events/agent-events.js';
import { removeSecrets } from '../engine/safety/secret-scan.js';
import { cut, stripCardMarkers } from '../engine/safety/text-safety.js';
import type { Prisma } from '../generated/prisma/client.js';
import { knownSecrets } from './relay-settings.js';

/**
 * Tickets on their way to a bot on someone's computer, and the answers. TeamFlow never contacts
 * that computer: a small relay there asks for tickets and reports back (docs/BOT_RELAY.md).
 *
 * - A ticket nobody fetched within an hour is dropped, so an old click never wakes a bot later.
 * - An answer becomes a comment. It can move the ticket to review, never further.
 */

export const HOUR_MS = 60 * 60 * 1000;
const ANSWER_MS = 24 * HOUR_MS;
const LATE_ANSWER_MS = 7 * ANSWER_MS;
const MAX_REPLIES = 5;
const MAX_REPLY = 20_000;
const MAX_ERROR = 300;

const QUEUED_TIMEOUT = 'The relay did not fetch the ticket within an hour. Is it running?';
const NO_LONGER_ALLOWED = 'The ticket was held back: the bot was turned off, or whoever sent it may no longer send tickets to bots.';
const DELIVERING_TIMEOUT = "The relay took the ticket but never confirmed it. Look at the bot's chats before sending again.";

export const inWorkspace = (organizationId: number) => ({ task: { organizationId } });

/** The bot's seat is still on, and whoever sent the ticket may still do so. Up to an hour lies between sending and fetching. */
const stillAllowed = (organizationId: number): Prisma.BotHandoffWhereInput => ({
  agent: { user: { isActive: true } },
  sentBy: {
    isActive: true,
    OR: [
      { isStaff: true },
      { isSuperuser: true },
      { memberships: { some: { organizationId, status: 'active', role: { in: [...MANAGER_ROLES] } } } },
    ],
  },
});

/** Ends handoffs that may not go out any more, and those nobody fetched, confirmed or answered in time. */
export async function dropStale(deps: EngineDeps, organizationId: number): Promise<void> {
  const { botHandoff } = deps.db;
  const before = (ms: number) => ({ lt: new Date(deps.now().getTime() - ms) });
  const mine = inWorkspace(organizationId);
  await botHandoff.updateMany({
    where: { ...mine, status: 'queued', createdAt: before(HOUR_MS) },
    data: { status: 'failed', error: QUEUED_TIMEOUT },
  });
  await botHandoff.updateMany({
    where: { ...mine, status: 'queued', NOT: stillAllowed(organizationId) },
    data: { status: 'failed', error: NO_LONGER_ALLOWED },
  });
  await botHandoff.updateMany({
    where: { ...mine, status: 'delivering', OR: [{ claimedAt: before(HOUR_MS) }, { claimedAt: null, createdAt: before(HOUR_MS) }] },
    data: { status: 'failed', error: DELIVERING_TIMEOUT },
  });
  await botHandoff.updateMany({
    where: { ...mine, status: 'waiting', createdAt: before(ANSWER_MS) },
    data: { status: 'expired' },
  });
}

/**
 * Gives the relay the oldest ticket to deliver. A ticket the same relay took but never confirmed
 * comes back, because the reply may have been lost; the relay recognizes its key. Another relay
 * never gets it, so no bot is asked twice.
 */
export async function claimHandoff(deps: EngineDeps, organizationId: number, relayId: string) {
  await dropStale(deps, organizationId);
  return inTransaction(deps, async ({ db, now }) => {
    // One claim at a time per workspace, so two relays cannot take the same ticket.
    await db.$executeRaw`SELECT id FROM organizations_organization WHERE id = ${organizationId} FOR NO KEY UPDATE`;
    const mine = inWorkspace(organizationId);
    const orderBy = { id: 'asc' } as const;
    const taken = await db.botHandoff.findFirst({ where: { ...mine, status: 'delivering', relayId }, orderBy });
    if (taken) return taken;
    const next = await db.botHandoff.findFirst({ where: { ...mine, status: 'queued' }, orderBy });
    if (!next) return null;
    return db.botHandoff.update({ where: { id: next.id }, data: { status: 'delivering', relayId, claimedAt: now() } });
  });
}

const WITH_AGENT = { agent: { include: { user: true } }, task: { select: { id: true, title: true, projectId: true } } } satisfies Prisma.BotHandoffInclude;
type Handoff = Prisma.BotHandoffGetPayload<{ include: typeof WITH_AGENT }>;

export type RelayReport =
  | { result: 'sent' }
  | { result: 'failed'; error: string }
  | { result: 'answered'; messageId: string; body: string };

/** What the relay says about a ticket it took. The same report twice changes nothing. */
export async function reportHandoff(
  deps: EngineDeps,
  from: { organizationId: number; relayId: string; key: string },
  report: RelayReport,
): Promise<void> {
  const { organizationId, relayId, key } = from;
  const tooOld = new Date(deps.now().getTime() - LATE_ANSWER_MS);
  await inTransaction(deps, async (tx) => {
    await tx.db.$queryRaw`SELECT id FROM agents_bothandoff WHERE key = ${key}::uuid FOR UPDATE`;
    const handoff = await tx.db.botHandoff.findFirst({
      where: { ...inWorkspace(organizationId), key, relayId, createdAt: { gt: tooOld }, status: { not: 'queued' } },
      include: WITH_AGENT,
    });
    if (!handoff) throw new NotFoundException({ detail: 'This relay has no such ticket.' });
    if (report.result === 'sent') await confirmSent(tx, handoff);
    else if (report.result === 'failed') await noteFailure(tx, handoff, report.error);
    else await addAnswer(tx, handoff, organizationId, report);
  });
}

const conflict = (detail: string) => new ConflictException({ detail });

function emit(deps: EngineDeps, { id, taskId }: Handoff, type: 'handoff' | 'failed' | 'completed', message: string, senderKey?: string) {
  return recordAgentEvent(deps, { taskId, sessionId: `bot-handoff-${id}`, type, message, senderKey });
}

async function confirmSent(deps: EngineDeps, handoff: Handoff) {
  const { id, status, error, agent } = handoff;
  if (status === 'waiting' || status === 'answered') return;
  // A confirmation after the time limit still counts: the bot has the ticket.
  if (status !== 'delivering' && error !== DELIVERING_TIMEOUT) throw conflict('This handoff can no longer be confirmed.');
  try {
    await deps.db.botHandoff.update({ where: { id }, data: { status: 'waiting', error: '' } });
  } catch (problem) {
    if ((problem as { code?: string }).code !== 'P2002') throw problem;
    throw conflict('Another active handoff already exists for this ticket.');
  }
  await emit(deps, handoff, 'handoff', `The ticket reached ${agent.user.name}. The answer will be a comment.`);
}

async function noteFailure(deps: EngineDeps, handoff: Handoff, reason: string) {
  if (handoff.status === 'failed') return;
  if (handoff.status !== 'delivering') throw conflict('This handoff can no longer be marked failed.');
  const error = cut(removeSecrets(reason, knownSecrets(deps.env)), MAX_ERROR);
  await deps.db.botHandoff.update({ where: { id: handoff.id }, data: { status: 'failed', error } });
  await emit(deps, handoff, 'failed', `The ticket did not reach ${handoff.agent.user.name}: ${error}`);
}

/** Copies one reply to the ticket. A sixth reply changes nothing. */
async function addAnswer(deps: EngineDeps, handoff: Handoff, organizationId: number, { messageId, body }: { messageId: string; body: string }) {
  const { id, taskId, agent } = handoff;
  const replyIds = handoff.replyIds as string[];
  if (replyIds.includes(messageId) || replyIds.length >= MAX_REPLIES) return;
  const answer = cut(removeSecrets(stripCardMarkers(body.trim()), knownSecrets(deps.env)), MAX_REPLY).trim();
  if (!answer) throw new BadRequestException({ detail: 'The reply had no text left after cleaning.' });
  await deps.db.botHandoff.update({
    where: { id }, data: { replyIds: [...replyIds, messageId], status: 'answered', error: '' },
  });
  const comment = await deps.db.comment.create({ data: { taskId, authorId: agent.userId, body: answer } });
  await recordInTransaction(deps, commentOn({ ...handoff.task, organizationId }, agent.userId, comment.id));
  await handOverForReview(deps, taskId, agent.userId);
  const { name, agentKey } = agent.user;
  await emit(deps, handoff, 'completed', `${name} answered. The answer is in the ticket's comments.`, agentKey);
}

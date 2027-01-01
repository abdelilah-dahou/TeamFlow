import type { VerificationResult } from '../verification/result.js';
import type { NewContribution, Work } from './record.js';

interface Ticket {
  id: number;
  title: string;
  projectId: number;
}

/** An answer of an agent that is now a comment on the ticket. */
export const commentOn = (ticket: Ticket & { organizationId: number }, agentId: number, commentId: number): NewContribution => ({
  organizationId: ticket.organizationId,
  projectId: ticket.projectId,
  taskId: ticket.id,
  agentId,
  kind: 'comment',
  sourceKey: `comment:${commentId}`,
  title: `Answered on ticket #${ticket.id}: ${ticket.title}`,
});

/**
 * Tests of the project that really ran, passed or failed. Not a look at the files only, and not
 * a result that stayed open. One per commit: testing the same commit again uses the same test run.
 */
export function testedWork(ticket: Ticket, sha: string | undefined, result: VerificationResult): Work | undefined {
  if (result.executor !== 'github_actions' || result.status === 'unverified' || !sha) return undefined;
  return {
    kind: 'review',
    sourceKey: `review:${ticket.projectId}:${sha}`,
    title: `Tests ${result.status} for ticket #${ticket.id}: ${ticket.title}`,
    url: result.detailsUrl,
  };
}

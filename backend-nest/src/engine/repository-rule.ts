export type RunKind = 'graph' | 'chain' | 'custom' | 'prompt' | 'release';

export const NO_REPOSITORY = 'Connect or create a GitHub repository for this project first.';

/** The parts of a ticket the rule needs; use with Prisma's `include`. */
export const REPOSITORY_RULE_FIELDS = {
  project: { select: { githubRepo: true } },
  assignee: { select: { customAgent: { select: { canWriteCode: true } } } },
} as const;

export interface TicketForRun {
  project?: { githubRepo: string } | null;
  assignee?: { customAgent?: { canWriteCode: boolean } | null } | null;
}

/** A ticket assigned to a custom agent is that agent's; every other one goes to the graph. */
export function dispatchKind(ticket: TicketForRun): RunKind {
  return ticket.assignee?.customAgent ? 'custom' : 'graph';
}

/**
 * Agents that write code work only in projects linked to GitHub, the only place their code is
 * kept. Text-only custom agents and answers to comments work in any project.
 */
export function lacksRepository(kind: RunKind, ticket: TicketForRun): boolean {
  const writesCode = kind === 'custom' ? Boolean(ticket.assignee?.customAgent?.canWriteCode) : kind !== 'prompt';
  return writesCode && !ticket.project?.githubRepo.trim();
}

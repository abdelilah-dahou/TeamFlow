import type { EngineDeps } from '../deps.js';
import { logError } from '../safety/log-error.js';
import { sanitizeSensitiveData } from '../safety/secret-scan.js';
import { cut, withoutNul } from '../safety/text-safety.js';

/**
 * The work an AI agent finished, for its calendar. It is written where the work succeeded, and
 * counted once however often a step runs. Nothing that goes wrong here may stop or repeat an
 * agent run: it is logged, and the run goes on without this line in the calendar.
 */

type ContributionKind = 'commit' | 'pull_request' | 'review' | 'comment' | 'ticket_completed' | 'deployment';

/** The work itself. Whose it was and where is added by the code that writes it. */
export interface Work {
  kind: ContributionKind;
  /** Names the work, and is the same when the step runs again. Unique in the workspace. */
  sourceKey: string;
  title: string;
  /** Its page on GitHub, if it has one. */
  url?: string;
  /** When it was finished; now when left out. */
  at?: Date;
}

interface Place {
  organizationId: number;
  projectId: number;
  taskId?: number | null;
}

export type NewContribution = Work & Place & { agentId: number };

/** All that is needed here, so that services can use it too. */
type Deps = Pick<EngineDeps, 'db' | 'env' | 'now'>;

const LONGEST_TITLE = 255;
const LONGEST_URL = 500;

async function insert(deps: Deps, found: NewContribution[]): Promise<void> {
  if (!found.length) return;
  const data = found.map(({ at, title, url = '', taskId = null, ...rest }) => ({
    ...rest,
    taskId,
    title: cut(withoutNul(sanitizeSensitiveData(title, deps.env)), LONGEST_TITLE),
    // Half an address leads nowhere.
    url: url.length > LONGEST_URL ? '' : url,
    occurredAt: at ?? deps.now(),
  }));
  await deps.db.contribution.createMany({ data, skipDuplicates: true });
}

const report = (error: unknown, { env }: Deps) => logError('A contribution of an agent was not recorded.', error, env);

/** For work outside a transaction, such as a commit GitHub has accepted. Never throws. */
export async function recordContribution(deps: Deps, contribution: NewContribution): Promise<void> {
  try {
    await insert(deps, [contribution]);
  } catch (error) {
    report(error, deps);
  }
}

/**
 * For `deps` of a transaction that is open. PostgreSQL gives up a whole transaction after one
 * failed statement, so the savepoint is what keeps the rest of it.
 */
async function aside(deps: Deps, work: () => Promise<void>): Promise<void> {
  await deps.db.$executeRaw`SAVEPOINT contribution`;
  try {
    await work();
  } catch (error) {
    // When this fails too, the transaction is lost, and its owner has to know.
    await deps.db.$executeRaw`ROLLBACK TO SAVEPOINT contribution`;
    report(error, deps);
  }
}

type Found = NewContribution | null;

/**
 * The same as recordContribution, inside a transaction: written with the work, or not at all.
 * A function may look up what is needed first; null means that nobody's work is to be recorded.
 */
export function recordInTransaction(deps: Deps, contribution: NewContribution | (() => Promise<Found>)): Promise<void> {
  return aside(deps, async () => {
    const found = typeof contribution === 'function' ? await contribution() : contribution;
    if (found) await insert(deps, [found]);
  });
}

interface ClosedTicket {
  id: number;
  title: string;
  projectId: number;
  organizationId: number | null;
}

/** Every agent that did something for the ticket, once per agent, also when it is closed again later. */
async function creditAgents(deps: Deps, { id: taskId, title, projectId, organizationId }: ClosedTicket): Promise<void> {
  if (!organizationId) return;
  const work = await deps.db.contribution.findMany({
    where: { organizationId, taskId, kind: { not: 'ticket_completed' } },
    select: { agentId: true },
  });
  const agents = [...new Set(work.map(({ agentId }) => agentId))];
  await insert(deps, agents.map((agentId) => ({
    organizationId, projectId, taskId, agentId,
    kind: 'ticket_completed',
    sourceKey: `done:${taskId}:${agentId}`,
    title: `Completed ticket #${taskId}: ${title}`,
  })));
}

/** A person closed the ticket. Never throws. */
export async function recordTicketDone(deps: Deps, ticket: ClosedTicket): Promise<void> {
  try {
    await creditAgents(deps, ticket);
  } catch (error) {
    report(error, deps);
  }
}

/** An agent closed the ticket in the transaction that is open. Its own work has to be recorded before. */
export function recordTicketDoneInTransaction(deps: Deps, ticket: ClosedTicket): Promise<void> {
  return aside(deps, () => creditAgents(deps, ticket));
}

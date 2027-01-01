import { Prisma } from '../generated/prisma/client.js';
import type { ContributionsQuery, ItemsQuery } from './contributions-query.js';
import type { DayCount } from './days.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** What one person may see: only these projects, and only in this workspace. */
export interface Scope {
  organizationId: number;
  projectIds: number[];
}

export type AgentDayCount = DayCount & { agentId: number; last: Date };
export interface Item {
  id: number;
  kind: string;
  title: string;
  url: string;
  occurredAt: Date;
  projectId: number;
  projectName: string;
  taskId: number | null;
}

/** The day a piece of work falls on where the reader is, also in the weeks when clocks change. */
const dayIn = (tz: string) => Prisma.sql`(c.occurred_at AT TIME ZONE ${tz}::text)::date`;

/** The moments are only there for the index: a day more on each side, more than any time zone differs. */
function visible({ organizationId, projectIds }: Scope, { from, to, tz, kind }: ContributionsQuery): Prisma.Sql {
  const after = new Date(Date.parse(from) - DAY_MS);
  const before = new Date(Date.parse(to) + 2 * DAY_MS);
  return Prisma.sql`c.organization_id = ${organizationId} AND c.project_id = ANY(${projectIds}::int[])
    AND c.occurred_at >= ${after} AND c.occurred_at < ${before}
    AND ${dayIn(tz)} BETWEEN ${from}::date AND ${to}::date
    ${kind ? Prisma.sql`AND c.kind = ${kind}` : Prisma.empty}`;
}

/** How much each agent did, by kind and day. */
export const countsByAgent = (scope: Scope, query: ContributionsQuery, agentId?: number) => Prisma.sql`
  SELECT "agentId", kind, to_char(day, 'YYYY-MM-DD') AS day, count(*)::int AS count, max(at) AS last
  FROM (
    SELECT c.agent_user_id AS "agentId", c.kind, c.occurred_at AS at, ${dayIn(query.tz)} AS day
    FROM agents_contribution c
    WHERE ${visible(scope, query)} ${agentId ? Prisma.sql`AND c.agent_user_id = ${agentId}` : Prisma.empty}
  ) work
  GROUP BY "agentId", kind, day`;

/** The same for the workspace. A ticket that several agents worked on is one ticket, on the day it was first done. */
export const countsOfWorkspace = (scope: Scope, query: ContributionsQuery) => Prisma.sql`
  SELECT kind, to_char(day, 'YYYY-MM-DD') AS day, count(*)::int AS count
  FROM (
    SELECT c.kind, min(${dayIn(query.tz)}) AS day
    FROM agents_contribution c
    WHERE ${visible(scope, query)}
    GROUP BY c.kind, CASE WHEN c.kind = 'ticket_completed' THEN split_part(c.source_key, ':', 2) ELSE c.source_key END
  ) work
  GROUP BY kind, day`;

/** One more than asked for, which tells whether there is another page. */
export function itemsOf(scope: Scope, query: ContributionsQuery, agentId: number, { date, cursor, limit }: ItemsQuery) {
  const onDay = date ? Prisma.sql`AND ${dayIn(query.tz)} = ${date}::date` : Prisma.empty;
  const afterCursor = cursor ? Prisma.sql`AND (c.occurred_at, c.id) < (${cursor.at}, ${cursor.id})` : Prisma.empty;
  return Prisma.sql`
    SELECT c.id, c.kind, c.title, c.url, c.occurred_at AS "occurredAt",
      c.project_id AS "projectId", p.name AS "projectName", c.task_id AS "taskId"
    FROM agents_contribution c JOIN projects_project p ON p.id = c.project_id
    WHERE ${visible(scope, query)} AND c.agent_user_id = ${agentId} ${onDay} ${afterCursor}
    ORDER BY c.occurred_at DESC, c.id DESC
    LIMIT ${limit + 1}`;
}

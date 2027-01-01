import { Injectable, NotFoundException } from '@nestjs/common';
import { isPrivileged, requireOrganization, visibleProjects, type WorkspaceUser } from '../common/access.js';
import { AGENT_SEATS } from '../engine/registry/seats.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { countsByAgent, countsOfWorkspace, itemsOf, type AgentDayCount, type Item, type Scope } from './contributions.sql.js';
import { readItemsQuery, readQuery, unknownTimeZone, writeCursor, type ContributionsQuery, type RawQuery } from './contributions-query.js';
import { addDays, summarize, type DayCount } from './days.js';

/** The small calendar on an agent's card: twelve weeks. */
const RECENT_DAYS = 84;

/** An agent of the workspace. A built-in one has no account until its first work. */
interface Agent {
  key: string;
  userId: number | null;
  name: string;
  role: string;
  title: string;
  isCustom: boolean;
  isActive: boolean;
}

const mapAgent = ({ key, userId, name, role, title, isCustom, isActive }: Agent) => ({
  agent_key: key, user_id: userId, name, role, title, is_custom: isCustom, is_active: isActive,
});

const rangeOf = ({ from, to, tz }: ContributionsQuery) => ({ from, to, tz });

/** What the AI agents of a workspace finished. People see only what belongs to projects they may open. */
@Injectable()
export class ContributionsService {
  constructor(private prisma: PrismaService) {}

  private async scopeOf(user: WorkspaceUser, projectId: number | undefined): Promise<Scope> {
    const projects = await this.prisma.project.findMany({
      where: { ...visibleProjects(user), ...(projectId && { id: projectId }) },
      select: { id: true },
    });
    if (projectId && !projects.length) throw new NotFoundException({ detail: 'Project not found.' });
    return { organizationId: requireOrganization(user), projectIds: projects.map(({ id }) => id) };
  }

  private async agentsOf(user: WorkspaceUser): Promise<Agent[]> {
    const accounts = await this.prisma.user.findMany({
      where: { organizationId: requireOrganization(user), agentKey: { not: '' } },
      select: { id: true, agentKey: true, name: true, role: true, isActive: true, customAgent: { select: { title: true } } },
      orderBy: { id: 'asc' },
    });
    const builtIn = AGENT_SEATS.map(({ key, name, role, title }): Agent => {
      const account = accounts.find(({ agentKey }) => agentKey === key);
      return { key, userId: account?.id ?? null, name: account?.name ?? name, role, title, isCustom: false, isActive: account?.isActive ?? true };
    });
    const custom = accounts.filter(({ agentKey }) => !AGENT_SEATS.some(({ key }) => key === agentKey)).map((account): Agent => ({
      key: account.agentKey,
      userId: account.id,
      name: account.name,
      role: account.role,
      // What an agent of the workspace is set up for is shown to the people who set it up.
      title: isPrivileged(user) ? (account.customAgent?.title ?? '') : '',
      isCustom: true,
      isActive: account.isActive,
    }));
    return [...builtIn, ...custom];
  }

  /** Node and PostgreSQL have their own lists of time zones. */
  private async ask<T>(query: Prisma.Sql): Promise<T[]> {
    try {
      return await this.prisma.$queryRaw<T[]>(query);
    } catch (error) {
      if (/time zone ".*" not recognized/.test(String(error))) throw unknownTimeZone();
      throw error;
    }
  }

  async overview(user: WorkspaceUser, raw: RawQuery) {
    const query = readQuery(raw, new Date());
    const scope = await this.scopeOf(user, query.projectId);
    const [agents, byAgent, ofWorkspace] = await Promise.all([
      this.agentsOf(user),
      this.ask<AgentDayCount>(countsByAgent(scope, query)),
      this.ask<DayCount>(countsOfWorkspace(scope, query)),
    ]);
    const workspace = summarize(ofWorkspace, query.today, query);
    // Of a year that goes on, the days until today.
    const recentFrom = addDays(query.to < query.today ? query.to : query.today, 1 - RECENT_DAYS);
    const cards = agents.map((agent) => {
      const own = byAgent.filter(({ agentId }) => agentId === agent.userId);
      const { days, ...figures } = summarize(own, query.today, query);
      const last = Math.max(...own.map((row) => row.last.getTime()));
      return {
        ...mapAgent(agent),
        ...figures,
        last_active_at: own.length ? new Date(last).toISOString() : null,
        recent_days: days.filter(({ date }) => date >= recentFrom),
      };
    });
    return {
      range: rangeOf(query),
      totals: {
        contributions: workspace.total,
        active_agents: cards.filter(({ total }) => total > 0).length,
        by_kind: workspace.by_kind,
      },
      days: workspace.days,
      agents: cards.sort((a, b) => b.total - a.total),
    };
  }

  async ofAgent(user: WorkspaceUser, agentKey: string, raw: RawQuery) {
    const query = readQuery(raw, new Date());
    const items = readItemsQuery(raw);
    const agent = (await this.agentsOf(user)).find(({ key }) => key === agentKey);
    if (!agent) throw new NotFoundException({ detail: 'Agent not found.' });
    const scope = await this.scopeOf(user, query.projectId);
    const { userId } = agent;
    const [counts, found] = userId
      ? await Promise.all([this.ask<AgentDayCount>(countsByAgent(scope, query, userId)), this.ask<Item>(itemsOf(scope, query, userId, items))])
      : [[], []];
    const { days, ...summary } = summarize(counts, query.today, query);
    const page = found.slice(0, items.limit);
    const last = page.at(-1);
    return {
      agent: mapAgent(agent),
      range: rangeOf(query),
      summary,
      days,
      items: page.map(({ id, kind, title, url, occurredAt, projectId, projectName, taskId }) => ({
        id, kind, title, url, occurred_at: occurredAt.toISOString(), project_id: projectId, project_name: projectName, task_id: taskId,
      })),
      next_cursor: last && found.length > page.length ? writeCursor({ at: last.occurredAt, id: last.id }) : null,
    };
  }
}

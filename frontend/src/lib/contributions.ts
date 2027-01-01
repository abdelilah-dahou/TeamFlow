import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { apiFetch } from "./api";
import type { Role } from "./types";

export type ContributionKind = "commit" | "pull_request" | "review" | "comment" | "ticket_completed" | "deployment";

export interface ContributionDay {
  date: string;
  count: number;
  /** 0 to 4. */
  level: number;
}

export interface ContributingAgent {
  agent_key: string;
  /** Null until a built-in agent's first work. */
  user_id: number | null;
  name: string;
  role: Role;
  title: string;
  is_custom: boolean;
  is_active: boolean;
}

interface Summary {
  total: number;
  by_kind: Record<ContributionKind, number>;
  active_days: number;
  longest_streak: number;
  /** Null for a period without today. */
  current_streak: number | null;
}

interface Range {
  from: string;
  to: string;
  tz: string;
}

export type AgentCard = ContributingAgent & Summary & { last_active_at: string | null; recent_days: ContributionDay[] };

export interface ContributionsOverview {
  range: Range;
  totals: { contributions: number; active_agents: number; by_kind: Record<ContributionKind, number> };
  days: ContributionDay[];
  agents: AgentCard[];
}

export interface ContributionItem {
  id: number;
  kind: ContributionKind;
  title: string;
  url: string;
  occurred_at: string;
  project_id: number;
  project_name: string;
  task_id: number | null;
}

export interface AgentContributions {
  agent: ContributingAgent;
  range: Range;
  summary: Summary;
  days: ContributionDay[];
  items: ContributionItem[];
  next_cursor: string | null;
}

export interface ContributionFilters {
  /** A calendar year, or "" for the last twelve months. */
  year: string;
  project: string;
  kind: ContributionKind | "";
}

export const NO_FILTERS: ContributionFilters = { year: "", project: "", kind: "" };

/** The year this calendar came to TeamFlow. */
const FIRST_YEAR = 2026;

export function yearsToShow(now = new Date()): string[] {
  const years = [];
  for (let year = now.getFullYear(); year >= FIRST_YEAR; year -= 1) years.push(String(year));
  return years;
}

/** The query of both routes: days begin at midnight where the reader is. */
export function contributionsQuery(filters: ContributionFilters, more: Record<string, string | null> = {}): string {
  const { year, project, kind } = filters;
  const wanted = {
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    from: year && `${year}-01-01`,
    to: year && `${year}-12-31`,
    project,
    kind,
    ...more,
  };
  const given = Object.entries(wanted).filter((entry): entry is [string, string] => Boolean(entry[1]));
  return new URLSearchParams(given).toString();
}

export function useContributionsOverview(filters: ContributionFilters) {
  return useQuery({
    queryKey: ["contributions", filters],
    queryFn: () => apiFetch<ContributionsOverview>(`/agents/contributions/?${contributionsQuery(filters)}`),
    placeholderData: keepPreviousData,
  });
}

/** The calendar of one agent, and the pages of its list; `date` narrows only the list. */
export function useAgentContributions(agentKey: string, filters: ContributionFilters, date: string | null) {
  return useInfiniteQuery({
    queryKey: ["contributions", agentKey, filters, date],
    queryFn: ({ pageParam }) =>
      apiFetch<AgentContributions>(
        `/agents/${encodeURIComponent(agentKey)}/contributions/?${contributionsQuery(filters, { date, cursor: pageParam })}`
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    placeholderData: keepPreviousData,
  });
}

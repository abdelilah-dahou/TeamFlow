import Link from "next/link";
import { addDays, earlier, today } from "@/lib/calendar-days";
import type { AgentCard as Agent } from "@/lib/contributions";
import { Avatar, roleLabel, StatusDot } from "@/lib/ui";
import { ActivitySquare } from "./activity-square";
import { contributions, KIND_KEYS, KINDS } from "./kinds";

const RECENT_DAYS = 84;

export function AgentBadges({ agent }: { agent: Pick<Agent, "is_custom" | "is_active"> }) {
  return (
    <>
      <span className="text-caption text-ink-muted">{agent.is_custom ? "Custom" : "Built in"}</span>
      {!agent.is_active && <StatusDot dot="bg-line-strong">Turned off</StatusDot>}
    </>
  );
}

/** Twelve weeks, one column each, up to the last day shown. */
function RecentWeeks({ agent, to }: { agent: Agent; to: string }) {
  const first = addDays(earlier(to, today()), 1 - RECENT_DAYS);
  const levels = new Map(agent.recent_days.map(({ date, level }) => [date, level]));
  const total = agent.recent_days.reduce((sum, { count }) => sum + count, 0);
  return (
    <div role="img" aria-label={`${contributions(total)} in 12 weeks`} className="grid w-max grid-flow-col grid-rows-7 gap-0.5">
      {Array.from({ length: RECENT_DAYS }, (_, i) => addDays(first, i)).map((day) => (
        <ActivitySquare key={day} level={levels.get(day) ?? 0} className="size-2.5" />
      ))}
    </div>
  );
}

export function AgentCard({ agent, to }: { agent: Agent; to: string }) {
  const kinds = KIND_KEYS.filter((kind) => agent.by_kind[kind] > 0);
  return (
    <li className="relative flex flex-col gap-4 rounded-card border border-line bg-surface p-5 transition-colors hover:border-line-strong">
      <div className="flex items-start gap-3">
        <Avatar name={agent.name} size={36} isAi />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold">
            <Link
              href={`/agents/${encodeURIComponent(agent.agent_key)}`}
              className="rounded-card after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-focus"
            >
              {agent.name}
            </Link>
          </h3>
          <p className="text-xs text-ink-muted">{(agent.is_custom && agent.title) || roleLabel(agent.role, true)}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <AgentBadges agent={agent} />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="type-numeric text-ink">{agent.total}</div>
          <div className="text-caption text-ink-muted">{agent.total === 1 ? "contribution" : "contributions"}</div>
        </div>
        <RecentWeeks agent={agent} to={to} />
      </div>
      {kinds.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line pt-3 text-caption text-ink-muted">
          {kinds.map((kind) => {
            const { icon: Icon, one, many } = KINDS[kind];
            const count = agent.by_kind[kind];
            return (
              <li key={kind} className="flex items-center gap-1">
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  <strong className="tabular-nums text-ink">{count}</strong> {(count === 1 ? one : many).toLowerCase().replace("qa", "QA")}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}

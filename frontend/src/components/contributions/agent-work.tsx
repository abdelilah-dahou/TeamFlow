import { CalendarCheck, CalendarDays, Flame, Trophy, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatCard } from "@/components/ui/stat-card";
import { longDate } from "@/lib/calendar-days";
import type { AgentContributions, useAgentContributions } from "@/lib/contributions";
import { ContributionCalendar } from "./contribution-calendar";
import { ContributionFeed } from "./contribution-feed";
import { contributions } from "./kinds";
import { NoContributions, NothingMatches } from "./notices";

const dayCount = (count: number) => (count === 1 ? "day" : "days");

function Figures({ summary }: Pick<AgentContributions, "summary">) {
  const { total, active_days, longest_streak, current_streak } = summary;
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <StatCard label="Contributions" value={total} icon={CalendarDays} />
      <StatCard label="Days with work" value={active_days} subtitle={dayCount(active_days)} icon={CalendarCheck} />
      <StatCard label="Longest streak" value={longest_streak} subtitle={`${dayCount(longest_streak)} in a row`} icon={Trophy} />
      <StatCard
        label="Current streak"
        value={current_streak ?? "–"}
        subtitle={current_streak === null ? "This period is over" : `${dayCount(current_streak)} in a row`}
        icon={Flame}
      />
    </div>
  );
}

interface AgentWorkProps {
  query: Pick<ReturnType<typeof useAgentContributions>, "data" | "isPlaceholderData" | "hasNextPage" | "isFetchingNextPage" | "isFetchNextPageError" | "fetchNextPage">;
  filtered: boolean;
  onClear: () => void;
  /** The one day the list shows, or all of them. */
  date: string | null;
  onDate: (date: string | null) => void;
}

/** The figures and the calendar of one agent, and under them the list of its work. */
export function AgentWork({ query, filtered, onClear, date, onDate }: AgentWorkProps) {
  const pages = query.data?.pages ?? [];
  if (!pages.length) return null;
  const { agent, range, summary, days } = pages[0];
  const items = pages.flatMap((page) => page.items);
  const shown = date ? (days.find((day) => day.date === date)?.count ?? 0) : summary.total;

  return (
    <>
      <Figures summary={summary} />
      <ContributionCalendar
        label={`Contributions of ${agent.name}`}
        from={range.from}
        to={range.to}
        days={days}
        selected={date}
        onSelect={(day) => onDate(day === date ? null : day)}
      />
      <section aria-labelledby="work-heading" aria-busy={query.isPlaceholderData} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="work-heading" className="text-lg font-bold text-ink">
            Finished work
          </h2>
          {date && (
            <Button variant="secondary" size="sm" onClick={() => onDate(null)}>
              Showing {longDate(date)}
              <span aria-hidden="true">·</span>
              Clear
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
        <p role="status" className="sr-only">
          {contributions(shown)} {date ? `on ${longDate(date)}` : "in this period"}
        </p>
        {summary.total === 0 ? (
          filtered ? <NothingMatches onClear={onClear} /> : <NoContributions />
        ) : (
          <div className={query.isPlaceholderData ? "opacity-60" : undefined}>
            {items.length ? <ContributionFeed items={items} /> : <p className="text-xs text-ink-muted">No work was finished on this day.</p>}
          </div>
        )}
        {query.isFetchNextPageError && (
          <p role="alert" className="text-xs text-danger-text">
            The next part could not be loaded. Try again.
          </p>
        )}
        {query.hasNextPage && (
          <Button variant="secondary" isLoading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
            Show more
          </Button>
        )}
      </section>
    </>
  );
}

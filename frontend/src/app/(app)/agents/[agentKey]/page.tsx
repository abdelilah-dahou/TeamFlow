"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Bot, ChevronLeft } from "lucide-react";
import { AgentHeader } from "@/components/contributions/agent-header";
import { AgentWork } from "@/components/contributions/agent-work";
import { ContributionFilters } from "@/components/contributions/contribution-filters";
import { ContributionsLoading, ContributionsUnavailable } from "@/components/contributions/notices";
import { EmptyState } from "@/components/ui/empty-state";
import { ApiError } from "@/lib/api";
import { NO_FILTERS, useAgentContributions, type ContributionFilters as Filters } from "@/lib/contributions";

export default function AgentPage() {
  const { agentKey } = useParams<{ agentKey: string }>();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [date, setDate] = useState<string | null>(null);
  const query = useAgentContributions(decodeURIComponent(agentKey), filters, date);
  const first = query.data?.pages[0];

  function change(next: Filters) {
    setFilters(next);
    setDate(null);
  }

  return (
    <div className="space-y-6">
      <Link
        href="/agents"
        className="-ml-1 mb-1 inline-flex items-center gap-1 rounded-sm py-1 pr-1 text-xs font-medium text-ink-muted hover:text-ink pointer-coarse:min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
        All AI agents
      </Link>
      {query.error instanceof ApiError && query.error.status === 404 && !filters.project ? (
        <EmptyState alert icon={Bot} title="There is no such agent" text="This workspace has no AI agent with this address." />
      ) : (
        <>
          {first && <AgentHeader agent={first.agent} />}
          <ContributionFilters filters={filters} onChange={change} />
          {query.error && !query.isFetchNextPageError ? (
            <ContributionsUnavailable error={query.error} onRetry={query.refetch} />
          ) : first ? (
            <AgentWork query={query} filtered={Object.values(filters).some(Boolean)} onClear={() => change(NO_FILTERS)} date={date} onDate={setDate} />
          ) : (
            <ContributionsLoading />
          )}
        </>
      )}
    </div>
  );
}

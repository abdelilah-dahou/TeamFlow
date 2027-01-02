"use client";

import { useState } from "react";
import { AgentCard } from "@/components/contributions/agent-card";
import { ContributionCalendar } from "@/components/contributions/contribution-calendar";
import { ContributionFilters } from "@/components/contributions/contribution-filters";
import { contributions } from "@/components/contributions/kinds";
import { ContributionsLoading, ContributionsUnavailable, NoContributions, NothingMatches } from "@/components/contributions/notices";
import { PageHeader } from "@/components/ui/page-header";
import { StatCard, StatRow } from "@/components/ui/stat-card";
import { NO_FILTERS, useContributionsOverview, type ContributionsOverview } from "@/lib/contributions";

export default function AgentsPage() {
  const [filters, setFilters] = useState(NO_FILTERS);
  const { data, error, isPlaceholderData, refetch } = useContributionsOverview(filters);
  const filtered = Object.values(filters).some(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader
        back={{ href: "/team", label: "People & AI agents" }}
        title="AI contributions"
        description="What your AI agents finished, in the projects you can open."
      />
      <ContributionFilters filters={filters} onChange={setFilters} />
      <p role="status" className="sr-only">
        {data && !isPlaceholderData && `${contributions(data.totals.contributions)} by ${data.totals.active_agents} agents`}
      </p>
      {error ? (
        <ContributionsUnavailable error={error} onRetry={refetch} />
      ) : data ? (
        <Overview data={data}>
          {data.totals.contributions === 0 && (filtered ? <NothingMatches onClear={() => setFilters(NO_FILTERS)} /> : <NoContributions />)}
        </Overview>
      ) : (
        <ContributionsLoading />
      )}
    </div>
  );
}

function Overview({ data, children }: { data: ContributionsOverview; children: React.ReactNode }) {
  const { totals, range, days, agents } = data;
  return (
    <>
      <StatRow>
        <StatCard label="Contributions" value={totals.contributions} />
        <StatCard label="Agents with work" value={totals.active_agents} subtitle={`of ${agents.length}`} />
        <StatCard label="Commits & pull requests" value={totals.by_kind.commit + totals.by_kind.pull_request} />
        <StatCard label="Deployments" value={totals.by_kind.deployment} />
      </StatRow>
      <ContributionCalendar label="Contributions of all AI agents" from={range.from} to={range.to} days={days} />
      {children}
      <section aria-labelledby="agents-heading" className="space-y-4">
        <h2 id="agents-heading" className="text-lg font-bold">
          Agents
        </h2>
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => (
            <AgentCard key={agent.agent_key} agent={agent} to={range.to} />
          ))}
        </ul>
      </section>
    </>
  );
}

"use client";

import { useState } from "react";
import { Bot, CalendarDays, GitPullRequest, Rocket } from "lucide-react";
import Link from "next/link";
import { AgentCard } from "@/components/contributions/agent-card";
import { ContributionCalendar } from "@/components/contributions/contribution-calendar";
import { ContributionFilters } from "@/components/contributions/contribution-filters";
import { contributions } from "@/components/contributions/kinds";
import { ContributionsLoading, ContributionsUnavailable, NoContributions, NothingMatches } from "@/components/contributions/notices";
import { buttonVariants } from "@/components/ui/button";
import { StatCard } from "@/components/ui/stat-card";
import { NO_FILTERS, useContributionsOverview, type ContributionsOverview } from "@/lib/contributions";

export default function AgentsPage() {
  const [filters, setFilters] = useState(NO_FILTERS);
  const { data, error, isPlaceholderData, refetch } = useContributionsOverview(filters);
  const filtered = Object.values(filters).some(Boolean);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-line pb-6 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-ink sm:text-3xl">AI contributions</h1>
          <p className="mt-1 max-w-2xl text-xs text-ink-muted">
            The work your AI agents finished: commits, pull requests, QA checks, answers, tickets and deployments. Only work in
            projects you can open is shown.
          </p>
        </div>
        <Link href="/team" className={buttonVariants({ variant: "secondary" })}>
          People &amp; AI agents
        </Link>
      </header>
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
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Contributions" value={totals.contributions} icon={CalendarDays} />
        <StatCard label="Agents with work" value={totals.active_agents} subtitle={`of ${agents.length}`} icon={Bot} />
        <StatCard label="Commits & pull requests" value={totals.by_kind.commit + totals.by_kind.pull_request} icon={GitPullRequest} />
        <StatCard label="Deployments" value={totals.by_kind.deployment} icon={Rocket} />
      </div>
      <ContributionCalendar label="Contributions of all AI agents" from={range.from} to={range.to} days={days} />
      {children}
      <section aria-labelledby="agents-heading" className="space-y-4">
        <h2 id="agents-heading" className="text-lg font-bold text-ink">
          Agents
        </h2>
        <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {agents.map((agent) => (
            <AgentCard key={agent.agent_key} agent={agent} to={range.to} />
          ))}
        </ul>
      </section>
    </>
  );
}

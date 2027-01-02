import Link from "next/link";
import { AlertTriangle, CalendarDays } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { StatSkeleton } from "@/components/skeletons/CardSkeleton";
import { Button, buttonVariants } from "@/components/ui/button";
import { StatRow } from "@/components/ui/stat-card";
import { apiErrorDetail } from "@/lib/api";

export function NoContributions() {
  return (
    <EmptyState
      icon={CalendarDays}
      title="No contributions yet"
      text="Work shows up here when an AI agent finishes it: assign a ticket to an agent and run it, or run the whole team on a ticket."
    >
      <Link href="/projects" className={buttonVariants()}>
        Go to projects
      </Link>
    </EmptyState>
  );
}

export function NothingMatches({ onClear }: { onClear: () => void }) {
  return (
    <EmptyState icon={CalendarDays} title="Nothing for this choice" text="No finished work matches the period, project and kind you chose.">
      <Button variant="secondary" onClick={onClear}>
        Clear the filters
      </Button>
    </EmptyState>
  );
}

export function ContributionsUnavailable({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <EmptyState alert icon={AlertTriangle} title="The contributions are unavailable" text={apiErrorDetail(error, "The server did not answer.")}>
      <Button variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </EmptyState>
  );
}

export function ContributionsLoading() {
  return (
    <div role="status" aria-label="Loading contributions" className="space-y-6">
      <StatRow>
        {[1, 2, 3, 4].map((i) => (
          <StatSkeleton key={i} />
        ))}
      </StatRow>
      <div className="h-52 animate-pulse rounded-card border border-line bg-surface motion-reduce:animate-none" />
    </div>
  );
}

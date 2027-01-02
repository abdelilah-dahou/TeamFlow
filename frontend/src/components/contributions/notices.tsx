import Link from "next/link";
import { AlertTriangle, CalendarDays } from "lucide-react";
import { QueueNotice } from "@/components/queues/queue-notice";
import { StatSkeleton } from "@/components/skeletons/CardSkeleton";
import { Button, buttonVariants } from "@/components/ui/button";
import { agentRunsAreOn } from "@/lib/agent-runs";
import { apiErrorDetail } from "@/lib/api";

export function NoContributions() {
  return (
    <QueueNotice
      icon={CalendarDays}
      title="No contributions yet"
      text={
        agentRunsAreOn()
          ? "Work shows up here when an AI agent finishes it: assign a ticket to an agent and run it, or run the whole team on a ticket."
          : "The built-in AI agents are switched off here. What a bot answers is in the comments of its ticket."
      }
    >
      <Link href="/projects" className={buttonVariants()}>
        Go to projects
      </Link>
    </QueueNotice>
  );
}

export function NothingMatches({ onClear }: { onClear: () => void }) {
  return (
    <QueueNotice icon={CalendarDays} title="Nothing for this choice" text="No finished work matches the period, project and kind you chose.">
      <Button variant="secondary" onClick={onClear}>
        Clear the filters
      </Button>
    </QueueNotice>
  );
}

export function ContributionsUnavailable({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <QueueNotice alert icon={AlertTriangle} title="The contributions are unavailable" text={apiErrorDetail(error, "The server did not answer.")}>
      <Button variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </QueueNotice>
  );
}

export function ContributionsLoading() {
  return (
    <div role="status" aria-label="Loading contributions" className="space-y-6">
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <StatSkeleton key={i} />
        ))}
      </div>
      <div className="h-52 animate-pulse rounded-card border border-line bg-surface motion-reduce:animate-none" />
    </div>
  );
}

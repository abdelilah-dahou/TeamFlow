import { Activity, Bot } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { runName } from "@/lib/queues";
import type { QueueMetrics } from "@/lib/types";

const PANEL = "rounded-control border border-line bg-surface p-4";

export function QueueOverview({ metrics }: { metrics: QueueMetrics }) {
  const { runs, dlq_summary: summary } = metrics;
  return (
    <div className="grid items-start gap-4 md:grid-cols-3">
      <section className={PANEL} aria-labelledby="runs-title">
        <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
          <h2 id="runs-title" className="flex items-center gap-2 text-sm font-bold text-ink">
            <Bot className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            Agent runs
          </h2>
          <Badge variant={runs.available ? "success" : "danger"}>
            {runs.available ? "Available" : "Not available"}
          </Badge>
        </div>
        <p className="mt-3 text-xs font-semibold text-ink">{runs.started_24h} started in the last 24 hours</p>
        <p className="mt-1 break-words text-xs text-ink-muted">{runs.message}</p>
      </section>

      <dl className="grid grid-cols-3 gap-3 md:order-last">
        {([["Pending", summary.pending], ["Replayed", summary.replayed], ["Purged", summary.purged]] as const).map(
          ([label, value]) => (
            <div key={label} className="rounded-control border border-line bg-surface p-3">
              <dt className="text-caption text-ink-muted">{label}</dt>
              <dd className="type-numeric mt-1 text-ink">{value}</dd>
            </div>
          )
        )}
      </dl>

      <section className={PANEL} aria-labelledby="working-title">
        <h2 id="working-title" className="flex items-center gap-2 border-b border-line pb-3 text-sm font-bold text-ink">
          <Activity className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          At work now
        </h2>
        {runs.kinds.length === 0 ? (
          <p className="mt-3 text-xs text-ink-muted">No agent is working right now.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {runs.kinds.map(({ kind, running }) => (
              <li
                key={kind}
                className="flex items-center justify-between gap-3 rounded-control border border-line bg-bg p-2 text-xs"
              >
                <span className="truncate font-semibold text-ink">{runName(kind)}</span>
                <span className="shrink-0 text-caption text-ink-muted">{running} running</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

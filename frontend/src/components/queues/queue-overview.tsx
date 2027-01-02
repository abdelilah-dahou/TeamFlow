import { Panel } from "@/components/ui/card";
import { runName } from "@/lib/queues";
import type { QueueMetrics } from "@/lib/types";
import { StatusDot } from "@/lib/ui";

export function QueueOverview({ metrics }: { metrics: QueueMetrics }) {
  const { runs, dlq_summary: summary } = metrics;
  const counts = [["Pending", summary.pending], ["Replayed", summary.replayed], ["Purged", summary.purged]] as const;
  return (
    <div className="grid items-stretch gap-4 md:grid-cols-3">
      <Panel
        title="Agent runs"
        aside={
          <StatusDot dot={runs.available ? "bg-success-text" : "bg-red"} className="mt-1">
            {runs.available ? "Available" : "Not available"}
          </StatusDot>
        }
      >
        <p className="text-sm text-ink">{runs.started_24h} started in the last 24 hours</p>
        <p className="mt-1 break-words text-xs text-ink-muted">{runs.message}</p>
      </Panel>

      <Panel title="At work now">
        {runs.kinds.length === 0 ? (
          <p className="text-sm text-ink-muted">No agent is working right now.</p>
        ) : (
          <ul className="-my-2 divide-y divide-line">
            {runs.kinds.map(({ kind, running }) => (
              <li key={kind} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="truncate text-ink">{runName(kind)}</span>
                <span className="shrink-0 text-xs text-ink-muted">{running} running</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Failed tasks">
        <dl className="grid grid-cols-3 gap-3">
          {counts.map(([label, value]) => (
            <div key={label} className="flex flex-col-reverse justify-end">
              <dt className="text-xs text-ink-muted">{label}</dt>
              <dd className="type-numeric text-ink">{value}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </div>
  );
}

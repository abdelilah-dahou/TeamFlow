import { Activity, Server } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { QueueMetrics, QueueStat } from "@/lib/types";

const PANEL = "rounded-control border border-line bg-surface p-4";

function depth(queue: QueueStat): string {
  return queue.messages === "N/A" ? "Depth not reported" : `${queue.messages} waiting`;
}

export function QueueOverview({ metrics }: { metrics: QueueMetrics }) {
  const { broker, queues, dlq_summary: summary } = metrics;
  return (
    <div className="grid items-start gap-4 md:grid-cols-3">
      <section className={PANEL} aria-labelledby="broker-title">
        <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
          <h2 id="broker-title" className="flex items-center gap-2 text-sm font-bold text-ink">
            <Server className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            Message broker
          </h2>
          <Badge variant={broker.connected ? "success" : "danger"}>
            {broker.connected ? "Connected" : "Not connected"}
          </Badge>
        </div>
        <p className="mt-3 text-xs font-semibold text-ink">{broker.broker_type}</p>
        <p className="mt-1 break-words text-xs text-ink-muted">{broker.message}</p>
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

      <section className={PANEL} aria-labelledby="queues-title">
        <h2 id="queues-title" className="flex items-center gap-2 border-b border-line pb-3 text-sm font-bold text-ink">
          <Activity className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          Queues
        </h2>
        {queues.length === 0 ? (
          <p className="mt-3 text-xs text-ink-muted">The broker reports no queues.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {queues.map((queue) => (
              <li
                key={queue.name}
                className="flex items-center justify-between gap-3 rounded-control border border-line bg-bg p-2 text-xs"
              >
                <span className="truncate font-mono font-semibold text-ink">{queue.name}</span>
                <span className="shrink-0 text-caption text-ink-muted">{depth(queue)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

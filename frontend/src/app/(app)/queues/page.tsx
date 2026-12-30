"use client";

import { useState } from "react";
import { AlertTriangle, FlaskConical, Lock, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { DeadLetterInspector } from "@/components/queues/dead-letter-inspector";
import { DeadLetterList } from "@/components/queues/dead-letter-list";
import { PurgeDialog } from "@/components/queues/purge-dialog";
import { QueueNotice } from "@/components/queues/queue-notice";
import { QueueOverview } from "@/components/queues/queue-overview";
import { Button } from "@/components/ui/button";
import { apiErrorDetail } from "@/lib/api";
import { isRefused, useDeadLetters, useQueueActions, useQueueMetrics, type QueueFilter } from "@/lib/queues";
import type { DeadLetterMessage } from "@/lib/types";

export default function QueuesPage() {
  const [filter, setFilter] = useState<QueueFilter>("all");
  const [opened, setOpened] = useState<DeadLetterMessage | null>(null);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const metrics = useQueueMetrics();
  const list = useDeadLetters(filter);
  const { refresh, replay, replayAll, purgeAll, simulate } = useQueueActions();

  if (isRefused(metrics.error) || isRefused(list.error)) {
    return (
      <QueueNotice
        alert
        icon={Lock}
        title="You don't have access to queues"
        text="The queue is shared by every workspace, so only TeamFlow platform administrators can open this page."
      />
    );
  }

  const summary = metrics.data?.dlq_summary;
  const pending = summary?.pending ?? 0;
  const busy = replay.isPending || replayAll.isPending || purgeAll.isPending;
  const replayingId = replay.isPending ? replay.variables : null;
  const replayOne = (id: number) => replay.mutate(id, { onSuccess: () => setOpened(null) });

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 border-b border-line pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-ink">Queues and failed tasks</h1>
          <p className="mt-1 max-w-2xl text-xs text-ink-muted">
            Background tasks that failed, in every workspace. Replay runs a task again; purge discards it.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            isLoading={metrics.isFetching || list.isFetching}
            onClick={() => void refresh()}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          <Button variant="secondary" size="sm" isLoading={simulate.isPending} onClick={() => simulate.mutate()}>
            <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
            Simulate failure
          </Button>
          <Button variant="danger" size="sm" disabled={busy || pending === 0} onClick={() => setPurgeOpen(true)}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Purge all
          </Button>
          <Button
            size="sm"
            isLoading={replayAll.isPending}
            disabled={busy || pending === 0}
            onClick={() => replayAll.mutate()}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Replay all
          </Button>
        </div>
      </header>

      <MetricsPanel metrics={metrics} />
      <DeadLetterList
        list={list}
        summary={metrics.isError ? undefined : summary}
        filter={filter}
        onFilter={setFilter}
        replayingId={replayingId}
        onOpen={setOpened}
        onReplay={replayOne}
      />

      {opened && (
        <DeadLetterInspector
          message={opened}
          replaying={replay.isPending}
          onClose={() => setOpened(null)}
          onReplay={replayOne}
        />
      )}
      {purgeOpen && (
        <PurgeDialog
          pending={pending}
          purging={purgeAll.isPending}
          onClose={() => setPurgeOpen(false)}
          onConfirm={() => purgeAll.mutate(undefined, { onSettled: () => setPurgeOpen(false) })}
        />
      )}
    </div>
  );
}

function MetricsPanel({ metrics }: { metrics: ReturnType<typeof useQueueMetrics> }) {
  if (metrics.isPending) {
    return (
      <div role="status" className="h-36 animate-pulse rounded-control bg-surface-raised motion-reduce:animate-none">
        <span className="sr-only">Loading queue status</span>
      </div>
    );
  }
  if (metrics.isError) {
    return (
      <QueueNotice
        alert
        icon={AlertTriangle}
        title="Queue status is unavailable"
        text={apiErrorDetail(metrics.error, "The server did not answer.")}
      >
        <Button variant="secondary" size="sm" isLoading={metrics.isFetching} onClick={() => void metrics.refetch()}>
          Try again
        </Button>
      </QueueNotice>
    );
  }
  return <QueueOverview metrics={metrics.data} />;
}

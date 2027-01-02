"use client";

import { useState } from "react";
import { AlertTriangle, FlaskConical, Lock, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { DeadLetterInspector } from "@/components/queues/dead-letter-inspector";
import { DeadLetterList } from "@/components/queues/dead-letter-list";
import { PurgeDialog } from "@/components/queues/purge-dialog";
import { Bone } from "@/components/skeletons/Bone";
import { EmptyState } from "@/components/ui/empty-state";
import { QueueOverview } from "@/components/queues/queue-overview";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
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
      <EmptyState
        alert
        icon={Lock}
        title="You don't have access to queues"
        text="The list covers every workspace, so only TeamFlow platform administrators can open this page."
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
      <PageHeader
        title="Queues and failed tasks"
        description="Agent runs that failed, in every workspace. Replay runs one again; purge discards it."
        actions={
          <>
            <Button variant="ghost" isLoading={metrics.isFetching || list.isFetching} onClick={() => void refresh()}>
              <RefreshCw className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              Refresh
            </Button>
            <Button variant="ghost" isLoading={simulate.isPending} onClick={() => simulate.mutate()}>
              <FlaskConical className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              Simulate failure
            </Button>
            <Button variant="secondary" disabled={busy || pending === 0} onClick={() => setPurgeOpen(true)}>
              <Trash2 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              Purge all
            </Button>
            <Button isLoading={replayAll.isPending} disabled={busy || pending === 0} onClick={() => replayAll.mutate()}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Replay all
            </Button>
          </>
        }
      />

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
      <div role="status" className="grid gap-4 md:grid-cols-3">
        <span className="sr-only">Loading queue status</span>
        {[1, 2, 3].map((panel) => (
          <Bone key={panel} className="h-36" />
        ))}
      </div>
    );
  }
  if (metrics.isError) {
    return (
      <EmptyState
        alert
        icon={AlertTriangle}
        title="Queue status is unavailable"
        text={apiErrorDetail(metrics.error, "The server did not answer.")}
      >
        <Button variant="secondary" size="sm" isLoading={metrics.isFetching} onClick={() => void metrics.refetch()}>
          Try again
        </Button>
      </EmptyState>
    );
  }
  return <QueueOverview metrics={metrics.data} />;
}

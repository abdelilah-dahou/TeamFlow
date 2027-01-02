"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, Search } from "lucide-react";
import { Bone } from "@/components/skeletons/Bone";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { TabBar } from "@/components/ui/tab-bar";
import { apiErrorDetail } from "@/lib/api";
import { DEAD_LETTER_LIMIT, searchDeadLetters, useDeadLetters, type QueueFilter } from "@/lib/queues";
import type { DeadLetterMessage, DLQSummary } from "@/lib/types";
import { DeadLetterTable } from "./dead-letter-table";

const FILTERS: { value: QueueFilter; label: string; count: keyof DLQSummary }[] = [
  { value: "all", label: "All", count: "total" },
  { value: "pending", label: "Pending", count: "pending" },
  { value: "replayed", label: "Replayed", count: "replayed" },
  { value: "purged", label: "Purged", count: "purged" },
];

interface DeadLetterListProps {
  list: ReturnType<typeof useDeadLetters>;
  summary?: DLQSummary;
  filter: QueueFilter;
  onFilter: (filter: QueueFilter) => void;
  replayingId: number | null;
  onOpen: (message: DeadLetterMessage) => void;
  onReplay: (id: number) => void;
}

export function DeadLetterList({ list, summary, filter, onFilter, ...table }: DeadLetterListProps) {
  const [search, setSearch] = useState("");
  return (
    <section className="space-y-4" aria-label="Failed tasks">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <TabBar
          label="Filter by status"
          value={filter}
          onChange={onFilter}
          className="flex-1"
          items={FILTERS.map(({ value, label, count }) => ({
            value,
            label: (
              <>
                {label}
                {summary && <span className="font-medium tabular-nums text-ink-muted">{summary[count]}</span>}
              </>
            ),
          }))}
        />
        <div className="relative sm:w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden="true" />
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search failed tasks"
            placeholder="Task, error or ID"
            className="pl-9"
          />
        </div>
      </div>
      <ListBody list={list} filter={filter} search={search} {...table} />
    </section>
  );
}

type ListBodyProps = Omit<DeadLetterListProps, "summary" | "onFilter"> & { search: string };

function ListBody({ list, filter, search, ...table }: ListBodyProps) {
  if (list.isPending) {
    return (
      <div role="status" className="space-y-3">
        <span className="sr-only">Loading failed tasks</span>
        {[1, 2, 3].map((row) => (
          <Bone key={row} className="h-16" />
        ))}
      </div>
    );
  }
  if (list.isError) {
    return (
      <EmptyState
        alert
        icon={AlertTriangle}
        title="Failed tasks could not be loaded"
        text={apiErrorDetail(list.error, "The server did not answer.")}
      >
        <Button variant="secondary" size="sm" isLoading={list.isFetching} onClick={() => void list.refetch()}>
          Try again
        </Button>
      </EmptyState>
    );
  }
  const { results, count } = list.data;
  if (results.length === 0) {
    return (
      <EmptyState
        icon={CheckCircle2}
        title={filter === "all" ? "No failed tasks" : `No ${filter} tasks`}
        text="Background tasks that fail are kept here, so you can read the error and run them again."
      />
    );
  }
  const shown = searchDeadLetters(results, search);
  return (
    <>
      {shown.length === 0 ? (
        <EmptyState icon={Search} title="No match" text="No failed task in this list matches your search." />
      ) : (
        <DeadLetterTable messages={shown} {...table} />
      )}
      {count > results.length && (
        <p className="text-xs text-ink-muted">
          Showing the newest {DEAD_LETTER_LIMIT} of {count}. Search covers only these.
        </p>
      )}
    </>
  );
}
